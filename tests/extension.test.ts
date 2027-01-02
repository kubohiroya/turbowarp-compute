import {installArrays} from '@kubohiroya/turbowarp-arrays/port';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import definitions from '../src/block-definitions.json' with {type: 'json'};
import {bundleModuleMetadata, createExtension} from '../src/bundle-module.js';
import {fromFlags} from '../src/collect.js';
import {ComputeError} from '../src/errors.js';
import {createJsEngine} from '../src/engine-js.js';
import {ComputeExtension} from '../src/extension.js';
import {FOLD, foldItems} from '../src/fold.js';
import {CALL_BLOCKS_PORT, FUNCTION_CALLS_PORT, type CallResult, type FunctionCallsPort, type FunctionSource, type SavedBlocks} from '../src/function-port.js';
import type {Kernel} from '../src/kernel.js';
import {japaneseLabels} from '../src/japanese-labels.js';
import type {TaskCallbacks, TaskManager, TaskOutcome, TaskRequest} from '../src/manager.js';
import type {ScratchApi} from '../src/runtime-api.js';
import {bufferItem, item, sizeOf} from './array-programs.js';
import {neighbor} from './grid-programs.js';
import {arg, call, CALL_OPCODE, give, into, op, port, save, source, variable} from './helpers.js';

const util = {target: {id: 'cat'}};
const functions: Record<string, {source: FunctionSource; blocks: SavedBlocks}> = {};
const define = (made: FunctionSource, ...script: Parameters<typeof save>[0]) => {
  functions[made.name] = {source: {...made, targetId: made.name}, blocks: save(script)};
};
let listeners: Record<string, (value?: unknown) => void>;
let calls: {callee: string; args: unknown; targetId: string}[];
let adopted: Promise<unknown>[];
let submitted: {request: TaskRequest; callbacks: TaskCallbacks; settled: boolean}[];
let gone: Set<string>;
let variables: Record<string, unknown>;
let extension: ComputeExtension;
let runtime: Record<string | symbol, unknown>;

/** Works a task out at once when the test asks for it. */
function finish(index = submitted.length - 1, failure?: ComputeError): void {
  const entry = submitted[index]!;
  if (entry.settled) return;
  entry.settled = true;
  const {request: {kernel, input, args, outer = [], arrays}, callbacks} = entry;
  const stats = {totalMs: 1.234, workMs: 1, runMs: 1, engine: 'wasm' as const};
  let outcome: TaskOutcome;
  if (failure) outcome = {state: failure.code === 'CANCELLED' ? 'cancelled' : 'failed', error: failure, stats};
  else {
    const size = 'items' in input ? input.items.length : input.count;
    const {fold} = kernel, count = fold ? Math.ceil(size / FOLD) : size;
    const read = [...(arrays ?? []), ...(fold?.items && 'items' in input ? [foldItems(fold.items, input.items)] : [])];
    const result = createJsEngine(kernel as Kernel)({start: 0, count, args: fold ? [...args, 0] : args, outer, arrays: read, ...(!fold && 'items' in input ? {items: input.items} : {})});
    if (!('values' in result)) throw new Error('fault');
    outcome = {state: 'done', values: kernel.collect ? fromFlags(result.values, 0) : result.values, stats};
  }
  callbacks.onSettled(outcome);
}

function host(language: string, extra: Partial<ScratchApi> = {}): ScratchApi {
  const translate = Object.assign((message: string | {default: string}) => (typeof message === 'string' ? message : message.default), {language});
  return {
    extensions: {unsandboxed: true, register: vi.fn()},
    BlockType: {COMMAND: 'command', REPORTER: 'reporter', BOOLEAN: 'Boolean', HAT: 'hat'},
    ArgumentType: {STRING: 'string', NUMBER: 'number', BOOLEAN: 'Boolean'},
    Cast: {toString: String, toNumber: (value) => Number(value) || 0, toBoolean: Boolean},
    translate, ...extra
  };
}

beforeEach(() => {
  listeners = {}; calls = []; adopted = []; submitted = []; gone = new Set(); variables = {'speed-id': '3'};
  define(source({x: 'number', by: 'number'}, 'scale'), give(op('multiply', arg('x'), arg('by'))));
  define(source({x: 'number', at: 'number'}, 'place'), give(op('add', op('multiply', arg('x'), 100), arg('at'))));
  define(source({x: 'integer'}, 'big'), give(op('gt', arg('x'), 5)));
  define({...source({x: 'number'}, 'half'), returns: {type: 'integer'}}, give(op('divide', arg('x'), 2)));
  define({...source({x: 'number'}, 'texty'), returns: {type: 'string'}}, give(arg('x')));
  define(source({x: 'number'}, 'faster'), give(op('multiply', arg('x'), variable('speed'))));
  define(source({x: 'number'}, 'called'), give(call('faster', {x: arg('x')})));
  define(source({x: 'number'}, 'random'), give({opcode: 'operator_random'}));
  define(source({result: 'array', error: 'string', task: 'number'}, 'show'));
  define(source({result: 'array'}, 'brief'));
  runtime = {
    on: (event: string, listener: (value?: unknown) => void) => { listeners[event] = listener; },
    getTargetById: (id: string) => (gone.has(id) ? undefined : {id, blocks: {_blocks: functions[id]?.blocks ?? {}},
      lookupVariableById: (name: string) => (name in variables ? {value: variables[name]} : undefined)}),
    targets: [],
    [CALL_BLOCKS_PORT]: {opcode: CALL_OPCODE},
    [FUNCTION_CALLS_PORT]: {
      ...port,
      resolve: (callee: string) => functions[callee]?.source,
      call: (callee: string, args: unknown, targetId: string) => {
        calls.push({callee, args, targetId});
        return functions[callee] ? Promise.resolve('') : Promise.reject(new Error(`Unknown function: ${callee}`));
      },
      adopt: (promise: Promise<unknown>) => { adopted.push(promise); promise.catch(() => {}); return {$promise: 'p_1'}; }
    }
  };
  const manager = {
    submit(request: TaskRequest, callbacks: TaskCallbacks) {
      const index = submitted.push({request, callbacks, settled: false}) - 1;
      return {id: index, cancel: () => finish(index, new ComputeError('CANCELLED', 'cancelled'))};
    },
    cancelAll: () => submitted.forEach((_, index) => finish(index, new ComputeError('CANCELLED', 'stopped'))),
    release: vi.fn()
  };
  extension = new ComputeExtension(host('en', {vm: {runtime: runtime as never}}), manager as unknown as TaskManager);
});
const start = (FUNCTION: string, ITEMS: unknown, ARGS = '{}', THEN = 'show', ENGINE = 'auto') =>
  extension.startItems({FUNCTION, ITEMS, ARGS, THEN, ENGINE}, util);
