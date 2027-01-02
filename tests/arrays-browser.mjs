// Functions that read arrays, in real Workers and with WebGPU. `--gpu` uses the real one, and `--time` takes larger sizes and the time.
// `--collect` leaves out everything but collecting numbers.
import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import {build} from 'esbuild';
import {chromium} from 'playwright';

const real = process.argv.includes('--gpu'), timed = process.argv.includes('--time');
const bundle = await build({
  stdin: {contents: `
    export * from './tests/array-programs.ts';
    export * from './src/manager.ts';
    export * from './src/make-worker.ts';
    export * from './src/engine-js.ts';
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
  const compare = (name, size, rounds) => page.evaluate(async ([name, size, rounds]) => {
    const {arrayPrograms, TaskManager, makeWorker, createJsEngine} = globalThis.lab;
    const made = arrayPrograms[name];
    const arrays = made.arrays(size).slice(0, made.lowered.arrays.length);
    const request = {kernel: made.kernel(arrays), input: {count: made.count(size)}, args: made.args, arrays, timeoutMs: 0};
    const manager = globalThis.manager ??= new TaskManager({createWorker: makeWorker});
    const run = (engine) => new Promise((resolve) => { manager.submit({...request, engine}, {onSettled: resolve}); });
    const found = {name, size, items: made.count(size), ms: {}};
    const values = {};
    for (const engine of ['js', 'wasm', 'webgpu']) {
      const times = [];
      for (let round = 0; round < rounds; round++) {
        const outcome = await run(engine);
        if (outcome.state !== 'done') throw new Error(`${name} ${engine}: ${outcome.error.code} ${outcome.error.message}`);
        times.push(Math.round(outcome.stats.totalMs * 10) / 10);
        values[engine] = outcome.values;
      }
      found.ms[engine] = times;
    }
    const before = globalThis.performance.now();
    const single = createJsEngine(request.kernel)({start: 0, count: made.count(size), args: made.args, outer: [], arrays});
    found.ms['js in one thread'] = [Math.round((globalThis.performance.now() - before) * 10) / 10];
    const differing = (engine) => values[engine].reduce((sum, value, index) => sum + (value !== single.values[index]), 0);
    return {...found, differing: {js: differing('js'), wasm: differing('wasm'), webgpu: differing('webgpu')}};
  }, [name, size, rounds]);

  const sizes = timed ? {blur: [256, 512], turn: [512, 1024], product: [64, 256, 512], unhappy: [256, 1024]} : {blur: [40], turn: [40], product: [24], unhappy: [150]};
  for (const [name, all] of process.argv.includes('--collect') ? [] : Object.entries(sizes)) {
    for (const size of all) {
      const found = await compare(name, size, timed ? 3 : 1);
      console.log(JSON.stringify(found));
      assert.deepEqual([found.differing.js, found.differing.wasm], [0, 0]);
      // Only these two round fractions, where 32 bits can fall on the other side.
      if (name === 'product' || name === 'unhappy') assert.equal(found.differing.webgpu, 0, name);
      else assert.ok(found.differing.webgpu <= found.items * 0.01, `${name}: ${found.differing.webgpu} items differ`);
    }
  }
  const collecting = await page.evaluate(async ([sizes, rounds, engines]) => {
    const {isUnhappy: made, TaskManager, makeWorker, createJsEngine} = globalThis.lab;
    const manager = new TaskManager({createWorker: makeWorker});
    const all = [];
    for (const size of sizes) {
      const arrays = made.arrays(size).slice(0, made.lowered.arrays.length), kernel = made.kernel(arrays), count = made.count(size);
      const {values} = createJsEngine(kernel)({start: 0, count, args: made.args, outer: [], arrays});
      const expected = [];
      values.forEach((value, index) => { if (value) expected.push(index); });
      const found = {cells: count, found: expected.length};
      for (const engine of engines) {
        for (const collect of [true, undefined]) {
          const times = [];
          for (let round = 0; round < rounds; round++) {
            const outcome = await new Promise((resolve) => {
              manager.submit({kernel: {...kernel, ...(collect ? {collect} : {})}, engine, input: {count}, args: made.args, arrays, timeoutMs: 0}, {onSettled: resolve});
            });
            if (outcome.state !== 'done') throw new Error(`${engine}: ${outcome.error.message}`);
            times.push(Math.round(outcome.stats.totalMs * 10) / 10);
            if (collect && (outcome.values.length !== expected.length || outcome.values.some((value, index) => value !== expected[index]))) throw new Error(`${engine}: other numbers`);
          }
          found[`${engine}${collect ? '' : ', all results'}`] = times;
        }
      }
      all.push(found);
    }
    manager.release();
    return all;
  }, timed ? [[1024, 2048], 7, ['wasm', 'webgpu']] : [[150], 1, ['js', 'wasm', 'webgpu']]);
  for (const found of collecting) console.log(JSON.stringify(found));
  assert.ok(collecting.every(({cells, found}) => found > 0 && found < cells));

  const outside = await page.evaluate(async () => {
    const {TaskManager, makeWorker} = globalThis.lab;
    const program = {version: 2, functions: [], outer: 0, params: [{name: 'i', type: 'num'}], locals: [], result: 'num',
      body: [{op: 'return', value: {op: 'read', array: 0, at: [{op: 'param', index: 0, type: 'num'}]}}]};
    const manager = new TaskManager({createWorker: makeWorker});
    const kinds = {
      f64: Float64Array.of(0.5, -3, 7), f32: Float32Array.of(0.5, -2, 3), i32: Int32Array.of(-9, 7, -1), u32: Uint32Array.of(1, 0, 9),
      i16: Int16Array.of(-32768, 5, -1), u16: Uint16Array.of(65535, 1, 2), i8: Int8Array.of(-128, 127, -1), u8: Uint8Array.of(255, 0, 128)
    };
    const run = (engine, kind, items) => new Promise((resolve) => {
      manager.submit({kernel: {program, bindings: ['item'], arrays: ['u8', kind]}, engine, args: [], input: {items: Float64Array.from(items)},
        // Another array before it, so that it does not start at 0.
        arrays: [{kind: 'u8', numbers: Uint8Array.of(1, 2, 3, 4, 5), rows: 5, columns: 1}, {kind, numbers: kinds[kind], rows: 3, columns: 1}]},
      {onSettled: ({values, error}) => resolve(error ? [error.code, error.place.item] : [...values])});
    });
    program.body[0].value.array = 1;
    const found = {};
    for (const engine of ['js', 'wasm', 'webgpu']) {
      for (const kind of Object.keys(kinds)) {
        const wanted = JSON.stringify([kinds[kind][2], kinds[kind][0], kinds[kind][1]]);
        const got = JSON.stringify(await run(engine, kind, [2, 0, 1]));
        if (got !== wanted) found[`${engine} ${kind}`] = got;
      }
      // One bad item each: Workers share the items out, and the first error to arrive ends the task.
      found[engine] = [await run(engine, 'u8', [0, 3]), await run(engine, 'u8', [0.5]), await run(engine, 'u8', [0, 1, -1, 2])];
    }
    manager.release();
    return found;
  });
  const expected = [['OUTSIDE', 1], ['OUTSIDE', 0], ['OUTSIDE', 2]];
  assert.deepEqual(outside, {js: expected, wasm: expected, webgpu: expected});
  console.log(`Chromium ${browser.version()}, WebGPU ${real ? 'of this computer' : 'in software'}: arrays are read the same.`);
} finally {
  await browser.close();
}
