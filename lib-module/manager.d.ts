import { ComputeError } from './errors.js';
import type { GridSize } from './grid.js';
import type { AnyKernel } from './kernel.js';
import type { ReadArray } from './read-arrays.js';
import type { EngineChoice, EngineName } from './worker.js';
export interface TaskRequest {
    kernel: AnyKernel;
    /** Values of the items, or how many items there are when an item is its own number. Do not change it afterwards. */
    input: {
        items: Float64Array<ArrayBuffer>;
    } | {
        count: number;
    };
    args: readonly number[];
    /** Values of the variables that the kernel reads. */
    outer?: readonly number[];
    /** The arrays that the kernel reads. Do not change them afterwards. */
    arrays?: readonly ReadArray[];
    /** For a kernel with `grid`, whose items are the cells of this table. One Worker works out all of its steps. */
    grid?: GridSize;
    /** For a kernel with `fold`: how many items stand behind each one here, how many there are in all, and the time that rounds before took. */
    fold?: {
        covers: number;
        total: number;
        spentMs?: number;
    };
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
{
    state: 'done';
    values: Float64Array<ArrayBuffer> | Uint32Array<ArrayBuffer>; /** Of a grid: how many were done. */
    steps?: number;
    stats: TaskStats;
} | {
    state: 'failed' | 'cancelled';
    error: ComputeError;
    stats: TaskStats;
};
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
export declare const DEFAULT_TIMEOUT_MS = 30000;
/**
 * Shares the ranges of tasks out to a few Workers and puts the results back together. It runs on the main
 * thread, where it only keeps the books: a Worker that does not answer can always be ended from here.
 */
export declare class TaskManager {
    private readonly options;
    private readonly tasks;
    private readonly slots;
    private readonly kernelIds;
    private readonly size;
    private readonly now;
    private nextId;
    constructor(options: TaskManagerOptions);
    get pendingTasks(): number;
    get liveWorkers(): number;
    submit(request: TaskRequest, callbacks: TaskCallbacks): TaskHandle;
    cancelAll(reason: string): void;
    /** Cancels everything and ends every Worker. The manager can still be used and then starts new ones. */
    release(reason?: string): void;
    private kernelId;
    private slotsOf;
    /** Gives waiting ranges to free Workers. */
    private pump;
    private start;
    private run;
    private report;
    private accept;
    private settle;
    private free;
    private end;
}
