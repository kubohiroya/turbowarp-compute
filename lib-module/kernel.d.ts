import type { Handwritten, Program } from './ir.js';
/** Where each parameter of a program gets its value: the item, its number, or the arguments of the task. */
export type Binding = 'item' | 'index' | {
    readonly arg: number;
};
/** A program and the way it is applied to every item. It is plain data, so a Worker can receive it. */
export interface Kernel<P extends Program | Handwritten = Program> {
    readonly program: P;
    readonly bindings: readonly Binding[];
}
export type AnyKernel = Kernel<Program | Handwritten>;
export interface Range {
    /** Number of the first item. */
    start: number;
    count: number;
    /** One value for each item, or none when the item is its own number. */
    items?: Float64Array<ArrayBuffer>;
    /** Values of the arguments; a boolean is 1 or 0. */
    args: readonly number[];
    /** Values from outside the function, read when the task started. */
    outer: readonly number[];
}
/**
 * Results of a range, or the item that stopped it: a number that cannot be used came up, or it went round
 * its loops too often for the engine.
 */
export type RangeResult = {
    values: Float64Array<ArrayBuffer>;
} | {
    fault: number;
    why: 'number' | 'rounds';
};
export type RunRange = (range: Range) => RangeResult;
export type RunRangeLater = (range: Range) => Promise<RangeResult>;
