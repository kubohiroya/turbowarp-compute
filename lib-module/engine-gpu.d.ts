import type { ComputeErrorCode } from './errors.js';
import { type ValueType } from './ir.js';
import { type ReadArray } from './read-arrays.js';
import type { AnyKernel, RangeResult, RunRangeLater } from './kernel.js';
/** What keeps an engine from working at all. Plain classes, as the Worker sends only the two texts. */
export declare class EngineError extends Error {
    readonly code: ComputeErrorCode;
    constructor(code: ComputeErrorCode, message: string);
}
export declare const NO_FAULT = 4294967295;
export interface Prepared {
    device: GPUDevice;
    layout: GPUBindGroupLayout;
    pipeline: GPUComputePipeline;
}
/** Runs a program on the GPU. Each range is one submission, and nothing is kept on the GPU in between. */
export declare function createGpuEngine(kernel: AnyKernel): RunRangeLater;
/** Does work with the compiled code, and tells what went wrong in the words of this extension. */
export declare function withDevice(code: string, ownLines?: number, steps?: boolean): (work: (prepared: Prepared) => Promise<RangeResult>) => Promise<RangeResult>;
/** An error in the first lines, which are handwritten, is reported with its line. */
export declare function compile(device: GPUDevice, code: string, ownLines: number, steps?: boolean): Promise<Prepared>;
/**
 * While the GPU works, the Worker only waits, so it can keep the time itself. Giving the device up frees what
 * the task holds. Whether work that the GPU has begun ends early as well is up to the browser.
 */
export declare function within(limitMs: number, work: Promise<RangeResult>): Promise<RangeResult>;
export declare function releaseArrays(arrays: readonly ReadArray[]): void;
export declare function upload(device: GPUDevice, arrays: readonly ReadArray[]): GPUBuffer;
/** Where each array starts, and its sizes, as `engine-wgsl.ts` reads them after the arguments. */
export declare function places(arrays: readonly ReadArray[]): number[];
/** Every number travels as 32 bits, so that integers and fractions can share a buffer. */
export declare const VIEWS: {
    readonly num: Float32ArrayConstructor;
    readonly f32: Float32ArrayConstructor;
    readonly i32: Int32ArrayConstructor;
    readonly u32: Uint32ArrayConstructor;
    readonly bool: Uint32ArrayConstructor;
};
/** The same as `toBits` for numbers of one type, which the browser converts all at once. */
export declare function columnBits(values: Float64Array, type: ValueType): Uint32Array<ArrayBuffer>;
export declare function toBits(values: ArrayLike<number>, typeAt: (index: number) => ValueType): Uint32Array<ArrayBuffer>;
