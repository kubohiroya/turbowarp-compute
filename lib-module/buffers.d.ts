import type { ArrayRef, ArraysPort, PlainArray, Shape } from '@kubohiroya/turbowarp-arrays/port';
import { ComputeError } from './errors.js';
import { type ValueType } from './ir.js';
/** Numbers in one buffer. Up to here WebGPU can tell the places apart. TurboWarp-Arrays limits all arrays together. */
export declare const MAX_BUFFER: number;
export interface NumberBuffer {
    /** Undefined for a type that only TurboWarp-Arrays has, and for fractions from there, which may be infinite. */
    readonly type: ValueType | undefined;
    readonly numbers: PlainArray;
    readonly shape: Shape;
}
/**
 * Numbers kept by name, outside the lists of the project, so that many of them never become text. They are in the table
 * of TurboWarp-Arrays. But nobody else gets their references, so that only these blocks change them.
 */
export declare class Buffers {
    private readonly arrays;
    private readonly all;
    constructor(arrays: ArraysPort);
    get(name: string): NumberBuffer | undefined;
    /** What an array of TurboWarp-Arrays holds now. */
    given(value: unknown): NumberBuffer;
    /** Copies the numbers, which have to fit into the type. */
    set(name: string, type: ValueType, numbers: ArrayLike<number>, shape?: Shape): void;
    /** A copy for the blocks of TurboWarp-Arrays and other extensions. It ends with the run, as all arrays of blocks do. */
    toArray(name: string, owner: string): ArrayRef;
    /** Counted from 0. Empty text where there is nothing, as for a list. */
    item(name: string, index: number): number | boolean | '';
    replace(name: string, index: number, value: number): void;
    length(name: string): number;
    delete(name: string): void;
    clear(): void;
}
export declare const noBuffer: (name: string) => ComputeError;
