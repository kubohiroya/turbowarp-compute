import type { Program } from './ir.js';
/** Where each parameter of a program gets its value: the item, its number, or the arguments of the task. */
export type Binding = 'item' | 'index' | {
    readonly arg: number;
};
/** A program and the way it is applied to every item. It is plain data, so a Worker can receive it. */
export interface Kernel {
    readonly program: Program;
    readonly bindings: readonly Binding[];
}
export interface Range {
    /** Number of the first item. */
    start: number;
    count: number;
    /** One value for each item, or none when the item is its own number. */
    items?: Float64Array<ArrayBuffer>;
    /** Values of the arguments; a boolean is 1 or 0. */
    args: readonly number[];
}
/** Results of a range, or the item at which a number that cannot be used came up. */
export type RangeResult = {
    values: Float64Array<ArrayBuffer>;
} | {
    fault: number;
};
export type RunRange = (range: Range) => RangeResult;
