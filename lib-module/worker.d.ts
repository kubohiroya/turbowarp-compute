import type { ComputeErrorCode } from './errors.js';
import type { GridSize, Progress } from './grid.js';
import type { ReadArray } from './read-arrays.js';
import type { AnyKernel, Range, RangeResult } from './kernel.js';
export type EngineName = 'js' | 'wasm' | 'webgpu';
export type EngineChoice = EngineName | 'auto';
export interface RangeRequest {
    /** Names a kernel together with the engine chosen for it. */
    id: string;
    /** Sent with the first range of a kernel; the Worker keeps it for the next ones. */
    prepare?: {
        kernel: AnyKernel;
        engine: EngineChoice;
    };
    range: Omit<Range, 'arrays'>;
    /** For a kernel with `grid`. The range holds all of its cells then. */
    grid?: GridSize;
    /** For a program that reads arrays. They come with the first range of the task and stay until `forget`. */
    task?: number;
    arrays?: readonly ReadArray[];
    /** Time that is left for the task. Only WebGPU looks at it: the other engines keep the Worker too busy to. */
    limitMs?: number;
}
/** `failed` is about the engine and not about one item. */
export type RangeResponse = (RangeResult | {
    failed: ComputeErrorCode;
    message: string;
}) & {
    engine: EngineName;
    ms: number;
};
/** Plain functions, so tests can use them without a Worker. */
export declare function createComputeWorker(): {
    forget(task: number): void;
    run({ id, prepare, range, grid, task, arrays, limitMs }: RangeRequest, progress?: Progress): Promise<RangeResponse>;
};
export type ComputeWorker = ReturnType<typeof createComputeWorker>;
export declare const exposeComputeWorker: () => void;