const info = (INFO: string, TASK: unknown = extension.lastTask()) => extension.taskInfo({TASK, INFO});

describe('starting a task', () => {
  it('goes on at once and calls the function with the results later', () => {
    start('scale', '[1,2,3]', '{"by":10}');
    expect([calls.length, info('state'), extension.lastError()]).toEqual([0, 'queued', '']);
    submitted[0]!.callbacks.onStarted!();
    submitted[0]!.callbacks.onProgress!(1, 3);
    expect([info('state'), info('progress')]).toEqual(['running', 33]);
    finish();
    expect(calls).toEqual([{callee: 'show', targetId: 'cat', args: {result: [10, 20, 30], error: '', task: 1}}]);
    expect(['state', 'progress', 'engine', 'time', 'error', 'other'].map((name) => info(name))).toEqual(['done', 100, 'wasm', 1.2, '', '']);
  });

  it('passes only what the function to call declares', () => {
    start('scale', '[1]', '{"by":2}', 'brief');
    finish();
    expect(calls[0]!.args).toEqual({result: [2]});
  });

  it('gives the arguments left out the item and its number', () => {
    start('place', '[7,8]');
    finish();
    extension.startCount({FUNCTION: 'place', COUNT: 3, ARGS: '{}', THEN: 'show', ENGINE: 'js'}, util);
    expect(submitted[1]!.request).toMatchObject({engine: 'js', input: {count: 3}, kernel: {bindings: ['item', 'index']}});
    finish();
    expect(calls.map(({args}) => (args as {result: unknown}).result)).toEqual([[700, 801], [0, 101, 202]]);
    start('place', '[7,8]', '{"x":1}');
    finish();
    expect(calls[2]!.args).toMatchObject({result: [107, 108]});
  });

  it('reports booleans as booleans', () => {
    start('big', [5, 6]);
    finish();
    expect(calls[0]!.args).toMatchObject({result: [false, true]});
  });

  it('hands a reference to the await blocks', async () => {
    const args = {FUNCTION: 'scale', ITEMS: '[4]', ARGS: '{"by":2}', ENGINE: 'auto'};
    expect(extension.promiseItems(args, util)).toBe('{"$promise":"p_1"}');
    finish();
    await expect(adopted[0]).resolves.toEqual([8]);
    extension.promiseItems(args, util);
    extension.cancelTask({TASK: extension.lastTask()});
    await expect(adopted[1]).rejects.toThrow('CANCELLED');
    extension.promiseCount({FUNCTION: 'random', COUNT: 1, ARGS: '{}', ENGINE: 'auto'}, util);
    await expect(adopted[2]).rejects.toThrow('NOT_CONVERTIBLE');
    expect(calls).toEqual([]);
  });

  it.each([
    ['nowhere', '[1]', '{}', 'INVALID_INPUT: There is no function nowhere here.'],
    ['random', '[1]', '{}', 'NOT_CONVERTIBLE: This block cannot be converted (block b2, operator_random).'],
    ['texty', '[1]', '{}', 'NOT_CONVERTIBLE: texty is defined to return "string"'],
    ['scale', 'pear', '{}', 'INVALID_INPUT: The items must be JSON.'],
    ['scale', '{}', '{}', 'INVALID_INPUT: The items must be a JSON array or a buffer.'],
    ['scale', '[1,"2"]', '{}', 'INVALID_INPUT: Item 1 (from 0) must be a number.'],
    ['big', '[1,2.5]', '{}', 'INVALID_INPUT: Item 1 (from 0) must be a whole number.'],
    ['scale', '[1]', '[]', 'INVALID_INPUT: The arguments must be a JSON object.'],
    ['scale', '[1]', '{"by":true}', 'INVALID_INPUT: Argument by must be a number.'],
    ['scale', '[1]', '{"z":1}', 'INVALID_INPUT: scale has no argument z.'],
    ['scale', '[1]', '{"x":1,"by":1}', '0 are left out'],
    ['scale', Array(100_001).fill(1), '{}', 'LIMIT: 100001 items']
  ])('reports %s that cannot start to the same function', async (name, items, args, message) => {
    start(name, items, args);
    expect(extension.lastError()).toContain(message);
    expect(calls).toEqual([]);
    await Promise.resolve();
    expect(calls[0]).toMatchObject({callee: 'show', args: {result: [], error: extension.lastError(), task: 1}});
    expect([info('state'), info('error'), submitted.length]).toEqual(['failed', extension.lastError(), 0]);
  });

  it('takes the value that a variable has at the start', () => {
    start('called', '[1,2]');
    variables['speed-id'] = 100;
    finish();
    expect(calls[0]!.args).toMatchObject({result: [3, 6]});
    for (const value of ['fast', '', true, Infinity]) {
      variables['speed-id'] = value;
      start('faster', '[1]');
      expect(extension.lastError()).toBe('INVALID_INPUT: The variable speed must hold a number.');
    }
  });

  it('refuses numbers that a GPU would change', () => {
    const gpu = (items: string, by = '{"by":0.1}') => { start('scale', items, by, 'show', 'webgpu'); return extension.lastError(); };
    expect(gpu('[1,16777216,-0.3]')).toBe('');
    expect(submitted[0]!.request.engine).toBe('webgpu');
    expect(gpu('[1,16777217]')).toContain('Item 1 (from 0) is 16777217. WebGPU works with 32-bit numbers');
    expect(gpu('[1]', '{"by":1e300}')).toContain('An argument is 1e+300');
    define(source({x: 'number'}, 'far'), give(op('add', arg('x'), 20000000)));
    start('far', '[1]', '{}', 'show', 'webgpu');
    expect(extension.lastError()).toContain('A number in the function is 20000000');
    start('far', '[1]');
    expect(extension.lastError()).toBe('');
  });

  it('brings values into the declared type, or refuses them', () => {
    const made = source({}, 'typed');
    define({...made, parameters: {type: 'object', properties: {x: {type: 'integer', format: 'uint32'}, by: {type: 'number', format: 'float'}}}},
      give(op('multiply', into(arg('x'), 'f32'), arg('by'))));
    start('typed', '[4294967295,0]', '{"by":0.1}', 'show', 'webgpu');
    expect(extension.lastError()).toBe('');
    expect(submitted[0]!.request.args).toEqual([Math.fround(0.1)]);
    start('typed', '[1,-1]', '{"by":0.1}');
    expect(extension.lastError()).toBe('INVALID_INPUT: Item 1 (from 0) is -1, which does not fit into u32.');
    start('typed', '[1]', '{"by":1e300}');
    expect(extension.lastError()).toContain('does not fit into f32');
    define(source({x: 'number'}, 'wide'), give(into(arg('x'), 'f64')));
    start('wide', '[1]', '{}', 'show', 'webgpu');
    expect(extension.lastError()).toContain('64 bits');
    start('wide', '[1]');
    expect(extension.lastError()).toBe('');
  });

  it('collects the numbers of the items for which a function is true', async () => {
    const collect = (FUNCTION: string, ITEMS: unknown, ENGINE = 'auto') =>
      extension.startCollect({FUNCTION, ITEMS, ARGS: '{}', BUFFER: 'found', THEN: 'show', ENGINE}, util);
    const found = () => Array.from({length: extension.bufferLength({BUFFER: 'found'})}, (_, INDEX) => extension.bufferItem({BUFFER: 'found', INDEX}));
    collect('big', '[6,1,9,5,7]');
    finish();
    expect([found(), calls[0]!.args]).toEqual([[0, 2, 4], {result: 'found', error: '', task: 1}]);
    // They can be the items of the next task, and keep their type.
    collect('big', extension.buffer({BUFFER: 'found'}));
    expect(submitted[1]!.request.input).toEqual({items: Float64Array.of(0, 2, 4)});
    finish();
    expect([found(), info('state'), extension.lastError()]).toEqual([[], 'done', '']);
    extension.promiseCollect({FUNCTION: 'big', ITEMS: 8, ARGS: '{}', BUFFER: 'found', ENGINE: 'js'}, util);
    finish();
    expect([await adopted[0], found()]).toEqual(['found', [6, 7]]);
    collect('half', 3);
    expect(extension.lastError()).toBe('NOT_CONVERTIBLE: To collect numbers, half has to return true or false, not a number.');
    expect([submitted.length, found()]).toEqual([3, [6, 7]]);
  });

  it('keeps numbers in buffers from one task to the next', () => {
    const into = (FUNCTION: string, ITEMS: unknown, ARGS = '{}', BUFFER = 'out', ENGINE = 'auto') =>
      extension.startInto({FUNCTION, ITEMS, ARGS, BUFFER, THEN: 'show', ENGINE}, util);
    const item = (INDEX: number, BUFFER = 'out') => extension.bufferItem({BUFFER, INDEX});
    into('scale', 200000, '{"by":2}');
    expect(submitted[0]!.request.input).toEqual({count: 200000});
    finish();
    expect(calls.at(-1)!.args).toEqual({result: 'out', error: '', task: 1});
    expect([extension.bufferLength({BUFFER: 'out'}), item(199999), item(200000), item(-1), item(0, 'none')]).toEqual([200000, 399998, '', '', '']);
    into('scale', extension.buffer({BUFFER: 'out'}), '{"by":2}');
    extension.replaceItem({BUFFER: 'out', INDEX: 1, VALUE: 5});
    expect(item(1)).toBe(5);
    finish();
    expect([item(1), item(199999)]).toEqual([4, 799996]);
    start('scale', extension.buffer({BUFFER: 'out'}), '{"by":2}');
    expect(extension.lastError()).toContain('LIMIT: 200000 items are more than the 100000 a task without a buffer can take');
    into('big', '[1,9]');
    finish();
    expect([item(0), item(1)]).toEqual([false, true]);
    into('scale', 16777217, '{"by":2}');
    expect(extension.lastError()).toContain('LIMIT');
    into('scale', extension.buffer({BUFFER: 'none'}), '{"by":2}');
    expect(extension.lastError()).toBe('INVALID_INPUT: There is no buffer none.');
    expect(JSON.parse(extension.promiseInto({FUNCTION: 'scale', ITEMS: '[4]', ARGS: '{"by":2}', BUFFER: 'later', ENGINE: 'auto'}, util))).toEqual({$promise: 'p_1'});
    finish();
    extension.deleteBuffer({BUFFER: 'out'});
    expect([extension.bufferLength({BUFFER: 'out'}), item(0, 'later')]).toEqual([0, 8]);
    listeners.RUNTIME_DISPOSED!();
    expect(extension.bufferLength({BUFFER: 'later'})).toBe(0);
  });

  it('steps through a table, and keeps its shape', async () => {
    const arrays = installArrays(runtime as never);
    define(source({cell: 'number'}, 'shift'), give(neighbor(1, 0)));
    define(source({cell: 'number'}, 'above'), give(op('gt', arg('cell'), 2)));
    const table = JSON.stringify(arrays.adopt(new Uint8Array([1, 2, 3, 4]), {shape: [2, 2]}));
    const args = {FUNCTION: 'shift', ITEMS: table as unknown, TIMES: '3', AROUND: 2, EDGE: 'wrap', ARGS: '{}', ENGINE: 'auto', BUFFER: 'out'};
    const step = (changed: Partial<typeof args> = {}) => {
      extension.startSteps({...args, THEN: 'show', ...changed}, util);
      return extension.lastError();
    };
    expect(step()).toBe('');
    expect(submitted[0]!.request).toMatchObject({grid: {rows: 2, columns: 2, times: 3}, kernel: {grid: {around: 2, edge: 'wrap'}}, input: {items: Float64Array.of(1, 2, 3, 4)}});
    submitted[0]!.callbacks.onSettled({state: 'done', values: Float64Array.of(2, 1, 4, 3), stats: {totalMs: 1, workMs: 1, runMs: 1}});
    expect(calls[0]!.args).toEqual({result: 'out', error: '', task: 1});
    expect(arrays.read(arrays.parse(extension.bufferArray({BUFFER: 'out'}, util))).shape).toEqual([2, 2]);
    extension.promiseSteps({...args, ITEMS: extension.buffer({BUFFER: 'out'})}, util);
    expect(submitted[1]!.request.input).toEqual({items: Float64Array.of(2, 1, 4, 3)});
    submitted[1]!.callbacks.onSettled({state: 'done', values: Float64Array.of(1, 2, 3, 4), stats: {totalMs: 1, workMs: 1, runMs: 1}});
    expect(await adopted[0]).toBe('out');

    expect(info('steps')).toBe('');
    const settling = {...args, TIMES: '50', BACK: 'two ago', WITHIN: '0.5'};
    extension.startSettle({...settling, THEN: 'show'}, util);
    expect(submitted[2]!.request).toMatchObject({grid: {rows: 2, columns: 2, times: 50, within: 0.5}, kernel: {grid: {around: 2, edge: 'wrap', back: 2}}});
    submitted[2]!.callbacks.onSettled({state: 'done', values: Float64Array.of(1, 2, 3, 4), steps: 7, stats: {totalMs: 1, workMs: 1, runMs: 1}});
    expect([info('steps'), info('progress'), calls.at(-1)!.args]).toEqual([7, 100, {result: 'out', error: '', task: 3}]);
    extension.promiseSettle({...settling, BACK: 'previous', WITHIN: ''}, util);
    expect(submitted[3]!.request).toMatchObject({grid: {within: 0}, kernel: {grid: {back: 1}}});
    extension.promiseSettle({...settling, WITHIN: -1}, util);
    expect(extension.lastError()).toContain('The difference must be a number, 0 or more');
    extension.promiseSettle({...settling, BACK: 'x'}, util);
    expect(extension.lastError()).toContain('cannot be compared with x');

    expect(step({ITEMS: '[1,2]'})).toContain('must be a table');
    expect(step({AROUND: 99})).toContain('0 to 15 cells far');
    expect(step({FUNCTION: 'above'})).toContain('returns a boolean, which cannot be the cell of the next step');
    extension.implement({FUNCTION: 'shift', LANGUAGE: 'wgsl', SOURCE: 'fn kernel(cell: f32) -> f32 { return cell; }'}, util);
    expect(step({ENGINE: 'webgpu'})).toContain('works only with blocks');
    start('shift', '[1]');
    expect(extension.lastError()).toContain('only a function that steps through a table can do');
    expect([submitted.length, extension.neighbor()]).toEqual([4, '']);
  });

  it('reduces items to one value, without a buffer', async () => {
    define(source({sum: 'number', x: 'number'}, 'add'), give(op('add', op('add', arg('sum'), arg('x')), op('multiply', 0, variable('speed')))));
    define(source({a: 'boolean', b: 'boolean'}, 'either'), give(op('or', arg('a'), arg('b'))));
    define({...source({a: 'integer', b: 'integer'}, 'whole'), returns: {type: 'integer'}}, give(op('add', arg('a'), arg('b'))));
    const args = {FUNCTION: 'scale', ITEMS: '[1,2,3]' as unknown, ARGS: '{"by":10}', COMBINE: 'add', INITIAL: '100' as unknown, ENGINE: 'auto'};
    const reduce = (changed: Partial<typeof args> = {}) => {
      extension.startReduce({...args, THEN: 'show', ...changed}, util);
      return extension.lastError();
    };
    expect(reduce()).toBe('');
    finish();
    expect(calls[0]!.args).toEqual({result: 160, error: '', task: 1});
    expect([info('state'), info('progress'), info('engine')]).toEqual(['done', 100, 'wasm']);

    // Two rounds: 300 numbers from 0, with a variable that each of the functions reads.
    extension.promiseReduce({...args, FUNCTION: 'faster', ITEMS: '300', ARGS: '{}'}, util);
    finish(1);
    finish(2);
    expect(await adopted[0]).toBe(3 * 44_850 + 100);
    expect(submitted[2]!.request).toMatchObject({input: {items: {length: 2}}, fold: {covers: 256, total: 300}});

    reduce({FUNCTION: 'big', COMBINE: 'either', INITIAL: 'false', ARGS: '{}'});
    finish();
    expect(calls[1]!.args).toMatchObject({result: false});
    reduce({ITEMS: '[]', INITIAL: 7});
    finish();
    expect(calls[2]!.args).toMatchObject({result: 7});

    const sent = submitted.length;
    for (const [changed, message] of [
      [{COMBINE: 'half'}, 'half has to take two arguments'], [{COMBINE: 'either'}, 'scale returns a number without a type, but either takes a boolean'],
      [{COMBINE: 'missing'}, 'no function missing'], [{INITIAL: 'x'}, 'The initial value must be JSON'], [{INITIAL: ''}, 'The initial value must be a number'],
      [{COMBINE: 'whole', INITIAL: 0.5}, 'The initial value must be a whole number'], [{ITEMS: '4294967296'}, 'LIMIT: 4294967296 items'],
      [{ITEMS: '16777218', ENGINE: 'webgpu'}, 'Give it the type uint32'], [{INITIAL: 16_777_217, ENGINE: 'webgpu'}, 'WebGPU works with 32-bit numbers']
    ] as const) expect(reduce(changed)).toContain(message);
    extension.implement({FUNCTION: 'add', LANGUAGE: 'wat', SOURCE: '(func (param f64 f64) (result f64) (local.get 0))'}, util);
    expect(reduce()).toContain('is written by hand for this engine, but reducing works only with blocks');
    await Promise.resolve();
    expect([submitted.length, calls.at(-1)!.args]).toEqual([sent, {result: '', error: info('error'), task: extension.lastTask()}]);
  });

  it('computes with arrays of other extensions, and gives them copies of its buffers', () => {
    const arrays = installArrays(runtime as never);
    const text = (...given: Parameters<typeof arrays.adopt>) => JSON.stringify(arrays.adopt(...given));
    const into = (ITEMS: unknown, FUNCTION = 'scale') => {
      extension.startInto({FUNCTION, ITEMS, ARGS: FUNCTION === 'scale' ? '{"by":2}' : '{}', BUFFER: 'out', THEN: 'show', ENGINE: 'auto'}, util);
      if (!extension.lastError()) finish();
      return extension.lastError();
    };
    const copied = (BUFFER = 'out') => {
      const given = extension.bufferArray({BUFFER}, util);
      const {array, shape} = arrays.read(arrays.parse(given));
      return [array.constructor.name, shape, [...array as Float64Array]];
    };
    const picture = text(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255]), {shape: [2, 1, 4]});
    expect([into(picture), copied()]).toEqual(['', ['Float64Array', [2, 1, 4], [2, 4, 6, 510, 8, 10, 12, 510]]]);
    // The shape goes on from buffer to buffer, and the array stays as it was.
    expect([into(extension.buffer({BUFFER: 'out'}), 'big'), copied()]).toEqual(['', ['Uint8Array', [2, 1, 4], [0, 0, 1, 1, 1, 1, 1, 1]]]);
    expect([...arrays.read(arrays.parse(picture)).array as Uint8ClampedArray]).toEqual([1, 2, 3, 255, 4, 5, 6, 255]);
    extension.setBuffer({BUFFER: 'table', NUMBERS: text(new Int16Array([1, -2]), {shape: [1, 2]}), TYPE: 'i32'});
    expect([extension.lastError(), copied('table')]).toEqual(['', ['Int32Array', [1, 2], [1, -2]]]);
    expect([into(3, 'faster'), copied()]).toEqual(['', ['Float64Array', [3], [0, 3, 6]]]);
    start('scale', text(new Int32Array([1, 2])), '{"by":2}');
    finish();
    expect(calls.at(-1)!.args).toMatchObject({result: [2, 4]});

    expect(into(text(new Float64Array([1, Infinity])))).toBe('INVALID_INPUT: Item 1 (from 0) must be a number.');
    expect(into(text(new Float32Array([0.5])), 'big')).toContain('must be a whole number');
    expect(into(text(new BigInt64Array(1)))).toBe('INVALID_INPUT: Integers of 64 bits cannot be computed with.');
    expect(into(text(new Uint8Array(16777217)))).toMatch(/^LIMIT: 16777217 items/);
    const lent = text(new Uint8Array(1));
    arrays.lend(arrays.parse(lent));
    expect([into(lent), into('{"$array":"gone"}')]).toEqual([expect.stringMatching(/^LENT: /), expect.stringMatching(/^NOT_FOUND: /)]);
    expect([extension.bufferArray({BUFFER: 'none'}, util), extension.lastError()]).toEqual(['', 'INVALID_INPUT: There is no buffer none.']);
  });

  it('starts tasks with the time limit that was set', () => {
    const limit = (SECONDS: unknown) => { extension.setTimeLimit({SECONDS}); start('scale', '[1]', '{"by":2}'); return submitted.at(-1)!.request.timeoutMs; };
    start('scale', '[1]', '{"by":2}');
    expect([submitted[0]!.request.timeoutMs, limit(2.5), limit(0)]).toEqual([30000, 2500, 0]);
    extension.setTimeLimit({SECONDS: -1});
    expect(extension.lastError()).toBe('INVALID_INPUT: The time limit must be 0 or more seconds.');
    listeners.RUNTIME_DISPOSED!();
    start('scale', '[1]', '{"by":2}');
    expect(submitted.at(-1)!.request.timeoutMs).toBe(30000);
  });

  it('fills buffers by hand, with numbers that fit', () => {
    const fill = (NUMBERS: unknown, TYPE: string) => { extension.setBuffer({BUFFER: 'b', NUMBERS, TYPE}); return extension.lastError(); };
    expect([fill('[1,-2]', 'i32'), extension.bufferItem({BUFFER: 'b', INDEX: 1})]).toEqual(['', -2]);
    expect(fill('[1,-2]', 'u32')).toBe('INVALID_INPUT: Item 1 (from 0) is -2, which does not fit into u32.');
    expect(fill('5', 'f64')).toBe('INVALID_INPUT: The items must be a JSON array or a buffer.');
    extension.replaceItem({BUFFER: 'b', INDEX: 0, VALUE: 3.9});
    expect(extension.bufferItem({BUFFER: 'b', INDEX: 0})).toBe(3);
    start('big', extension.buffer({BUFFER: 'b'}));
    finish();
    expect(calls.at(-1)!.args).toMatchObject({result: [false, false]});
    fill('[0.1]', 'f32');
    extension.replaceItem({BUFFER: 'b', INDEX: 0, VALUE: 1e300});
    expect([extension.lastError(), extension.bufferItem({BUFFER: 'b', INDEX: 0})]).toEqual(['INVALID_INPUT: 1e+300 does not fit into the buffer b.', Math.fround(0.1)]);
  });

  it('prefers handwritten functions, and refuses broken ones instead of using the blocks', () => {
    const write = (FUNCTION: string, LANGUAGE: string, SOURCE: string) => { extension.implement({FUNCTION, LANGUAGE, SOURCE}, util); return extension.lastError(); };
    const used = () => submitted.at(-1)!.request.kernel.program;
    const wat = '(func (param $x f64) (param $by f64) (result f64) (f64.mul (local.get $x) (local.get $by)))';
    const wgsl = 'fn kernel(x: f32, by: f32) -> f32 { return x * by; }';
    expect([write('scale', 'wat', wat), write('scale', 'wgsl', wgsl)]).toEqual(['', '']);
    for (const [engine, language] of [['auto', 'wat'], ['wasm', 'wat'], ['webgpu', 'wgsl'], ['js', undefined]] as const) {
      start('scale', '[1]', '{"by":2}', 'show', engine);
      expect((used() as {language?: string}).language, engine).toBe(language);
    }
    const count = submitted.length;
    expect(write('scale', 'wat', '(func')).toBe('COMPILE: Line 1: This ( has no ).');
    start('scale', '[1]', '{"by":2}');
    expect([submitted.length, extension.lastError()]).toEqual([count, 'COMPILE: Line 1: This ( has no ).']);
    expect(write('scale', 'wat', '')).toBe('');
    start('scale', '[1]', '{"by":2}');
    expect(used()).not.toHaveProperty('language');
    expect(write('texty', 'wat', wat)).toContain('is defined to return "string"');
    expect(write('scale', 'c', wat)).toBe('INVALID_INPUT: There is no language c.');
    // A function without blocks has only what was written by hand.
    define({...source({x: 'integer'}, 'odd'), returns: {type: 'boolean'}});
    expect(write('odd', 'wgsl', 'fn kernel(x: f32) -> bool { return x % 2f == 1f; }')).toBe('');
    start('odd', '[1]', '{}', 'show', 'webgpu');
    expect(extension.lastError()).toBe('');
    start('odd', '[1]');
    expect(extension.lastError()).toContain('NOT_CONVERTIBLE');
  });

  it('compares an engine with the blocks', async () => {
    const compare = async (TOLERANCE: number, change: (values: Float64Array) => void, failure?: ComputeError) => {
      const answer = extension.compare({FUNCTION: 'scale', ITEMS: '[1,2,300]', ARGS: '{"by":2}', ENGINE: 'wasm', TOLERANCE}, util);
      const [blocks, engine] = submitted.slice(-2);
      expect([blocks!.request.engine, engine!.request.engine]).toEqual(['js', 'wasm']);
      finish(submitted.length - 2);
      if (failure) finish(submitted.length - 1, failure);
      else {
        const values = Float64Array.of(2, 4, 600);
        change(values);
        engine!.callbacks.onSettled({state: 'done', values, stats: {totalMs: 1, workMs: 1, runMs: 1}});
      }
      return answer;
    };
    expect(await compare(0, () => {})).toBe('');
    expect(JSON.parse(await compare(0, (values) => { values[2] = 600.5; }))).toEqual({item: 2, blocks: 600, engine: 600.5});
    expect(await compare(0.001, (values) => { values[2] = 600.5; })).toBe('');
    expect(JSON.parse(await compare(0, () => {}, new ComputeError('TIMEOUT', 'late')))).toEqual({error: 'TIMEOUT: Engine: late'});
    expect(JSON.parse(await extension.compare({FUNCTION: 'random', ITEMS: '1', ARGS: '{}', ENGINE: 'wasm', TOLERANCE: 0}, util))).toHaveProperty('error');
  });

  it('refuses counts and engines that make no sense', () => {
    for (const [COUNT, ENGINE] of [[-1, 'auto'], [1.5, 'auto'], [1, 'gpu']] as const) {
      extension.startCount({FUNCTION: 'place', COUNT, ARGS: '{}', THEN: 'show', ENGINE}, util);
      expect(extension.lastError()).toContain('INVALID_INPUT');
    }
  });

  it('keeps the promise of a whole number', () => {
    start('half', '[2,3]');
    finish();
    expect(calls[0]!.args).toMatchObject({result: [], error: 'NUMERIC: Item 1 (from 0) gives 1.5, not a whole number.'});
  });
});

