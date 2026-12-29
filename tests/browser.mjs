// Real Workers in headless Chromium: what the unit tests replace with a fake.
import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import {build} from 'esbuild';
import {chromium} from 'playwright';

const contents = `
  import {lowerFunction} from './src/lower.ts';
  import {mandelbrot, mandelbrotSource, op, port, save, set, source, until, give} from './tests/helpers.ts';
  export * from './src/manager.ts';
  export * from './src/make-worker.ts';
  export const kernels = {
    escape: {program: lowerFunction(mandelbrotSource, save(mandelbrot), port), bindings: ['item', {arg: 0}, {arg: 1}, {arg: 2}]},
    forever: {
      program: lowerFunction(source({i: 'number'}), save([until(op('gt', 1, 2), set('a', 1)), give(1)]), port), bindings: ['item']
    }
  };`;
const bundle = await build({
  stdin: {contents, resolveDir: process.cwd()}, bundle: true, write: false, format: 'iife', globalName: 'lab'
});
const browser = await chromium.launch();
/** Opens a page with this policy and runs tasks there. */
async function open(policy) {
  const page = await browser.newPage();
  await page.setContent(policy ? `<meta http-equiv="Content-Security-Policy" content="${policy}">` : '');
  await page.addScriptTag({content: bundle.outputFiles[0].text});
  await page.evaluate(() => {
    const {TaskManager, makeWorker, kernels} = globalThis.lab;
    globalThis.manager = new TaskManager({createWorker: makeWorker, workers: 3});
    globalThis.start = (name, count, engine, extra = {}) => {
      let handle;
      const settled = new Promise((resolve) => {
        handle = globalThis.manager.submit(
          {kernel: kernels[name], input: {count}, args: name === 'escape' ? [240, 180, 128] : [], engine, ...extra},
          {onSettled: ({state, values, error, stats}) => resolve({state, engine: stats.engine, code: error?.code, values: values && [...values]})});
      });
      return {handle, settled};
    };
  });
  return page;
}

try {
  const page = await open();
  const [wasm, js] = await page.evaluate(() => Promise.all(['wasm', 'js'].map((engine) => globalThis.start('escape', 43200, engine).settled)));
  assert.deepEqual([wasm.state, wasm.engine, js.state, js.engine], ['done', 'wasm', 'done', 'js']);
  assert.equal(wasm.values.length, 43200);
  assert.deepEqual(wasm.values, js.values);

  const ended = await page.evaluate(async () => {
    const endless = globalThis.start('forever', 9, 'auto');
    const late = globalThis.start('forever', 1, 'auto', {timeoutMs: 200});
    globalThis.setTimeout(() => endless.handle.cancel(), 100);
    const outcomes = [await endless.settled, await late.settled];
    const after = await globalThis.start('escape', 5, 'auto').settled;
    globalThis.manager.release();
    return [...outcomes.map(({state, code}) => [state, code]), after.state, globalThis.manager.liveWorkers];
  });
  assert.deepEqual(ended, [['cancelled', 'CANCELLED'], ['failed', 'TIMEOUT'], 'done', 0]);

  const noWasm = await open("script-src 'unsafe-inline'; worker-src blob:");
  const instead = await noWasm.evaluate(async () => [await globalThis.start('escape', 5, 'auto').settled, await globalThis.start('escape', 5, 'wasm').settled]);
  assert.deepEqual(instead.map(({state, engine, code}) => [state, engine, code]), [['done', 'js', undefined], ['failed', undefined, 'UNAVAILABLE']]);

  const noWorker = await open("script-src 'unsafe-inline'; worker-src 'none'");
  assert.equal((await noWorker.evaluate(() => globalThis.start('escape', 5, 'auto').settled)).code, 'UNAVAILABLE');
  console.log(`Chromium ${browser.version()}: engines agree on 43200 items; cancel, timeout and page policies behave.`);
} finally {
  await browser.close();
}
