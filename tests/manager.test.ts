import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {expose} from 'comlink';
import type {Kernel} from '../src/kernel.js';
import {TaskManager, type TaskManagerOptions, type TaskOutcome, type TaskRequest} from '../src/manager.js';
import {createComputeWorker, type RangeRequest, type RangeResponse} from '../src/worker.js';

/** A Worker whose other end lives here and answers when the test says so. */
class FakeWorker extends EventTarget {
  public static all: FakeWorker[] = [];
  public terminated = false;
  public asked: {request: RangeRequest; answer: (made?: RangeResponse) => void; refuse: (error: Error) => void}[] = [];
  private readonly channel = new MessageChannel();

  public constructor(private readonly automatic: boolean) {
    super();
    FakeWorker.all.push(this);
    const real = createComputeWorker();
    expose({
      run: (request: RangeRequest) => new Promise<RangeResponse>((resolve, reject) => {
        const answer = (made?: RangeResponse) => resolve(made ?? real.run(request));
        if (this.automatic) answer();
        else this.asked.push({request, answer, refuse: reject});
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
    FakeWorker.all[0]!.asked[1]!.answer({values: new Float64Array(10000), engine: 'webgpu', ms: 1});
    await asked(0, 3);
    expect(FakeWorker.all[0]!.asked[2]!.request.limitMs).toBe(2000);
    const silent = submit(to, {...items(1), engine: 'webgpu', timeoutMs: 50});
    FakeWorker.all[0]!.asked[2]!.answer({values: new Float64Array(10000), engine: 'webgpu', ms: 1});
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
