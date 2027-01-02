// Steps through a table, in real Workers and with WebGPU. `--gpu` uses the real one, and `--time` takes larger tables and the time.
import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import {build} from 'esbuild';
import {chromium} from 'playwright';

const real = process.argv.includes('--gpu'), timed = process.argv.includes('--time');
const bundle = await build({
  stdin: {contents: `
    export * from './tests/grid-programs.ts';
    export * from './src/manager.ts';
    export * from './src/make-worker.ts';
  `, resolveDir: process.cwd()}, bundle: true, write: false, format: 'iife', globalName: 'lab'
});
const browser = await chromium.launch({
  args: ['--enable-unsafe-webgpu', ...(real ? ['--use-angle=metal'] : ['--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader'])]
});
try {
  const page = await browser.newPage();
  // WebGPU is there only for a page that came over HTTPS.
  await page.route('**/*', (route) => route.fulfill({contentType: 'text/html', body: '<p>'}));
  await page.goto('https://compute.test/');
  await page.addScriptTag({content: bundle.outputFiles[0].text});
  await page.evaluate(() => {
    const {TaskManager, makeWorker} = globalThis.lab;
    const manager = new TaskManager({createWorker: makeWorker});
    globalThis.step = (engine, kernel, {rows, columns, times, within, items, args}, timeoutMs = 0) => new Promise((resolve) => {
      const told = [];
      manager.submit({engine, kernel, args, input: {items}, grid: {rows, columns, times, within}, timeoutMs},
        {onProgress: (done) => told.push(done), onSettled: (outcome) => resolve({...outcome, told})});
    });
  });
  const compare = (name, edge, rows, columns, times, engines, plain) => page.evaluate(async ([name, edge, rows, columns, times, engines, plain]) => {
    const {gridPrograms, gridTask, plainSteps} = globalThis.lab;
    const made = gridPrograms[name], kernel = made.kernel({edge}), task = gridTask(made, rows, columns, times);
    const found = {name, edge, rows, columns, times, ms: {}, differing: {}};
    let wanted = plain ? plainSteps(made, kernel.grid, task) : undefined;
    for (const engine of engines) {
      const outcome = await globalThis.step(engine, kernel, task);
      if (outcome.state !== 'done') throw new Error(`${name} ${engine}: ${outcome.error.code} ${outcome.error.message}`);
      wanted ??= outcome.values;
      const near = name === 'heat' ? 0.001 : 0;
      found.ms[engine] = Math.round(outcome.stats.totalMs * 10) / 10;
      found.differing[engine] = outcome.values.reduce((sum, value, index) => sum + !(Math.abs(value - wanted[index]) <= near), 0);
    }
    return found;
  }, [name, edge, rows, columns, times, engines, plain]);

  // Around the sizes of a tile, which is 64 by 64, and tables smaller than what a cell looks at.
  const sizes = [[1, 1], [2, 3], [1, 200], [200, 1], [64, 64], [65, 130]];
  for (const name of timed ? [] : ['life', 'lifeOfBooleans', 'far', 'heat', 'spread']) {
    for (const edge of ['wrap', 'zero']) {
      for (const [rows, columns] of sizes) {
        const found = await compare(name, edge, rows, columns, 5, ['js', 'wasm', 'webgpu'], true);
        assert.deepEqual(found.differing, {js: 0, wasm: 0, webgpu: 0}, JSON.stringify(found));
      }
    }
  }
  const settle = (name, back, within, rows, columns, times) => page.evaluate(async ([name, back, within, rows, columns, times]) => {
    const {gridPrograms, gridTask, plainSettle} = globalThis.lab;
    const made = gridPrograms[name], kernel = made.kernel({back}), task = {...gridTask(made, rows, columns, times), within};
    const wanted = plainSettle(made, kernel.grid, task);
    const found = {name, back, within, rows, columns, times, wanted: wanted.steps, steps: {}, differing: {}};
    for (const engine of ['js', 'wasm', 'webgpu']) {
      const outcome = await globalThis.step(engine, kernel, task);
      if (outcome.state !== 'done') throw new Error(`${name} ${engine}: ${outcome.error.code} ${outcome.error.message}`);
      found.steps[engine] = outcome.steps;
      found.differing[engine] = outcome.values.reduce((sum, value, index) => sum + !(Math.abs(value - wanted.values[index]) <= (name === 'heat' ? 0.01 : 0)), 0);
    }
    return found;
  }, [name, back, within, rows, columns, times]);
  // Some settle within a submission and some after many; 200 by 130 is more tiles than the first submission takes.
  for (const [name, back, within, rows, columns, times] of timed ? [] : [
    ['life', 1, 0, 2, 3, 300], ['life', 2, 0, 40, 30, 2000], ['life', 2, 0, 64, 64, 30], ['lifeOfBooleans', 2, 0, 40, 30, 2000],
    ['spread', 1, 0, 200, 130, 300], ['spread', 2, 0, 200, 130, 300], ['spread', 1, 3, 200, 130, 300], ['spread', 1, 0, 200, 130, 20],
    ['spread', 1, 0, 1, 700, 2000], ['far', 1, 0, 9, 9, 50], ['heat', 1, 0.01, 70, 70, 3000]
  ]) {
    const found = await settle(name, back, within, rows, columns, times);
    assert.deepEqual(found.differing, {js: 0, wasm: 0, webgpu: 0}, JSON.stringify(found));
    assert.deepEqual([found.steps.js, found.steps.wasm], [found.wanted, found.wanted]);
    // Fractions of 32 bits can settle a little earlier or later.
    assert.ok(Math.abs(found.steps.webgpu - found.wanted) <= (name === 'heat' ? 5 : 0), JSON.stringify(found));
  }
  // What it costs to look for changes when the cells never settle, and what it saves when they do. In turns, as a computer gets slower when it is warm.
  for (const [name, engine, size, times, within, repeats] of timed ? [
    ['life', 'webgpu', 1024, 400, 0, 7], ['life', 'webgpu', 2048, 200, 0, 7], ['life', 'wasm', 1024, 20, 0, 5], ['life', 'wasm', 2048, 5, 0, 5],
    ['heat', 'webgpu', 256, 20_000, 0.01, 3], ['heat', 'wasm', 256, 4_000, 0.01, 3]
  ] : []) {
    console.log(JSON.stringify(await page.evaluate(async ([name, engine, size, times, within, repeats]) => {
      const {gridPrograms, gridTask} = globalThis.lab;
      const made = gridPrograms[name], task = {...gridTask(made, size, size, times), within};
      const taken = {all: [], previous: [], 'two ago': []}, steps = {};
      for (let run = 0; run <= repeats; run++) {
        for (const [label, rule] of [['all', {}], ['previous', {back: 1}], ['two ago', {back: 2}]]) {
          const outcome = await globalThis.step(engine, made.kernel(rule), task);
          steps[label] = outcome.steps;
          // The first run also prepares the engine.
          if (run > 0) taken[label].push(outcome.stats.workMs);
        }
      }
      const middle = (numbers) => Math.round(numbers.sort((a, b) => a - b)[numbers.length >> 1] * 10) / 10;
      return {name, engine, size, times, within, steps, ms: Object.fromEntries(Object.entries(taken).map(([label, numbers]) => [label, middle(numbers)]))};
    }, [name, engine, size, times, within, repeats])));
  }
  // More steps than fit into one submission.
  if (!timed) assert.deepEqual((await compare('life', 'wrap', 40, 70, 600, ['wasm', 'webgpu'], false)).differing, {wasm: 0, webgpu: 0});
  for (const [name, size, times] of timed ? [['life', 1024, 100], ['life', 2048, 100], ['far', 1024, 20]] : []) {
    const found = await compare(name, 'wrap', size, size, times, ['wasm', 'webgpu'], false);
    console.log(JSON.stringify(found));
    assert.deepEqual(found.differing, {wasm: 0, webgpu: 0});
  }

  const stopped = await page.evaluate(async () => {
    const cell = {op: 'param', index: 0, type: 'num'};
    const program = (value) => ({program: {version: 2, functions: [], outer: 0, params: [{name: 'cell', type: 'num'}], locals: [], result: 'num',
      body: [{op: 'return', value}]}, bindings: ['item'], grid: {around: 1, edge: 'wrap'}});
    const less = {op: 'subtract', left: cell, right: {op: 'const', value: 1}};
    // Every step takes 1 away. At 0, one divides and the other looks too far to the right.
    const divides = program({op: 'add', left: less, right: {op: 'multiply', left: {op: 'const', value: 0}, right: {op: 'checked', whole: false, value: {op: 'divide', left: {op: 'const', value: 1}, right: cell}}}});
    const looks = program({op: 'add', left: less, right: {op: 'multiply', left: {op: 'const', value: 0}, right: {op: 'neighbor',
      right: {op: 'multiply', left: {op: 'const', value: 2}, right: {op: 'number', value: {op: 'equals', left: cell, right: {op: 'const', value: 0}}}}, down: {op: 'const', value: 0}}}});
    const items = new Float64Array(300 * 300).fill(1000);
    // The later cell is in a tile that comes first.
    items[100 * 300 + 5] = items[299] = 300;
    const found = {};
    for (const engine of ['js', 'wasm', 'webgpu']) {
      found[engine] = [];
      // It is the same when the steps may end early.
      for (const kernel of [divides, looks, ...[divides, looks].map((each) => ({...each, grid: {...each.grid, back: 1}}))]) {
        const {error} = await globalThis.step(engine, kernel, {rows: 300, columns: 300, times: 400, items, args: []});
        found[engine].push([error?.code, error?.message]);
      }
    }
    const {state, told} = await globalThis.step('webgpu', program(cell), {rows: 300, columns: 300, times: 100_000_000, items, args: []}, 1500);
    return {...found, late: [state, told.length > 0 && told.every((done, index) => done > (told[index - 1] ?? 0))]};
  });
  const expected = [
    ['NUMERIC', 'Item 299 (from 0) in step 301 gives a value that is not a finite number, or compares one.'],
    ['OUTSIDE', 'Item 299 (from 0) in step 301 reads a place that is too far away or that an array does not have.']
  ];
  assert.deepEqual(stopped, {js: [...expected, ...expected], wasm: [...expected, ...expected], webgpu: [...expected, ...expected], late: ['failed', true]});
  console.log(`Chromium ${browser.version()}, WebGPU ${real ? 'of this computer' : 'in software'}: steps through a table are the same.`);
} finally {
  await browser.close();
}
