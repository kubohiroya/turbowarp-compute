import {proxy, releaseProxy, wrap, type Remote} from 'comlink';
import {join} from './collect.js';
import {ComputeError} from './errors.js';
import {FOLD} from './fold.js';
import type {GridSize} from './grid.js';
import type {AnyKernel} from './kernel.js';
import {GPU_RANGE, paced} from './pace.js';
import type {ReadArray} from './read-arrays.js';
import type {ComputeWorker, EngineChoice, EngineName, RangeResponse} from './worker.js';

export interface TaskRequest {
  kernel: AnyKernel;
  /** Values of the items, or how many items there are when an item is its own number. Do not change it afterwards. */
  input: {items: Float64Array<ArrayBuffer>} | {count: number};
  args: readonly number[];
  /** Values of the variables that the kernel reads. */
  outer?: readonly number[];
  /** The arrays that the kernel reads. Do not change them afterwards. */
  arrays?: readonly ReadArray[];
  /** For a kernel with `grid`, whose items are the cells of this table. One Worker works out all of its steps. */
  grid?: GridSize;
  /** For a kernel with `fold`: how many items stand behind each one here, how many there are in all, and the time that rounds before took. */
  fold?: {covers: number; total: number; spentMs?: number};
  engine: EngineChoice;
  /** Counted from when the first range starts. 0 is no limit. Default 30 seconds. */
  timeoutMs?: number;
}

export interface TaskStats {
  /** The engine that really ran, once it is known. */
  engine?: EngineName;
  /** From `submit` to the end. */
  totalMs: number;
  /** Time spent in the Workers, added up. */
  workMs: number;
  /** From when the first range started to the end. */
  runMs: number;
}

export type TaskOutcome =
  /** For a kernel that collects, the numbers of the items it found in rising order. */
  | {state: 'done'; values: Float64Array<ArrayBuffer> | Uint32Array<ArrayBuffer>; /** Of a grid: how many were done. */ steps?: number; stats: TaskStats}
  | {state: 'failed' | 'cancelled'; error: ComputeError; stats: TaskStats};

export interface TaskCallbacks {
  /** A Worker took the first range. This may be before `submit` returned. */
  onStarted?(): void;
  onProgress?(done: number, total: number): void;
  /** Called once for every task, never before `submit` or `cancel` returned. */
  onSettled(outcome: TaskOutcome): void;
}

export interface TaskHandle {
  readonly id: number;
  cancel(reason?: string): void;
}

export interface TaskManagerOptions {
  createWorker: () => Worker;
  /** Workers for the CPU engines. Default: the logical processors but one, from 1 to 4. WebGPU has one of its own. */
  workers?: number;
  /** An unused Worker ends after this time. Default 30 seconds. */
  idleMs?: number;
  /** Tasks that have not settled. Default 16. */
  maxTasks?: number;
  now?: () => number;
}

export const DEFAULT_TIMEOUT_MS = 30_000;
/** The Worker of the GPU keeps the time itself. It is ended only if it does not answer after this long. */
const GRACE_MS = 1_000;
/** A timer cannot wait longer. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1 - GRACE_MS;
/** Ranges for each Worker: enough to even out items of different cost. */
const RANGES_PER_WORKER = 4;
/** More in one submission is hardly faster, and a GPU takes at most 65,535 groups of 64 at once. */
const GPU_LARGEST = 1_048_576;
/** A Worker keeps every kernel it was sent. It is replaced after this many. */
const MAX_KERNELS = 64;

type Lane = 'cpu' | 'gpu';

interface Task {
  id: number;
  request: TaskRequest;
  lane: Lane;
  kernelId: string;
  callbacks: TaskCallbacks;
  total: number;
  values: Float64Array<ArrayBuffer>;
  /** What was found, by the start of the range. */
  found: Map<number, Uint32Array<ArrayBuffer>>;
  /** Ranges that no Worker took yet. */
  waiting: {start: number; count: number}[];
  /** How many items the next range takes at most. */
  size: number;
  done: number;
  submitted: number;
  workMs: number;
  /** Of a grid. */
  steps: number | undefined;
  engine: EngineName | undefined;
  /** When the first range started. */
  started: number | undefined;
  timer: ReturnType<typeof setTimeout> | undefined;
}

