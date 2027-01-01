import type { PlainArray } from '@kubohiroya/turbowarp-arrays/port';
import type { NumberBuffer } from './buffers.js';
import type { ArrayKind } from './ir.js';
import type { ArraySource } from './lower.js';
/** An array that functions read, as it was when the task started. */
export interface ReadArray {
    readonly kind: ArrayKind;
    readonly numbers: PlainArray;
    readonly rows: number;
    readonly columns: number;
}
/** Checks an array and copies it, so that later changes do not reach the task. */
export declare function snapshot({ name, table, picture }: ArraySource, { numbers, shape }: Pick<NumberBuffer, 'numbers' | 'shape'>, gpu: boolean, copied?: ReadArray): ReadArray;
/** Gives each array its address. Functions of two sprites can read the same one, which is there only once then. */
export declare function layOut(arrays: readonly ReadArray[], sizeOf: (array: ReadArray) => number): {
    addresses: number[];
    size: number;
};
export declare function checkGpuBytes(arrays: readonly ReadArray[]): void;
/** How many numbers of an array share 32 bits on a GPU. */
export declare const perWord: (kind: ArrayKind) => 1 | 2 | 4;
export declare const gpuWords: ({ kind, numbers }: ReadArray) => number;