describe('a function that reads arrays', () => {
  const array = (numbers: Uint8Array<ArrayBuffer> | Float64Array<ArrayBuffer>, shape?: number[]) => JSON.stringify(installArrays(runtime).adopt(numbers, {shape}));
  beforeEach(() => {
    define(source({i: 'number'}, 'near'), give(op('add', item('photo', arg('i')), call('next', {i: arg('i')}))));
    define(source({i: 'number'}, 'next'), give(item('photo', op('mod', op('add', arg('i'), 1), sizeOf('photo', 'length')))));
    define(source({i: 'number'}, 'kept'), give(bufferItem('levels', arg('i'))));
  });
  const begin = (callee: string, ENGINE = 'auto') =>
    extension.startCount({FUNCTION: callee, COUNT: 3, ARGS: '{}', ENGINE, THEN: 'show'}, util);

  it('gets what the variable refers to when the task starts, copied once', () => {
    variables['photo-id'] = array(Uint8Array.of(1, 2, 3));
    begin('near');
    const [first, second] = submitted[0]!.request.arrays!;
    expect(second).toBe(first);
    installArrays(runtime).edit(JSON.parse(variables['photo-id'] as string)).array[0] = 9;
    finish();
    expect(calls[0]!.args).toMatchObject({result: [3, 5, 4], error: ''});
  });

  it('reads a buffer, also the one that the results go into', () => {
    extension.setBuffer({BUFFER: 'levels', NUMBERS: '[4,5,6]', TYPE: 'f64'});
    extension.startInto({FUNCTION: 'kept', ITEMS: '[2,1,0]', ARGS: '{}', ENGINE: 'auto', BUFFER: 'levels', THEN: 'show'}, util);
    finish();
    expect([0, 1, 2].map((INDEX) => extension.bufferItem({BUFFER: 'levels', INDEX}))).toEqual([6, 5, 4]);
  });

  it('says what is wrong before it starts', () => {
    begin('near');
    expect(extension.lastError()).toBe('INVALID_INPUT: The value is not an array.');
    begin('kept');
    expect(extension.lastError()).toBe('INVALID_INPUT: There is no buffer levels.');
    variables['photo-id'] = array(Float64Array.of(2 ** 24 + 1));
    begin('near', 'webgpu');
    expect(extension.lastError()).toContain('The array photo holds 16777217');
    expect(submitted).toHaveLength(0);
  });
});

