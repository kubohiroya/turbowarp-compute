// Real Workers in headless Chromium: what the unit tests replace with a fake.
import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import {build} from 'esbuild';
import {chromium} from 'playwright';

const contents = `
  import {arg, call, get, lower, mandelbrot, mandelbrotSource, op, repeat, save, set, source, until, give, variable} from './tests/helpers.ts';
  import {MATH_FUNCTIONS, typeOf} from './src/ir.ts';
  const item = {op: 'param', index: 0, type: 'num'}, other = {op: 'param', index: 1, type: 'num'};
  const returning = (value) => ({
    program: {version: 2, functions: [], outer: 0, params: [{name: 'a', type: 'num'}, {name: 'b', type: 'num'}], locals: [], result: typeOf(value), body: [{op: 'return', value}]},
    bindings: ['item', {arg: 0}]
  });
  import {typedPrograms} from './tests/typed-programs.ts';
  export const integerKernels = typedPrograms(150, ['i32', 'u32']).map((program) => ({program, bindings: ['item', {arg: 0}]}));
  export const integers = {
    program: {version: 2, functions: [], outer: 0, params: [{name: 'x', type: 'f32'}], locals: [], result: 'i32',
      body: [{op: 'return', value: {op: 'convert', type: 'i32', value: {op: 'param', index: 0, type: 'f32'}}}]}, bindings: ['item']
  };
  export * from './src/engine-js.ts';
  export * from './src/manager.ts';
  export * from './src/make-worker.ts';
  export const kernels = {
    escape: {program: lower([mandelbrotSource, save(mandelbrot)]).program, bindings: ['item', {arg: 0}, {arg: 1}, {arg: 2}]},
    forever: {
      program: lower([source({i: 'number'}), save([until(op('gt', 1, 2), set('a', 1)), give(1)])]).program, bindings: ['item']
    },
    // More rounds than a small limit would allow.
    patient: {program: lower([source({i: 'number'}), save([set('n', arg('i')), repeat(1000000, set('n', op('add', get('n'), 1))), give(get('n'))])]).program, bindings: ['item']},
    // Calls, a counted loop, a variable and a constant sum that is too large for 32 bits.
    nested: {
      program: lower(
        [source({i: 'number'}), save([set('n', 0), repeat(3, set('n', op('add', get('n'), call('twice', {n: arg('i')})))), give(op('add', get('n'), variable('v')))])],
        [source({n: 'integer'}, 'twice'), save([give(op('multiply', 2, arg('n')))])]
      ).program, bindings: ['item']
    },
    overflow: {
      program: lower([source({i: 'number'}), save([give(op('multiply', 3e38, 3e38))])]).program, bindings: ['item']
    },
    ...Object.fromEntries(['add', 'subtract', 'multiply', 'divide', 'mod', 'lt', 'gt', 'equals'].map((op) => [op, returning({op, left: item, right: other})])),
    ...Object.fromEntries(MATH_FUNCTIONS.map((name) => [name, returning({op: 'math', name, value: item})]))
  };`;
