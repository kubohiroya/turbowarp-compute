import type { ComputeErrorCode } from './errors.js';
import { type ReadArray } from './read-arrays.js';
import type { AnyKernel, RunRangeLater } from './kernel.js';
/** What keeps an engine from working at all. Plain classes, as the Worker sends only the two texts. */
export declare class EngineError extends Error {
    readonly code: ComputeErrorCode;
    constructor(code: ComputeErrorCode, message: string);
}
/** Runs a program on the GPU. Each range is one submission, and nothing is kept on the GPU in between. */
export declare function createGpuEngine(kernel: AnyKernel): RunRangeLater;
export declare function releaseArrays(arrays: readonly ReadArray[]): void;