interface Slot {
  lane: Lane;
  worker: Worker;
  api: Remote<ComputeWorker>;
  kernels: Set<string>;
  task: Task | undefined;
  /** Tasks whose arrays it has. */
  arrays: Set<number>;
  /** It answered at least once, so Workers can run here. */
  proven: boolean;
  idle: ReturnType<typeof setTimeout> | undefined;
  /** Ends the wait for an answer. Comlink itself would wait for ever. */
  fail: ((error: Error) => void) | undefined;
}

/**
 * Shares the ranges of tasks out to a few Workers and puts the results back together. It runs on the main
 * thread, where it only keeps the books: a Worker that does not answer can always be ended from here.
 */
export class TaskManager {
  private readonly tasks = new Map<number, Task>();
  private readonly slots = new Set<Slot>();
  private readonly kernelIds = new Map<string, string>();
  private readonly size: Readonly<Record<Lane, number>>;
  private readonly now: () => number;
  private nextId = 1;

  public constructor(private readonly options: TaskManagerOptions) {
    const cores = globalThis.navigator?.hardwareConcurrency ?? 2;
    this.size = {cpu: Math.max(1, options.workers ?? Math.min(4, cores - 1)), gpu: 1};
    this.now = options.now ?? (() => performance.now());
  }

  public get pendingTasks(): number {
    return this.tasks.size;
  }

  public get liveWorkers(): number {
    return this.slots.size;
  }

  public submit(request: TaskRequest, callbacks: TaskCallbacks): TaskHandle {
    const max = this.options.maxTasks ?? 16;
    // A round that goes on with a task has had its place already.
    if (this.tasks.size >= max && request.fold?.spentMs === undefined) throw new ComputeError('QUEUE_FULL', `${max} tasks are waiting already.`);
    const count = 'items' in request.input ? request.input.items.length : request.input.count;
    const total = request.fold ? Math.ceil(count / FOLD) : count;
    const lane = request.engine === 'webgpu' ? 'gpu' : 'cpu';
    const task: Task = {
      id: this.nextId++, request, lane, kernelId: this.kernelId(request), callbacks, total,
      values: new Float64Array(request.kernel.collect ? 0 : total), found: new Map(), waiting: ranges(total, lane === 'gpu' || request.grid ? 1 : this.size.cpu * RANGES_PER_WORKER),
      size: lane === 'gpu' && !request.grid ? smallest(request) : Infinity,
      done: 0, submitted: this.now(), workMs: 0, steps: undefined, engine: undefined, started: undefined, timer: undefined
    };
    this.tasks.set(task.id, task);
    if (total === 0) this.settle(task);
    else this.pump();
    return {
      id: task.id,
      cancel: (reason = 'The task was cancelled.') => this.settle(task, new ComputeError('CANCELLED', reason))
    };
  }

  public cancelAll(reason: string): void {
    const tasks = [...this.tasks.values()];
    // First, so that ending one task does not start another that is about to end as well.
    for (const task of tasks) task.waiting = [];
    for (const task of tasks) this.settle(task, new ComputeError('CANCELLED', reason));
  }

  /** Cancels everything and ends every Worker. The manager can still be used and then starts new ones. */
  public release(reason = 'The task manager was released.'): void {
    this.cancelAll(reason);
    for (const slot of [...this.slots]) this.end(slot, new Error(reason));
  }

  private kernelId({kernel, engine}: TaskRequest): string {
    const key = JSON.stringify([engine, kernel]);
    const id = this.kernelIds.get(key) ?? `k${this.kernelIds.size + 1}`;
    this.kernelIds.set(key, id);
    return id;
  }

  private slotsOf(lane: Lane): Slot[] {
    return [...this.slots].filter((slot) => slot.lane === lane);
  }

  /** Gives waiting ranges to free Workers. */
  private pump(): void {
    for (;;) {
      // The task that holds the fewest Workers comes first, so a slow one does not hold up a quick one.
      let task: Task | undefined, fewest = Infinity;
      for (const candidate of this.tasks.values()) {
        const slots = this.slotsOf(candidate.lane);
        const held = slots.filter((slot) => slot.task === candidate).length;
        const free = slots.length < this.size[candidate.lane] || slots.some((slot) => !slot.task);
        if (candidate.waiting.length > 0 && free && held < fewest) [task, fewest] = [candidate, held];
      }
      if (!task) return;
      let slot = this.slotsOf(task.lane).find((candidate) => !candidate.task);
      if (!slot) {
        try {
          slot = this.start(task.lane);
        } catch (error) {
          this.settle(task, new ComputeError('UNAVAILABLE', `A Worker cannot be started here: ${messageOf(error)}`));
          continue;
        }
      }
      // Among tasks that hold as many, the next free Worker looks at another one first.
      this.tasks.delete(task.id);
      this.tasks.set(task.id, task);
      void this.run(slot, task, take(task));
    }
  }

