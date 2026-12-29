import { type ValueType } from './ir.js';
/** Numbers in one buffer, and in all of them together. */
export declare const MAX_BUFFER = 1048576;
export declare const MAX_BUFFERED: number;
declare const ARRAYS: {
    readonly num: Float64ArrayConstructor;
    readonly f32: Float32ArrayConstructor;
    readonly i32: Int32ArrayConstructor;
    readonly u32: Uint32ArrayConstructor;
    readonly bool: Uint8ArrayConstructor;
};
type Numbers = InstanceType<(typeof ARRAYS)[ValueType]>;
export interface NumberBuffer {
    readonly type: ValueType;
    readonly numbers: Numbers;
}
/** Numbers kept by name, outside the lists of the project, so that many of them never become text. */
export declare class Buffers {
    private readonly all;
    get(name: string): NumberBuffer | undefined;
    /** Copies the numbers, which have to fit into the type. */
    set(name: string, type: ValueType, numbers: ArrayLike<number>): void;
    /** Counted from 0. Empty text where there is nothing, as for a list. */
    item(name: string, index: number): number | boolean | '';
    replace(name: string, index: number, value: number): void;
    delete(name: string): void;
    clear(): void;
}
export {};
