import { proxy, releaseProxy, wrap } from 'comlink';
import { join } from './collect.js';
import { ComputeError } from './errors.js';
import { FOLD } from './fold.js';
import { GPU_RANGE, paced } from './pace.js';
export const DEFAULT_TIMEOUT_MS = 30000;
/** The Worker of the GPU keeps the time itself. It is ended only if it does not answer after this long. */
const GRACE_MS = 1000;
/** A timer cannot wait longer. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1 - GRACE_MS;
/** Ranges for each Worker: enough to even out items of different cost. */
const RANGES_PER_WORKER = 4;
/** More in one submission is hardly faster, and a GPU takes at most 65,535 groups of 64 at once. */
const GPU_LARGEST = 1048576;
/** A Worker keeps every kernel it was sent. It is replaced after this many. */
const MAX_KERNELS = 64;
/**
 * Shares the ranges of tasks out to a few Workers and puts the results back together. It runs on the main
 * thread, where it only keeps the books: a Worker that does not answer can always be ended from here.
 */
export class TaskManager {
    constructor(options) {
        this.options = options;
        this.tasks = new Map();
        this.slots = new Set();
        this.kernelIds = new Map();
        this.nextId = 1;
        const cores = globalThis.navigator?.hardwareConcurrency ?? 2;
        this.size = { cpu: Math.max(1, options.workers ?? Math.min(4, cores - 1)), gpu: 1 };
        this.now = options.now ?? (() => performance.now());
    }
    get pendingTasks() {
        return this.tasks.size;
    }
    get liveWorkers() {
        return this.slots.size;
    }
    submit(request, callbacks) {
        const max = this.options.maxTasks ?? 16;
        // A round that goes on with a task has had its place already.
        if (this.tasks.size >= max && request.fold?.spentMs === undefined)
            throw new ComputeError('QUEUE_FULL', `${max} tasks are waiting already.`);
        const count = 'items' in request.input ? request.input.items.length : request.input.count;
        const total = request.fold ? Math.ceil(count / FOLD) : count;
        const lane = request.engine === 'webgpu' ? 'gpu' : 'cpu';
        const task = {
            id: this.nextId++, request, lane, kernelId: this.kernelId(request), callbacks, total,
            values: new Float64Array(request.kernel.collect ? 0 : total), found: new Map(), waiting: ranges(total, lane === 'gpu' || request.grid ? 1 : this.size.cpu * RANGES_PER_WORKER),
            size: lane === 'gpu' && !request.grid ? smallest(request) : Infinity,
            done: 0, submitted: this.now(), workMs: 0, steps: undefined, engine: undefined, started: undefined, timer: undefined
        };
        this.tasks.set(task.id, task);
        if (total === 0)
            this.settle(task);
        else
            this.pump();
        return {
            id: task.id,
            cancel: (reason = 'The task was cancelled.') => this.settle(task, new ComputeError('CANCELLED', reason))
        };
    }
    cancelAll(reason) {
        const tasks = [...this.tasks.values()];
        // First, so that ending one task does not start another that is about to end as well.
        for (const task of tasks)
            task.waiting = [];
        for (const task of tasks)
            this.settle(task, new ComputeError('CANCELLED', reason));
    }
    /** Cancels everything and ends every Worker. The manager can still be used and then starts new ones. */
    release(reason = 'The task manager was released.') {
        this.cancelAll(reason);
        for (const slot of [...this.slots])
            this.end(slot, new Error(reason));
    }
    kernelId({ kernel, engine }) {
        const key = JSON.stringify([engine, kernel]);
        const id = this.kernelIds.get(key) ?? `k${this.kernelIds.size + 1}`;
        this.kernelIds.set(key, id);
        return id;
    }
    slotsOf(lane) {
        return [...this.slots].filter((slot) => slot.lane === lane);
    }
    /** Gives waiting ranges to free Workers. */
    pump() {
        for (;;) {
            // The task that holds the fewest Workers comes first, so a slow one does not hold up a quick one.
            let task, fewest = Infinity;
            for (const candidate of this.tasks.values()) {
                const slots = this.slotsOf(candidate.lane);
                const held = slots.filter((slot) => slot.task === candidate).length;
                const free = slots.length < this.size[candidate.lane] || slots.some((slot) => !slot.task);
                if (candidate.waiting.length > 0 && free && held < fewest)
                    [task, fewest] = [candidate, held];
            }
            if (!task)
                return;
            let slot = this.slotsOf(task.lane).find((candidate) => !candidate.task);
            if (!slot) {
                try {
                    slot = this.start(task.lane);
                }
                catch (error) {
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
    start(lane) {
        const worker = this.options.createWorker();
        const slot = {
            lane, worker, api: wrap(worker), kernels: new Set(), arrays: new Set(), task: undefined, proven: false, idle: undefined, fail: undefined
        };
        const lost = (event) => {
            const detail = event.message;
            this.end(slot, slot.proven
                ? new ComputeError('WORKER_LOST', `The Worker stopped${detail ? `: ${detail}` : '.'}`)
                : new ComputeError('UNAVAILABLE', `A Worker cannot run here${detail ? `: ${detail}` : '.'}`));
        };
        worker.addEventListener('error', lost);
        worker.addEventListener('messageerror', lost);
        this.slots.add(slot);
        return slot;
    }
    async run(slot, task, { start, count }) {
        clearTimeout(slot.idle);
        slot.task = task;
        const { kernel, engine, input, args, outer = [], arrays, grid, fold } = task.request;
        const width = fold ? FOLD : 1;
        const limit = limitOf(task);
        if (task.started === undefined) {
            const spent = task.request.fold?.spentMs ?? 0;
            task.started = this.now() - spent;
            if (limit)
                task.timer = setTimeout(() => this.settle(task, timeout(limit)), Math.max(0, limit - spent) + (task.lane === 'gpu' ? GRACE_MS : 0));
            guard(() => task.callbacks.onStarted?.());
        }
        try {
            const failed = new Promise((_, reject) => { slot.fail = reject; });
            const known = slot.kernels.has(task.kernelId);
            slot.kernels.add(task.kernelId);
            const sent = slot.arrays.has(task.id);
            if (arrays)
                slot.arrays.add(task.id);
            const response = await Promise.race([failed, slot.api.run({
                    id: task.kernelId,
                    ...(known ? {} : { prepare: { kernel, engine } }),
                    ...(arrays ? { task: task.id, ...(sent ? {} : { arrays }) } : {}),
                    ...(limit && task.lane === 'gpu' ? { limitMs: Math.max(1, limit - (this.now() - task.started)) } : {}),
                    ...(grid ? { grid } : {}),
                    range: { start, count, args: fold ? [...args, start * width] : args, outer, ...('items' in input ? { items: input.items.slice(start * width, (start + count) * width) } : {}) }
                }, ...(grid ? [proxy((steps) => this.report(task, steps, grid.times))] : []))]);
            slot.proven = true;
            this.free(slot);
            // A task that settled in the meantime ends its Workers, so an answer always belongs to a live one.
            this.accept(task, start, count, response);
        }
        catch (error) {
            this.free(slot);
            // What the Worker reports as an error is about the kernel. It may have been left half prepared.
            if (this.slots.has(slot))
                this.end(slot);
            this.settle(task, error instanceof ComputeError ? error : new ComputeError('UNAVAILABLE', messageOf(error)));
        }
        this.pump();
    }
    report(task, done, total) {
        if (this.tasks.has(task.id))
            guard(() => task.callbacks.onProgress?.(done, total));
    }
    accept(task, start, count, response) {
        if (!this.tasks.has(task.id))
            return;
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
            this.settle(task, response.outside ? new ComputeError('OUTSIDE', `${item} reads a place that ${task.request.grid ? 'is too far away or that an array does not have' : 'an array does not have'}.`, { item: response.fault }) : new ComputeError('NUMERIC', `${item} gives a value that is not a finite number, or compares one.`, { item: response.fault }));
            return;
        }
        if ('found' in response)
            task.found.set(start, response.found);
        else {
            task.values.set(response.values, start);
            task.steps = response.steps;
        }
        task.done += count;
        if (task.lane === 'gpu')
            task.size = nextSize(count, response.ms, smallest(task.request));
        guard(() => task.callbacks.onProgress?.(task.done, task.total));
        if (task.done === task.total)
            this.settle(task);
    }
    settle(task, error) {
        if (!this.tasks.delete(task.id))
            return;
        clearTimeout(task.timer);
        task.waiting = [];
        for (const slot of [...this.slots])
            if (slot.task === task)
                this.end(slot, error ?? new Error('Settled'));
        for (const slot of this.slots) {
            // A Worker that ends in the meantime has nothing left to forget.
            if (slot.arrays.delete(task.id))
                slot.api.forget(task.id).catch(() => { });
        }
        const stats = {
            totalMs: this.now() - task.submitted, workMs: task.workMs,
            runMs: task.started === undefined ? 0 : this.now() - task.started - (task.request.fold?.spentMs ?? 0), ...(task.engine ? { engine: task.engine } : {})
        };
        const outcome = !error ? { state: 'done', values: task.request.kernel.collect ? join(task.found) : task.values, ...(task.steps === undefined ? {} : { steps: task.steps }), stats }
            : { state: error.code === 'CANCELLED' ? 'cancelled' : 'failed', error, stats };
        queueMicrotask(() => guard(() => task.callbacks.onSettled(outcome)));
        this.pump();
    }
    free(slot) {
        slot.task = undefined;
        slot.fail = undefined;
        if (!this.slots.has(slot))
            return;
        if (slot.kernels.size >= MAX_KERNELS)
            this.end(slot);
        else
            slot.idle = setTimeout(() => this.end(slot), this.options.idleMs ?? 30000);
    }
    end(slot, error) {
        if (!this.slots.delete(slot))
            return;
        clearTimeout(slot.idle);
        slot.worker.terminate();
        slot.api[releaseProxy]();
        slot.fail?.(error ?? new Error('Ended'));
    }
}
const limitOf = ({ request: { timeoutMs = DEFAULT_TIMEOUT_MS } }) => Math.min(timeoutMs, MAX_TIMEOUT_MS);
const timeout = (ms) => new ComputeError('TIMEOUT', `The task did not finish within ${ms / 1000} seconds.`);
/** Takes the next range, and leaves what is too much for now. */
function take({ waiting, size }) {
    const { start, count } = waiting.shift();
    if (count > size)
        waiting.unshift({ start: start + size, count: count - size });
    return { start, count: Math.min(count, size) };
}
/** A call of a fold works out many items. */
const smallest = ({ fold }) => (fold ? GPU_RANGE / FOLD : GPU_RANGE);
/** Which one of the items it was is not known: a call gives up at the first. */
function foldError({ fault, outside }, { covers, total }) {
    const first = fault * FOLD * covers, last = Math.min(first + FOLD * covers, total) - 1;
    const where = first === last ? `Item ${first} (from 0)` : `One of the items ${first} to ${last} (from 0)`;
    return outside ? new ComputeError('OUTSIDE', `${where} reads a place that an array does not have.`)
        : new ComputeError('NUMERIC', `${where} gives a value that is not a finite number, or compares one, or combining them does.`);
}
/** From what the last range took. Much shorter ones would only add trips to the GPU. */
function nextSize(count, ms, least) {
    return Math.min(GPU_LARGEST, Math.max(least, paced(count, ms)));
}
function ranges(total, parts) {
    const count = Math.min(total, parts);
    const edge = (index) => Math.floor((index * total) / count);
    return Array.from({ length: count }, (_, index) => ({ start: edge(index), count: edge(index + 1) - edge(index) }));
}
/** What a callback throws must not stop the other tasks. */
function guard(callback) {
    try {
        callback();
    }
    catch (error) {
        console.error(error);
    }
}
function messageOf(error) {
    return error instanceof Error ? error.message : String(error);
}