  private start(lane: Lane): Slot {
    const worker = this.options.createWorker();
    const slot: Slot = {
      lane, worker, api: wrap<ComputeWorker>(worker), kernels: new Set(), arrays: new Set(), task: undefined, proven: false, idle: undefined, fail: undefined
    };
    const lost = (event: Event) => {
      const detail = (event as ErrorEvent).message;
      this.end(slot, slot.proven
        ? new ComputeError('WORKER_LOST', `The Worker stopped${detail ? `: ${detail}` : '.'}`)
        : new ComputeError('UNAVAILABLE', `A Worker cannot run here${detail ? `: ${detail}` : '.'}`));
    };
    worker.addEventListener('error', lost);
    worker.addEventListener('messageerror', lost);
    this.slots.add(slot);
    return slot;
  }

  private async run(slot: Slot, task: Task, {start, count}: {start: number; count: number}): Promise<void> {
    clearTimeout(slot.idle);
    slot.task = task;
    const {kernel, engine, input, args, outer = [], arrays, grid, fold} = task.request;
    const width = fold ? FOLD : 1;
    const limit = limitOf(task);
    if (task.started === undefined) {
      const spent = task.request.fold?.spentMs ?? 0;
      task.started = this.now() - spent;
      if (limit) task.timer = setTimeout(() => this.settle(task, timeout(limit)), Math.max(0, limit - spent) + (task.lane === 'gpu' ? GRACE_MS : 0));
      guard(() => task.callbacks.onStarted?.());
    }
    try {
      const failed = new Promise<never>((_, reject) => { slot.fail = reject; });
      const known = slot.kernels.has(task.kernelId);
      slot.kernels.add(task.kernelId);
      const sent = slot.arrays.has(task.id);
      if (arrays) slot.arrays.add(task.id);
      const response = await Promise.race([failed, slot.api.run({
        id: task.kernelId,
        ...(known ? {} : {prepare: {kernel, engine}}),
        ...(arrays ? {task: task.id, ...(sent ? {} : {arrays})} : {}),
        ...(limit && task.lane === 'gpu' ? {limitMs: Math.max(1, limit - (this.now() - task.started))} : {}),
        ...(grid ? {grid} : {}),
        range: {start, count, args: fold ? [...args, start * width] : args, outer, ...('items' in input ? {items: input.items.slice(start * width, (start + count) * width)} : {})}
      }, ...(grid ? [proxy((steps: number) => this.report(task, steps, grid.times))] : [])) as Promise<RangeResponse>]);
      slot.proven = true;
      this.free(slot);
      // A task that settled in the meantime ends its Workers, so an answer always belongs to a live one.
      this.accept(task, start, count, response);
    } catch (error) {
      this.free(slot);
      // What the Worker reports as an error is about the kernel. It may have been left half prepared.
      if (this.slots.has(slot)) this.end(slot);
      this.settle(task, error instanceof ComputeError ? error : new ComputeError('UNAVAILABLE', messageOf(error)));
    }
    this.pump();
  }

  private report(task: Task, done: number, total: number): void {
    if (this.tasks.has(task.id)) guard(() => task.callbacks.onProgress?.(done, total));
  }

  private accept(task: Task, start: number, count: number, response: RangeResponse): void {
    if (!this.tasks.has(task.id)) return;
    task.engine = response.engine;
    task.workMs += response.ms;
    if ('failed' in response) {
      this.settle(task, response.failed === 'TIMEOUT' ? timeout(limitOf(task)) : new ComputeError(response.failed, response.message));
      return;
    }
    if ('fault' in response) {
      if (task.request.fold) {
        this.settle(task, foldError(response, task.request.fold));
        return;
      }
      const item = `Item ${response.fault} (from 0)${response.step === undefined ? '' : ` in step ${response.step + 1}`}`;
      this.settle(task, response.outside ? new ComputeError('OUTSIDE',
        `${item} reads a place that ${task.request.grid ? 'is too far away or that an array does not have' : 'an array does not have'}.`, {item: response.fault}) : new ComputeError('NUMERIC',
        `${item} gives a value that is not a finite number, or compares one.`, {item: response.fault}));
      return;
    }
    if ('found' in response) task.found.set(start, response.found);
    else {
      task.values.set(response.values, start);
      task.steps = response.steps;
    }
    task.done += count;
    if (task.lane === 'gpu') task.size = nextSize(count, response.ms, smallest(task.request));
    guard(() => task.callbacks.onProgress?.(task.done, task.total));
    if (task.done === task.total) this.settle(task);
  }

