// Reductions, in real Workers and with WebGPU. `--gpu` uses the real one, and `--time` takes more items and the time.
import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import {build} from 'esbuild';
import {chromium} from 'playwright';

const real = process.argv.includes('--gpu'), timed = process.argv.includes('--time');
const bundle = await build({
  stdin: {contents: `
    export * from './tests/reduce-programs.ts';
    export * from './src/manager.ts';
    export * from './src/reduce.ts';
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
    const {TaskManager, makeWorker, submitReduction} = globalThis.lab;
    const manager = new TaskManager({createWorker: makeWorker});
    globalThis.reduce = (given) => new Promise((resolve) => { submitReduction(manager, given, {onSettled: resolve}); });
  });
  const run = (name, count, engines, plain, args) => page.evaluate(async ([name, count, engines, plain, args]) => {
    const {reduction, plainReduction, reductions} = globalThis.lab;
    const found = {name, count, near: reductions[name].near ?? 0, values: {}, ms: {}};
    for (const engine of engines) {
      const given = reduction(name, count, engine, 0);
      if (args) given.make.args = args;
      if (plain) found.values.plain ??= plainReduction(given);
      // The first time includes starting the Workers or the GPU.
      for (let round = args ? 2 : 1; round > 0; round--) {
        const outcome = await globalThis.reduce(given);
        if (outcome.state !== 'done') throw new Error(`${name} ${engine}: ${outcome.error.code} ${outcome.error.message}`);
        found.values[engine] = outcome.values[0];
        found.ms[engine] = Math.round(outcome.stats.totalMs * 10) / 10;
      }
    }
    return found;
  }, [name, count, engines, plain, args]);

  for (const name of timed ? [] : ['pi', 'hash', 'exact', 'variables', 'small', 'booleans']) {
    for (const count of [0, 1, 255, 256, 257, 65_537, 300_000]) {
      const {values: {plain, webgpu, ...cpu}, near} = await run(name, count, ['js', 'wasm', 'webgpu'], true);
      assert.deepEqual(cpu, {js: plain, wasm: plain}, `${name} ${count}`);
      // 'pi' adds 1000 as the number of steps, so its value grows with the count.
      assert.ok(Math.abs(webgpu - plain) <= near * Math.max(1, Math.abs(plain)), `${name} ${count}: ${webgpu} is not ${plain}`);
    }
  }
  if (timed) {
    for (const count of [1_000_000, 16_000_000]) console.log(JSON.stringify(await run('pi', count, ['wasm', 'webgpu'], false, [count])));
    for (const count of [1_000_000, 16_000_000]) console.log(JSON.stringify(await run('exact', count, ['wasm', 'webgpu'], false, [])));
    console.log(JSON.stringify(await run('hash', 4_294_967_295, ['webgpu', 'wasm'], false)));
  }

  const message = await page.evaluate(async () => {
    const found = {};
    for (const engine of ['js', 'wasm', 'webgpu']) {
      const given = globalThis.lab.reduction('small', 100_000, engine);
      given.input.items.fill(2);
      // Both are in the range of one Worker. Of two Workers, the one that answers first would be heard.
      given.input.items[70_000] = given.input.items[70_200] = 1;
      given.make.whole = true;
      const {error} = await globalThis.reduce(given);
      found[engine] = [error?.code, error?.message.slice(0, 48)];
    }
    return found;
  });
  const wanted = ['NUMERIC', 'One of the items 69888 to 70143 (from 0) gives a'];
  assert.deepEqual(message, {js: wanted, wasm: wanted, webgpu: wanted});
  console.log(`Chromium ${browser.version()}, WebGPU ${real ? 'of this computer' : 'in software'}: reductions are the same.`);
} finally {
  await browser.close();
}
