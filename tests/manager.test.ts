import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {expose} from 'comlink';
import type {Progress} from '../src/grid.js';
import type {Kernel} from '../src/kernel.js';
import {TaskManager, type TaskManagerOptions, type TaskOutcome, type TaskRequest} from '../src/manager.js';
import {gridPrograms, gridTask, plainSteps} from './grid-programs.js';
import {submitReduction, type Reduction} from '../src/reduce.js';
import {plainReduction, reduction, reductions, type ReductionName} from './reduce-programs.js';
import {createComputeWorker, type RangeRequest, type RangeResponse} from '../src/worker.js';

/** A Worker whose other end lives here and answers when the test says so. */
class FakeWorker extends EventTarget {
  public static all: FakeWorker[] = [];
  public terminated = false;
  public forgotten: number[] = [];
  public asked: {request: RangeRequest; progress?: Progress | undefined; answer: (made?: RangeResponse) => void; refuse: (error: Error) => void}[] = [];
  private readonly channel = new MessageChannel();

  public constructor(private readonly automatic: boolean) {
    super();
    FakeWorker.all.push(this);
    const real = createComputeWorker();
    expose({
      forget: (task: number) => { this.forgotten.push(task); real.forget(task); },
      run: (request: RangeRequest, progress?: Progress) => new Promise<RangeResponse>((resolve, reject) => {
        const answer = (made?: RangeResponse) => resolve(made ?? real.run(request, progress));
        if (this.automatic) answer();
        else this.asked.push({request, progress, answer, refuse: reject});
      })
    }, this.channel.port1);
    this.channel.port2.addEventListener('message', (event) => this.dispatchEvent(new MessageEvent('message', {data: event.data})));
    this.channel.port2.start();
  }

  public postMessage(message: unknown, transfer: Transferable[]): void {
    this.channel.port2.postMessage(message, transfer);
  }

  public terminate(): void {
    this.terminated = true;
    this.channel.port1.close();
    this.channel.port2.close();
  }
}

const kernel = (factor: number): Kernel => ({
  program: {
    version: 2, functions: [], outer: 0, params: [{name: 'x', type: 'num'}], locals: [], result: 'num',
    body: [{op: 'return', value: {op: 'divide', left: {op: 'const', value: factor}, right: {op: 'param', index: 0, type: 'num'}}}]
  },
  bindings: ['item']
});
const items = (...values: number[]): TaskRequest => ({kernel: kernel(12), input: {items: Float64Array.from(values)}, args: [], engine: 'auto'});

let managers: TaskManager[];
function manager(options: Partial<TaskManagerOptions> & {automatic?: boolean} = {}): TaskManager {
  const {automatic = true, ...rest} = options;
  const made = new TaskManager({createWorker: () => new FakeWorker(automatic) as unknown as Worker, workers: 2, ...rest});
  managers.push(made);
  return made;
}
function submit(to: TaskManager, request: TaskRequest) {
  const outcomes: TaskOutcome[] = [];
  let finish!: (outcome: TaskOutcome) => void;
  const settled = new Promise<TaskOutcome>((resolve) => { finish = resolve; });
  const handle = to.submit(request, {onSettled: (outcome) => { outcomes.push(outcome); finish(outcome); }});
  return {handle, outcomes, settled};
}
const asked = (worker: number, count = 1) => vi.waitFor(() => expect(FakeWorker.all[worker]?.asked.length).toBeGreaterThanOrEqual(count));

beforeEach(() => { FakeWorker.all = []; managers = []; });
afterEach(() => { for (const each of managers) each.release(); vi.useRealTimers(); });