  private settle(task: Task, error?: ComputeError): void {
    if (!this.tasks.delete(task.id)) return;
    clearTimeout(task.timer);
    task.waiting = [];
    for (const slot of [...this.slots]) if (slot.task === task) this.end(slot, error ?? new Error('Settled'));
    for (const slot of this.slots) {
      // A Worker that ends in the meantime has nothing left to forget.
      if (slot.arrays.delete(task.id)) slot.api.forget(task.id).catch(() => {});
    }
    const stats: TaskStats = {
      totalMs: this.now() - task.submitted, workMs: task.workMs,
      runMs: task.started === undefined ? 0 : this.now() - task.started - (task.request.fold?.spentMs ?? 0), ...(task.engine ? {engine: task.engine} : {})
    };
    const outcome: TaskOutcome = !error ? {state: 'done', values: task.request.kernel.collect ? join(task.found) : task.values, ...(task.steps === undefined ? {} : {steps: task.steps}), stats}
      : {state: error.code === 'CANCELLED' ? 'cancelled' : 'failed', error, stats};
    queueMicrotask(() => guard(() => task.callbacks.onSettled(outcome)));
    this.pump();
  }

  private free(slot: Slot): void {
    slot.task = undefined;
    slot.fail = undefined;
    if (!this.slots.has(slot)) return;
    if (slot.kernels.size >= MAX_KERNELS) this.end(slot);
    else slot.idle = setTimeout(() => this.end(slot), this.options.idleMs ?? 30_000);
  }

  private end(slot: Slot, error?: Error): void {
    if (!this.slots.delete(slot)) return;
    clearTimeout(slot.idle);
    slot.worker.terminate();
    slot.api[releaseProxy]();
    slot.fail?.(error ?? new Error('Ended'));
  }
}

const limitOf = ({request: {timeoutMs = DEFAULT_TIMEOUT_MS}}: Task): number => Math.min(timeoutMs, MAX_TIMEOUT_MS);
const timeout = (ms: number) => new ComputeError('TIMEOUT', `The task did not finish within ${ms / 1000} seconds.`);

/** Takes the next range, and leaves what is too much for now. */
function take({waiting, size}: Task): {start: number; count: number} {
  const {start, count} = waiting.shift()!;
  if (count > size) waiting.unshift({start: start + size, count: count - size});
  return {start, count: Math.min(count, size)};
}

/** A call of a fold works out many items. */
const smallest = ({fold}: TaskRequest): number => (fold ? GPU_RANGE / FOLD : GPU_RANGE);

/** Which one of the items it was is not known: a call gives up at the first. */
function foldError({fault, outside}: {fault: number; outside?: true}, {covers, total}: {covers: number; total: number}): ComputeError {
  const first = fault * FOLD * covers, last = Math.min(first + FOLD * covers, total) - 1;
  const where = first === last ? `Item ${first} (from 0)` : `One of the items ${first} to ${last} (from 0)`;
  return outside ? new ComputeError('OUTSIDE', `${where} reads a place that an array does not have.`)
    : new ComputeError('NUMERIC', `${where} gives a value that is not a finite number, or compares one, or combining them does.`);
}

/** From what the last range took. Much shorter ones would only add trips to the GPU. */
function nextSize(count: number, ms: number, least: number): number {
  return Math.min(GPU_LARGEST, Math.max(least, paced(count, ms)));
}

function ranges(total: number, parts: number): {start: number; count: number}[] {
  const count = Math.min(total, parts);
  const edge = (index: number) => Math.floor((index * total) / count);
  return Array.from({length: count}, (_, index) => ({start: edge(index), count: edge(index + 1) - edge(index)}));
}

/** What a callback throws must not stop the other tasks. */
function guard(callback: () => void): void {
  try {
    callback();
  } catch (error) {
    console.error(error);
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