describe('when a task ends without a call', () => {
  it('is after cancelling, stopping, and deleting the clone', () => {
    start('scale', '[1]', '{"by":1}');
    extension.cancelTask({TASK: '1'});
    expect(info('state')).toBe('cancelled');
    start('scale', '[1]', '{"by":1}');
    listeners.PROJECT_STOP_ALL!();
    expect(info('state')).toBe('cancelled');
    start('scale', '[1]', '{"by":1}');
    listeners.targetWasRemoved!({id: 'dog'});
    expect(info('state')).toBe('queued');
    listeners.targetWasRemoved!({id: 'cat'});
    expect(info('state')).toBe('cancelled');
    start('scale', '[1]', '{"by":1}');
    gone.add('cat');
    finish();
    expect(calls).toEqual([]);
    extension.cancelTask({TASK: 99});
  });

  it('tells when the function to call fails', async () => {
    start('scale', '[1]', '{"by":1}', 'missing');
    finish();
    await vi.waitFor(() => expect(extension.lastError()).toContain('Unknown function: missing'));
  });
});

describe('with Named Functions 0.30.0 or newer, which has callResult in place of call', () => {
  const answer = (result: CallResult) => {
    const callResult = vi.fn<NonNullable<FunctionCallsPort['callResult']>>(async () => result);
    runtime[FUNCTION_CALLS_PORT] = {...runtime[FUNCTION_CALLS_PORT] as FunctionCallsPort, call: undefined, callResult};
    start('scale', '[1,2]', '{"by":10}');
    finish();
    return callResult;
  };

  it('calls the function with the results', async () => {
    expect(answer({ok: true, value: ''}).mock.calls).toEqual([['show', {result: [10, 20], error: '', task: 1}, 'cat']]);
    await Promise.resolve();
    expect([info('state'), extension.lastError()]).toEqual(['done', '']);
  });

  it('tells why the function failed, but not that it was stopped', async () => {
    answer({ok: false, code: 'CALL_FAILED', message: 'A block failed.'});
    await vi.waitFor(() => expect(extension.lastError()).toBe('The function to call afterwards failed: A block failed.'));
    await answer({ok: false, code: 'CANCELLED', message: 'Stopped.'}).mock.results[0]!.value;
    await new Promise((resolve) => setTimeout(resolve));
    expect(extension.lastError()).toBe('');
  });

  it('tells when there is no known way to call it', async () => {
    runtime[FUNCTION_CALLS_PORT] = {...runtime[FUNCTION_CALLS_PORT] as FunctionCallsPort, call: undefined};
    start('scale', '[1]', '{"by":1}');
    finish();
    await vi.waitFor(() => expect(extension.lastError()).toContain('offers no way to call it'));
  });
});