describe('the task manager', () => {
  it('puts results in the order of the items, however the ranges finish', async () => {
    const to = manager({automatic: false});
    const {settled} = submit(to, items(1, 2, 3, 4));
    await asked(0); await asked(1);
    // The second Worker does everything else before the first one answers.
    for (let index = 0; index < 3; index++) {
      await asked(1, index + 1);
      FakeWorker.all[1]!.asked[index]!.answer();
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
    FakeWorker.all[0]!.asked[0]!.answer();
    expect(await settled).toMatchObject({state: 'done', values: Float64Array.of(12, 6, 4, 3), stats: {engine: 'wasm'}});
    expect(to.pendingTasks).toBe(0);
  });

  it('sends a kernel to a Worker once', async () => {
    const to = manager({automatic: false, workers: 1});
    const first = submit(to, items(1, 2));
    await asked(0); FakeWorker.all[0]!.asked[0]!.answer();
    await asked(0, 2); FakeWorker.all[0]!.asked[1]!.answer();
    await first.settled;
    const second = submit(to, items(3));
    await asked(0, 3); FakeWorker.all[0]!.asked[2]!.answer();
    expect(await second.settled).toMatchObject({values: Float64Array.of(4)});
    expect(FakeWorker.all[0]!.asked.map(({request}) => 'prepare' in request)).toEqual([true, false, false]);
  });

  it('sends the arrays of a task to each Worker once, and lets go of them afterwards', async () => {
    const reading: Kernel = {
      program: {...kernel(1).program, body: [{op: 'return', value: {op: 'read', array: 0, at: [{op: 'param', index: 0, type: 'num'}]}}]},
      bindings: ['item'], arrays: ['u8']
    };
    const arrays = [{kind: 'u8' as const, numbers: Uint8Array.of(5, 6, 7), rows: 3, columns: 1}];
    const {settled} = submit(manager({workers: 1, automatic: false}), {kernel: reading, input: {items: Float64Array.of(2, 0, 1)}, args: [], engine: 'auto', arrays});
    await asked(0); FakeWorker.all[0]!.asked[0]!.answer();
    await asked(0, 2); FakeWorker.all[0]!.asked[1]!.answer();
    await asked(0, 3); FakeWorker.all[0]!.asked[2]!.answer();
    expect(await settled).toMatchObject({state: 'done', values: Float64Array.of(7, 5, 6)});
    expect(FakeWorker.all[0]!.asked.map(({request}) => 'arrays' in request)).toEqual([true, false, false]);
    await vi.waitFor(() => expect(FakeWorker.all[0]!.forgotten).toEqual([1]));
  });

  it('collects numbers from ranges that finish in any order', async () => {
    const wanted: Kernel = {
      program: {...kernel(1).program, result: 'bool', body: [{op: 'return', value: {op: 'gt', left: {op: 'param', index: 0, type: 'num'}, right: {op: 'const', value: 5}}}]},
      bindings: ['item'], collect: true
    };
    const progress: number[] = [];
    const to = manager({automatic: false});
    const settled = new Promise<TaskOutcome>((onSettled) => {
      to.submit({kernel: wanted, input: {items: Float64Array.of(9, 1, 6, 7)}, args: [], engine: 'auto'}, {onSettled, onProgress: (done) => progress.push(done)});
    });
    await asked(0); await asked(1);
    for (let index = 0; index < 3; index++) { await asked(1, index + 1); FakeWorker.all[1]!.asked[index]!.answer(); }
    await vi.waitFor(() => expect(progress).toEqual([1, 2, 3]));
    FakeWorker.all[0]!.asked[0]!.answer();
    expect(await settled).toMatchObject({state: 'done', values: Uint32Array.of(0, 2, 3)});
    expect(await submit(manager(), {kernel: wanted, input: {count: 0}, args: [], engine: 'auto'}).settled).toMatchObject({values: new Uint32Array(0)});
  });

  it('gives a GPU more items at a time while it is quick, and fewer again when it is not', async () => {
    const counts = () => FakeWorker.all[0]!.asked.map(({request: {range}}) => [range.start, range.count]);
    const {settled} = submit(manager({automatic: false}), {kernel: kernel(1), input: {count: 1_000_000}, args: [], engine: 'webgpu'});
    for (const [index, ms] of [1, 25, 100, 5000, 1, 1, 1, 1].entries()) {
      await asked(0, index + 1);
      const {request, answer} = FakeWorker.all[0]!.asked[index]!;
      answer({values: new Float64Array(request.range.count), engine: 'webgpu', ms});
    }
    await settled;
    expect(counts()).toEqual([[0, 16384], [16384, 65536], [81920, 131072], [212992, 65536], [278528, 16384], [294912, 65536], [360448, 262144], [622592, 377408]]);
  });

  it('never gives a GPU more at once than it can take', async () => {
    const {settled} = submit(manager({automatic: false}), {kernel: kernel(1), input: {count: 3_000_000}, args: [], engine: 'webgpu'});
    for (let index = 0; index < 6; index++) {
      await asked(0, index + 1);
      const {request, answer} = FakeWorker.all[0]!.asked[index]!;
      answer({values: new Float64Array(request.range.count), engine: 'webgpu', ms: 1});
    }
    expect((await settled).state).toBe('done');
    expect(FakeWorker.all[0]!.asked.map(({request}) => request.range.count)).toEqual([16384, 65536, 262144, 1048576, 1048576, 558784]);
  });

  it('gives all steps of a grid to one Worker, and passes on how far it is', async () => {
    const made = gridPrograms.life;
    const task = gridTask(made, 20, 30, 5);
    const request: TaskRequest = {kernel: made.kernel(), input: {items: task.items}, args: [], grid: {rows: 20, columns: 30, times: 5}, engine: 'auto'};
    const progress: number[][] = [];
    const outcome = new Promise<TaskOutcome>((resolve) => {
      manager({automatic: false}).submit(request, {onProgress: (...told) => progress.push(told), onSettled: resolve});
    });
    await asked(0);
    const [{progress: tell, answer}] = FakeWorker.all[0]!.asked as [FakeWorker['asked'][number]];
    tell!(2);
    await vi.waitFor(() => expect(progress).toEqual([[2, 5]]));
    answer();
    expect(await outcome).toMatchObject({state: 'done', values: plainSteps(made, made.kernel().grid!, task), stats: {engine: 'wasm'}});
    expect(FakeWorker.all).toHaveLength(1);
    const faulty = {...kernel(1), grid: {around: 0, edge: 'zero' as const}};
    const {settled} = submit(manager(), {...request, kernel: faulty, input: {items: Float64Array.of(1, 0)}, grid: {rows: 1, columns: 2, times: 2}});
    expect((await settled as {error: Error}).error.message).toBe('Item 1 (from 0) in step 1 gives a value that is not a finite number, or compares one.');
  });

  it('tells a place that is not there from a wrong number', async () => {
    const {settled} = submit(manager(), {
      kernel: {program: {...kernel(1).program, body: [{op: 'return', value: {op: 'read', array: 0, at: [{op: 'param', index: 0, type: 'num'}]}}]}, bindings: ['item'], arrays: ['u8']},
      input: {items: Float64Array.of(0, 1)}, args: [], engine: 'auto', arrays: [{kind: 'u8', numbers: Uint8Array.of(5), rows: 1, columns: 1}]
    });
    expect(await settled).toMatchObject({state: 'failed', error: {code: 'OUTSIDE', place: {item: 1}}});
  });

  it('never calls back before submit returned, and handles no items', async () => {
    const {settled, outcomes} = submit(manager(), items());
    expect(outcomes).toEqual([]);
    expect(await settled).toMatchObject({state: 'done', values: new Float64Array()});
    expect(FakeWorker.all).toHaveLength(0);
  });

  it('names the item that has no usable result', async () => {
    const {settled} = submit(manager(), items(1, 2, 0, 4));
    expect(await settled).toMatchObject({state: 'failed', error: {code: 'NUMERIC', place: {item: 2}}});
  });

  it('tells when a task starts, once', async () => {
    const to = manager({automatic: false, workers: 1});
    const started: string[] = [];
    const enter = (name: string) => to.submit(items(1, 2), {onStarted: () => started.push(name), onSettled: () => {}});
    enter('one'); enter('two');
    expect(started).toEqual(['one']);
    await asked(0); FakeWorker.all[0]!.asked[0]!.answer();
    await asked(0, 2); FakeWorker.all[0]!.asked[1]!.answer();
    await asked(0, 3);
    expect(started).toEqual(['one', 'two']);
  });

  it('cancels one task and leaves the other', async () => {
    const to = manager({automatic: false});
    const one = submit(to, items(1));
    const two = submit(to, items(2));
    await asked(0); await asked(1);
    one.handle.cancel();
    one.handle.cancel();
    expect(await one.settled).toMatchObject({state: 'cancelled', error: {code: 'CANCELLED'}});
    expect(FakeWorker.all.map(({terminated}) => terminated)).toEqual([true, false]);
    FakeWorker.all[1]!.asked[0]!.answer();
    expect(await two.settled).toMatchObject({state: 'done', values: Float64Array.of(6)});
    expect(one.outcomes).toHaveLength(1);
  });

  it('leaves no Worker behind after cancelling all and releasing', async () => {
    const to = manager({automatic: false});
    const tasks = [submit(to, items(1, 2, 3)), submit(to, items(4))];
    await asked(0); await asked(1);
    to.release();
    for (const {settled} of tasks) expect(await settled).toMatchObject({state: 'cancelled'});
    expect([to.liveWorkers, to.pendingTasks]).toEqual([0, 0]);
    expect(FakeWorker.all).toHaveLength(2);
    expect(FakeWorker.all.every(({terminated}) => terminated)).toBe(true);
  });

  it('ends a Worker that takes too long, and goes on with the next task', async () => {
    const to = manager({automatic: false, workers: 1});
    const slow = submit(to, {...items(1), timeoutMs: 30});
    const next = submit(to, items(3));
    expect(await slow.settled).toMatchObject({state: 'failed', error: {code: 'TIMEOUT'}});
    expect(FakeWorker.all[0]!.terminated).toBe(true);
    await asked(1); FakeWorker.all[1]!.asked[0]!.answer();
    expect(await next.settled).toMatchObject({state: 'done', values: Float64Array.of(4)});
  });

  it('leaves the time to the Worker of the GPU, and ends it only if it does not answer', async () => {
    let time = 0;
    const to = manager({automatic: false, now: () => time});
    const patient = submit(to, {...items(1), engine: 'webgpu', timeoutMs: 5000});
    time = 2000;
    await asked(0);
    expect(FakeWorker.all[0]!.asked[0]!.request.limitMs).toBe(5000);
    FakeWorker.all[0]!.asked[0]!.answer({failed: 'TIMEOUT', message: 'late', engine: 'webgpu', ms: 1});
    expect(await patient.settled).toMatchObject({error: {code: 'TIMEOUT', message: 'The task did not finish within 5 seconds.'}});
    expect(FakeWorker.all[0]!.terminated).toBe(false);

    // The time counts for the whole task, not for each range.
    const {settled} = submit(to, {kernel: kernel(1), input: {count: 20000}, args: [], engine: 'webgpu', timeoutMs: 5000});
    await asked(0, 2);
    time = 5000;
    FakeWorker.all[0]!.asked[1]!.answer({values: new Float64Array(16384), engine: 'webgpu', ms: 1});
    await asked(0, 3);
    expect(FakeWorker.all[0]!.asked[2]!.request.limitMs).toBe(2000);
    const silent = submit(to, {...items(1), engine: 'webgpu', timeoutMs: 50});
    FakeWorker.all[0]!.asked[2]!.answer({values: new Float64Array(3616), engine: 'webgpu', ms: 1});
    expect(await settled).toMatchObject({state: 'done'});
    await asked(0, 4);
    expect(await silent.settled).toMatchObject({error: {code: 'TIMEOUT'}});
    expect(FakeWorker.all[0]!.terminated).toBe(true);
  });

  it('sets no time for 0, and none that a timer cannot keep', async () => {
    const to = manager({automatic: false, workers: 1});
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const free = submit(to, {...items(1), timeoutMs: 0}), long = submit(to, {...items(1), timeoutMs: Infinity});
    await asked(0); FakeWorker.all[0]!.asked[0]!.answer();
    await asked(0, 2); FakeWorker.all[0]!.asked[1]!.answer();
    expect([(await free.settled).state, (await long.settled).state]).toEqual(['done', 'done']);
    const waits = timers.mock.calls.map(([, ms]) => ms ?? 0);
    timers.mockRestore();
    expect(waits.filter((ms) => ms > 1e6)).toEqual([2 ** 31 - 1001]);
  });

  it('tells a Worker that cannot start from one that stopped', async () => {
    const to = manager({automatic: false, workers: 1});
    const first = submit(to, items(1));
    await asked(0);
    FakeWorker.all[0]!.dispatchEvent(new Event('error'));
    expect(await first.settled).toMatchObject({error: {code: 'UNAVAILABLE'}});
    const second = submit(to, items(1, 2));
    await asked(1); FakeWorker.all[1]!.asked[0]!.answer();
    await asked(1, 2);
    FakeWorker.all[1]!.dispatchEvent(new Event('error'));
    expect(await second.settled).toMatchObject({error: {code: 'WORKER_LOST'}});
    const blocked = manager({createWorker: () => { throw new Error('blocked'); }});
    expect(await submit(blocked, items(1)).settled).toMatchObject({error: {code: 'UNAVAILABLE'}});
  });

  it('reports an engine that cannot be used', async () => {
    const to = manager({automatic: false, workers: 1});
    const {settled} = submit(to, items(1));
    await asked(0); FakeWorker.all[0]!.asked[0]!.refuse(new Error('WebAssembly cannot be used here'));
    expect(await settled).toMatchObject({state: 'failed', error: {code: 'UNAVAILABLE', message: 'WebAssembly cannot be used here'}});
  });

  it('shares the Workers evenly between a slow task and a quick one', async () => {
    const to = manager({automatic: false});
    submit(to, items(...Array<number>(8).fill(1)));
    const quick = submit(to, {...items(...Array<number>(8).fill(2)), kernel: kernel(6)});
    await asked(0); await asked(1);
    // The slow task took both. One Worker comes free, and from then on works for the quick task alone.
    for (let index = 0; index <= 8; index++) { await asked(1, index + 1); FakeWorker.all[1]!.asked[index]!.answer(); }
    expect(await quick.settled).toMatchObject({state: 'done', values: new Float64Array(8).fill(3)});
    expect(FakeWorker.all[0]!.asked).toHaveLength(1);
  });

  it('gives the GPU one Worker of its own and short ranges', async () => {
    const to = manager({automatic: false, workers: 1});
    const gpu = submit(to, {...items(1), input: {count: 40_000}, engine: 'webgpu'});
    const also = submit(to, {...items(1), engine: 'webgpu'});
    const cpu = submit(to, items(3));
    await asked(0); await asked(1);
    expect(to.liveWorkers).toBe(2);
    FakeWorker.all[1]!.asked[0]!.answer();
    expect(await cpu.settled).toMatchObject({state: 'done'});
    const {start, count} = FakeWorker.all[0]!.asked[0]!.request.range;
    expect([start, count <= 16_384]).toEqual([0, true]);
    // The device goes, and the task that waited still runs.
    FakeWorker.all[0]!.asked[0]!.answer({failed: 'DEVICE_LOST', message: 'gone', engine: 'webgpu', ms: 1});
    expect(await gpu.settled).toMatchObject({state: 'failed', error: {code: 'DEVICE_LOST', message: 'gone'}, stats: {engine: 'webgpu'}});
    await asked(0, 2); FakeWorker.all[0]!.asked[1]!.answer({values: Float64Array.of(12), engine: 'webgpu', ms: 1});
    expect(await also.settled).toMatchObject({state: 'done', values: Float64Array.of(12)});
  });

  it('refuses more tasks than it can hold', () => {
    const to = manager({automatic: false, maxTasks: 1});
    submit(to, items(1));
    expect(() => submit(to, items(1))).toThrow('1 tasks are waiting already');
  });

  it('ends an unused Worker', async () => {
    const to = manager({idleMs: 10});
    await submit(to, items(1)).settled;
    await vi.waitFor(() => expect(to.liveWorkers).toBe(0));
    expect(FakeWorker.all[0]!.terminated).toBe(true);
  });

  it('keeps going when a callback throws', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const to = manager();
    to.submit(items(1), {onSettled: () => { throw new Error('mine'); }});
    expect(await submit(to, items(2)).settled).toMatchObject({state: 'done'});
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});

describe('the engine choice', () => {
  const request = (engine: 'auto' | 'wasm' | 'webgpu'): RangeRequest => ({id: 'k', prepare: {kernel: kernel(12), engine}, range: {start: 0, count: 1, items: Float64Array.of(4), args: [], outer: []}});
  it('uses JavaScript in place of WebAssembly only for auto', async () => {
    vi.stubGlobal('WebAssembly', undefined);
    try {
      expect(await createComputeWorker().run(request('auto'))).toMatchObject({engine: 'js', values: Float64Array.of(3)});
      await expect(createComputeWorker().run(request('wasm'))).rejects.toThrow('WebAssembly cannot be used here');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses nothing in place of WebGPU', async () => {
    expect(await createComputeWorker().run(request('webgpu'))).toMatchObject({engine: 'webgpu', failed: 'UNAVAILABLE'});
  });
});

describe('a reduction', () => {
  const reduce = (to: TaskManager, given: Reduction) => {
    let finish!: (outcome: TaskOutcome) => void;
    const settled = new Promise<TaskOutcome>((resolve) => { finish = resolve; });
    const handle = submitReduction(to, given, {onSettled: finish});
    return {handle, settled};
  };

  it.each(Object.keys(reductions) as ReductionName[])('%s is the same as in plain JavaScript, whatever the number of Workers', async (name) => {
    for (const [engine, workers] of [['js', 1], ['wasm', 1], ['wasm', 3]] as const) {
      const to = manager({workers});
      for (const count of [0, 1, 2, 255, 256, 257, 70_000]) {
        const given = reduction(name, count, engine);
        expect(await reduce(to, given).settled, `${engine} ${count}`).toMatchObject({state: 'done', values: Float64Array.of(plainReduction(given)), ...(count ? {stats: {engine}} : {})});
      }
    }
  });

  it('looks like one task, also when another one takes its place between two rounds', async () => {
    const to = manager({workers: 1, maxTasks: 1});
    const told: [number, number][] = [];
    let other: ReturnType<typeof submit> | undefined;
    let started = 0;
    const outcome = await new Promise<TaskOutcome>((resolve) => {
      submitReduction(to, reduction('pi', 1000, 'wasm'), {
        onStarted: () => { started++; },
        onProgress(done, total) {
          told.push([done, total]);
          // Runs after the round has ended and before the next one starts.
          if (done === total) queueMicrotask(() => { other = submit(to, items(1)); });
        },
        onSettled: resolve
      });
    });
    expect([outcome.state, (await other!.settled).state]).toEqual(['done', 'done']);
    expect([started, told]).toEqual([1, [[1, 4], [2, 4], [3, 4], [4, 4]]]);
  });

  it('can be cancelled in any round, and has one time limit for all', async () => {
    const to = manager({automatic: false, workers: 1});
    const first = reduce(to, reduction('pi', 300, 'wasm'));
    for (let index = 0; index < 2; index++) { await asked(0, index + 1); FakeWorker.all[0]!.asked[index]!.answer(); }
    await asked(0, 3);
    first.handle.cancel();
    expect((await first.settled).state).toBe('cancelled');
    const second = reduce(to, reduction('pi', 300, 'wasm', 500));
    await asked(1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    for (let index = 0; index < 2; index++) { await asked(1, index + 1); FakeWorker.all[1]!.asked[index]!.answer(); }
    await asked(1, 3);
    const outcome = await second.settled;
    expect(outcome).toMatchObject({state: 'failed', error: {code: 'TIMEOUT', message: 'The task did not finish within 0.5 seconds.'}});
    expect(outcome.stats.runMs).toBeLessThan(600);
  });

  it('tells among which items something went wrong', async () => {
    const given = reduction('small', 1000, 'wasm');
    const {items: values} = given.input as {items: Float64Array};
    const broken = (name: 'make' | 'combine') => ({...given, [name]: {...given[name], whole: true}});
    values.fill(2);
    values[600] = 1;
    expect(await reduce(manager(), broken('make')).settled).toMatchObject({state: 'failed', error: {code: 'NUMERIC', message: expect.stringContaining('One of the items 512 to 767 (from 0)') as unknown}});
  });
});