const bundle = await build({
  stdin: {contents, resolveDir: process.cwd()}, bundle: true, write: false, format: 'iife', globalName: 'lab'
});
// WebGPU in software, which every computer has and which always answers the same. `--gpu` uses the real one.
const real = process.argv.includes('--gpu');
const browser = await chromium.launch({
  args: ['--enable-unsafe-webgpu', ...(real ? ['--use-angle=metal'] : ['--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader'])]
});
/** Opens a page with this policy and runs tasks there. */
async function open(policy) {
  const page = await browser.newPage();
  // WebGPU is there only for a page that came over HTTPS.
  await page.route('**/*', (route) => route.fulfill({
    contentType: 'text/html', body: policy ? `<meta http-equiv="Content-Security-Policy" content="${policy}">` : '<p>'
  }));
  await page.goto('https://compute.test/');
  await page.addScriptTag({content: bundle.outputFiles[0].text});
  await page.evaluate(() => {
    const {TaskManager, makeWorker, kernels} = globalThis.lab;
    globalThis.manager = new TaskManager({createWorker: makeWorker, workers: 3});
    globalThis.start = (name, count, engine, extra = {}) => {
      let handle;
      const settled = new Promise((resolve) => {
        handle = globalThis.manager.submit(
          {kernel: kernels[name], input: {count}, args: name === 'escape' ? [240, 180, 128] : [], engine, ...extra},
          {onSettled: ({state, values, error, stats}) => resolve({state, engine: stats.engine, code: error?.code, item: error?.place.item, message: error?.message, values: values && [...values]})});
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
  // ---- WebGPU ----
  const gpu = await open();
  const compare = (name, items, args = []) => gpu.evaluate(async ([name, items, args]) => {
    const input = {items: Float64Array.from(items)};
    const [found, expected] = await Promise.all(['webgpu', 'js'].map((engine) => globalThis.start(name, 0, engine, {input, args, outer: [100]}).settled));
    return {found, expected};
  }, [name, items, args]);
  const quarter = Array.from({length: 81}, (_, index) => (index - 40) / 4);
  for (const name of ['add', 'subtract', 'multiply', 'divide', 'mod', 'lt', 'gt', 'equals']) {
    for (const right of [3, -4, 0.25]) {
      const {found, expected} = await compare(name, quarter, [right]);
      assert.equal(found.state, 'done', `${name}: ${found.code}`);
      found.values.forEach((value, index) => assert.ok(Math.abs(value - expected.values[index]) <= 4e-6 * Math.max(1, Math.abs(expected.values[index])),
        `${name} ${quarter[index]} ${right}: ${value}, not ${expected.values[index]}`));
    }
  }
  // Whole quotients must come out whole, or rounding down goes wrong.
  const multiples = Array.from({length: 500}, (_, index) => index * 239);
  for (const name of ['divide', 'mod']) {
    const {found, expected} = await compare(name, multiples, [239]);
    assert.deepEqual(found.values, expected.values);
  }
  const worst = {};
  const angles = Array.from({length: 97}, (_, index) => (index - 48) * 15);
  const samples = {
    sin: angles, cos: angles, tan: angles.filter((angle) => angle % 180 !== 90 && angle % 180 !== -90),
    asin: quarter.map((x) => x / 10), acos: quarter.map((x) => x / 10),
    sqrt: quarter.map((x) => x + 10), ln: quarter.map((x) => x + 10.25), log: quarter.map((x) => x + 10.25)
  };
  for (const name of ['abs', 'floor', 'ceiling', 'round', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'e ^', '10 ^']) {
    const items = samples[name] ?? quarter;
    const {found, expected} = await compare(name, items);
    assert.equal(found.state, 'done', `${name}: ${found.code}`);
    const errors = found.values.map((value, index) => Math.abs(value - expected.values[index]) / Math.max(1, Math.abs(expected.values[index])));
    worst[name] = Math.max(...errors);
    const allowed = ['abs', 'floor', 'ceiling', 'round'].includes(name) ? 0 : ['asin', 'acos'].includes(name) ? 1e-2
      // WGSL allows sine and cosine to be off by 2 ** -11.
      : ['sin', 'cos', 'tan'].includes(name) ? 2 ** -9 : 5e-5;
    assert.ok(worst[name] <= allowed, `${name} is off by ${worst[name]} at ${items[errors.indexOf(worst[name])]}`);
  }
  for (const [name, items, args, item] of [
    ['divide', [1, 2, 3], [0], 0], ['mod', [1], [0], 0], ['multiply', [1, 1e30, 3e38], [1e30], 1], ['sqrt', [4, 1, -1], [], 2],
    ['ln', [1, 0], [], 1], ['asin', [1, 1.5], [], 1], ['tan', [0, 90], [], 1], ['10 ^', [2, 39], [], 1], ['overflow', [1], [], 0]
  ]) {
    const {found} = await compare(name, items, args);
    assert.deepEqual([found.code, found.item], ['NUMERIC', item], name);
  }
  assert.deepEqual((await compare('nested', [1, 2, 3])).found.values, [106, 112, 118]);
  assert.equal((await compare('nested', [1, 2.5])).found.code, 'NUMERIC');

  // With declared integers nothing is approximate, so every bit has to agree.
  const typed = await gpu.evaluate(async () => {
    const {integerKernels, integers} = globalThis.lab;
    const run = async (kernel, items, args) => {
      const input = {items: Float64Array.from(items)};
      const found = await new Promise((resolve) => {
        globalThis.manager.submit({kernel, input, args, engine: 'webgpu'}, {onSettled: ({values, error}) => resolve(values ? [...values] : [error.code, error.place.item])});
      });
      // In one piece, so that the first item that fails is the one reported, as on the GPU.
      const {values, fault} = globalThis.lab.createJsEngine(kernel)({start: 0, count: items.length, ...input, args, outer: []});
      const expected = values ? [...values] : ['NUMERIC', fault];
      return {found, expected};
    };
    const wrong = [];
    for (const [index, kernel] of integerKernels.entries()) {
      const {found, expected} = await run(kernel, [7, 0, -1, -2147483648, 2147483647, 123456789], [4294967295]);
      if (JSON.stringify(found) !== JSON.stringify(expected)) wrong.push({index, found, expected});
    }
    const fractions = [0.9, -0.9, 3.7, -3.7, 2147483648, 4294967296, 6442450944, -2147483648, -2147483904, -1e10].map(Math.fround);
    return {wrong, conversion: await run(integers, fractions, [])};
  });
  assert.deepEqual(typed.wrong, []);
  assert.deepEqual(typed.conversion.found, typed.conversion.expected);

  // Written by hand: WAT and WGSL give what the blocks give, long loops run to their end, and an error names its line.
  const written = await gpu.evaluate(async () => {
    const params = [{name: 'i', type: 'u32'}];
    const wat = `(func (param $x i32) (result i32)
      (local.set $x (i32.mul (local.get $x) (i32.const 1103515245)))
      (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 15))))`;
    const wgsl = `fn kernel(i: u32) -> u32 {
      var x = i * 1103515245u;
      for (var n = 0u; n < 1u; n++) { x ^= x >> 15u; }
      return x;
    }`;
    const run = (language, source, count) => new Promise((resolve) => {
      globalThis.manager.submit({kernel: {program: {language, source, params, result: 'u32'}, bindings: ['index']}, input: {count}, args: [], engine: language === 'wat' ? 'auto' : 'webgpu'},
        {onSettled: ({state, values, error, stats}) => resolve({state, engine: stats.engine, values, code: error?.code, message: error?.message, ms: stats.totalMs})});
    });
    const count = 1048576;
    const [cpu, gpuDone] = [await run('wat', wat, count), await run('wgsl', wgsl, count)];
    const right = (values) => values?.length === count && values.every((value, index) => {
      const x = Math.imul(index, 1103515245);
      return value === ((x ^ (x >>> 15)) >>> 0);
    });
    const patient = await run('wgsl', 'fn kernel(i: u32) -> u32 { var n = i; for (var k = 0u; k < 1000000u; k++) { n = n * 5u + 1u; } return n; }', 3);
    const wrong = await run('wgsl', 'fn kernel(i: u32) -> u32 {\n  return i + 1f;\n}', 3);
    return {states: [cpu.state, cpu.engine, gpuDone.state, gpuDone.engine], right: [right(cpu.values), right(gpuDone.values)], patient: [...patient.values], wrong: [wrong.code, wrong.message.slice(0, 7)], ms: [cpu.ms, gpuDone.ms]};
  });
  console.log(`1048576 handwritten items: WebAssembly ${written.ms[0].toFixed(0)} ms, WebGPU ${written.ms[1].toFixed(0)} ms`);
  delete written.ms;
  assert.deepEqual(written, {states: ['done', 'wasm', 'done', 'webgpu'], right: [true, true], patient: [0, 1, 2].map((n) => { for (let k = 0; k < 1000000; k++) n = (Math.imul(n, 5) + 1) >>> 0; return n; }), wrong: ['COMPILE', 'Line 2:']});

  const [far, limits] = await gpu.evaluate(async () => {
    const {start} = globalThis;
    const patient = start('patient', 3, 'webgpu');
    const late = start('escape', 43200, 'webgpu', {timeoutMs: 1});
    const stopped = start('escape', 43200, 'webgpu');
    stopped.handle.cancel();
    const outcomes = [await patient.settled, await late.settled, await stopped.settled];
    return [await start('escape', 43200, 'webgpu').settled, outcomes.map(({code, values}) => code ?? values)];
  });
  assert.deepEqual(limits, [[1000000, 1000001, 1000002], 'TIMEOUT', 'CANCELLED']);
  assert.deepEqual([far.state, far.engine], ['done', 'webgpu']);
  const differing = far.values.filter((value, index) => value !== js.values[index]).length;
  assert.ok(differing < 43200 * 0.01, `${differing} items differ`);

  // The device is lost in the middle of a task, and then again while nothing runs.
  const lost = await gpu.evaluate(async () => {
    const {TaskManager, makeWorker} = globalThis.lab;
    const create = globalThis.URL.createObjectURL;
    globalThis.URL.createObjectURL = (blob) => create.call(globalThis.URL, new globalThis.Blob([`
      let device, breakNext = true;
      const request = GPUAdapter.prototype.requestDevice, submit = GPUQueue.prototype.submit;
      GPUAdapter.prototype.requestDevice = async function (...args) { return device = await request.apply(this, args); };
      GPUQueue.prototype.submit = function (...args) { submit.apply(this, args); if (breakNext) { breakNext = false; device.destroy(); } };
      addEventListener('message', ({data}) => { if (data === 'lose') { device.lost.then(() => postMessage('lost')); device.destroy(); } });
    `, blob], {type: 'text/javascript'}));
    let made = 0, worker;
    globalThis.manager.release();
    globalThis.manager = new TaskManager({createWorker: () => { made++; return worker = makeWorker(); }});
    const first = globalThis.start('escape', 43200, 'webgpu'), waiting = globalThis.start('escape', 9, 'webgpu');
    const outcomes = [await first.settled, await waiting.settled];
    await new Promise((resolve) => {
      worker.addEventListener('message', ({data}) => { if (data === 'lost') resolve(); });
      worker.postMessage('lose');
    });
    outcomes.push(await globalThis.start('escape', 9, 'webgpu').settled);
    globalThis.manager.release();
    return {made, outcomes: outcomes.map(({state, code}) => code ?? state), left: globalThis.manager.liveWorkers};
  });
  assert.deepEqual(lost, {made: 1, outcomes: ['DEVICE_LOST', 'done', 'done'], left: 0});
  // A GPU that never answers: the Worker gives the device up in time and goes on with another one.
  const silent = await (await open()).evaluate(async () => {
    const {TaskManager, makeWorker} = globalThis.lab;
    const create = globalThis.URL.createObjectURL;
    globalThis.URL.createObjectURL = (blob) => create.call(globalThis.URL, new globalThis.Blob([`
      let silent = true;
      const map = GPUBuffer.prototype.mapAsync, destroy = GPUDevice.prototype.destroy;
      GPUBuffer.prototype.mapAsync = function (...args) { if (!silent) return map.apply(this, args); silent = false; return new Promise(() => {}); };
      GPUDevice.prototype.destroy = function () { postMessage('destroyed'); destroy.call(this); };
    `, blob], {type: 'text/javascript'}));
    let made = 0, destroyed = 0;
    globalThis.manager = new TaskManager({createWorker: () => {
      made++;
      const worker = makeWorker();
      worker.addEventListener('message', ({data}) => { if (data === 'destroyed') destroyed++; });
      return worker;
    }});
    const late = globalThis.start('escape', 9, 'webgpu', {timeoutMs: 1500}), waiting = globalThis.start('escape', 9, 'webgpu');
    const outcomes = [await late.settled, await waiting.settled, await globalThis.start('escape', 9, 'webgpu').settled];
    globalThis.manager.release();
    return {made, destroyed, outcomes: outcomes.map(({state, code}) => code ?? state)};
  });
  assert.deepEqual(silent, {made: 1, destroyed: 1, outcomes: ['TIMEOUT', 'done', 'done']});
  console.log(`WebGPU (${real ? 'the GPU of this computer' : 'software'}): ${differing} of 43200 items differ from 64 bits; largest errors`,
    Object.fromEntries(Object.entries(worst).map(([name, error]) => [name, error.toExponential(1)])));
  console.log(`Chromium ${browser.version()}: engines agree on 43200 items; cancel, timeout and page policies behave.`);
} finally {
  await browser.close();
}