describe('the blocks', () => {
  it('check a function without running it', () => {
    expect(extension.canConvert({FUNCTION: 'scale'}, util)).toBe(true);
    expect(extension.lastError()).toBe('');
    expect(extension.canConvert({FUNCTION: 'random'}, util)).toBe(false);
    expect(extension.lastError()).toContain('operator_random');
  });

  it('convert numbers and combine bits without a conversion of the function', () => {
    const into = (VALUE: unknown, TYPE: string) => extension.convertNumber({VALUE, TYPE});
    expect([into('-3.7', 'i32'), into(-1, 'u32'), into(0.1, 'f32'), into(0.1, 'f64'), into('pear', 'i32')])
      .toEqual([-3, 4294967295, Math.fround(0.1), 0.1, 0]);
    const bits = (A: number, OPERATION: string, B: number, TYPE = 'i32') => extension.bitwise({A, OPERATION, B, TYPE});
    expect([bits(6, 'AND', 3), bits(6, 'OR', 3), bits(6, 'XOR', 3), bits(1, '<<', 31), bits(1, '<<', 31, 'u32'), bits(-8, '>>', 1), bits(-8, '>>', 1, 'u32')])
      .toEqual([2, 7, 5, -2147483648, 2147483648, -4, 2147483644]);
  });

  it('ask for Named Functions when it is not there', () => {
    delete runtime[FUNCTION_CALLS_PORT];
    expect(extension.canConvert({FUNCTION: 'scale'}, util)).toBe(false);
    expect(extension.lastError()).toContain('TurboWarp-Named-Functions');
    expect(extension.promiseItems({FUNCTION: 'scale', ITEMS: '[]', ARGS: '{}', ENGINE: 'auto'}, util)).toBe('');
  });

  it('forget old tasks', () => {
    for (let count = 0; count < 105; count++) { start('scale', '[1]', '{"by":1}'); finish(); }
    expect([info('state', 1), info('state', 105)]).toEqual(['', 'done']);
  });

  it('have a method, a Japanese label and the same arguments in both languages', () => {
    const names = (text: string) => [...text.matchAll(/\[([A-Z]+)\]/gu)].map((match) => match[1]).sort();
    for (const block of definitions.blocks) {
      expect(extension[block.opcode as keyof ComputeExtension]).toBeTypeOf('function');
      expect(names(japaneseLabels[block.opcode]!)).toEqual(names(block.text));
      // The VM puts the text right behind a mark with a number, which a digit would continue.
      for (const label of [block.text, japaneseLabels[block.opcode]!]) expect(label).not.toMatch(/^\d/u);
      expect(Object.keys(block.arguments).sort()).toEqual(names(block.text));
    }
    const japanese = createExtension(host('ja')).getInfo() as {blocks: {text: string}[]; menus: {taskInfo: {items: {text: string}[]}}};
    expect(japanese.blocks[6]!.text).toBe('計算 [TASK] を取り消す');
    expect(japanese.menus.taskInfo.items[0]!.text).toBe('状態');
    expect(bundleModuleMetadata).toEqual({formatVersion: 1, id: 'kubohiroyacompute', unsandboxed: 'required'});
  });

  it('leaves an error to the try of Named Functions', async () => {
    const inTry = {...util, thread: {}};
    runtime[Symbol.for('@kubohiroya/turbowarp-named-functions/errors/v1')] = {catches: (thread: object) => thread === inTry.thread};
    expect(() => extension.setTimeLimit({SECONDS: -1}, inTry)).toThrow(expect.objectContaining({code: 'INVALID_INPUT'}));
    expect(() => extension.bufferArray({BUFFER: 'none'}, inTry)).toThrow('no buffer none');
    expect(extension.lastError()).toBe('');
    expect(extension.canConvert({FUNCTION: 'nothing'}, inTry)).toBe(false);
  });
});
