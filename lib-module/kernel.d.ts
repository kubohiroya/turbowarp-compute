import type { GridRule } from './grid.js';
import type { ArrayKind, Handwritten, Program } from './ir.js';
import type { ReadArray } from './read-arrays.js';
/** Where each parameter of a program gets its value: the item, its number, or the arguments of the task. */
export type Binding = 'item' | 'index' | {
    readonly arg: number;
};
/** A program and the way it is applied to every item. It is plain data, so a Worker can receive it. */
export interface Kernel<P extends Program | Handwritten = Program> {
    readonly program: P;
    readonly bindings: readonly Binding[];
    /** The arrays that the program reads. Their sizes can differ from task to task, but not how they are stored. */
    readonly arrays?: readonly ArrayKind[];
    /** Wanted are the numbers of the items for which the program, a condition, is true. */
    readonly collect?: true;
    /** Each item stands for the next `FOLD` ones, which the program combines. `items` is how they are stored in the last of its arrays. */
    readonly fold?: {
        readonly items?: ArrayKind;
    };
    /** The items are the cells of a table, and the results are the items of the next step. */
    readonly grid?: GridRule;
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
    /** The same object for all ranges of a task, so that an engine prepares it only once. */
    arrays?: readonly ReadArray[];
}
/** Results of a range, or the numbers of the items it found in rising order, or the item that stopped it, because a number that cannot be used came up or an array has no such place. */
export type RangeResult = {
    values: Float64Array<ArrayBuffer>; /** Of a grid: how many were done. */
    steps?: number;
} | {
    found: Uint32Array<ArrayBuffer>;
} | {
    fault: number;
    outside?: true; /** Of a grid, counted from 0. */
    step?: number;
};
export type RunRange = (range: Range) => RangeResult;
/** Gives up by itself after `limitMs`, if there is one. */
export type RunRangeLater = (range: Range, limitMs?: number) => Promise<RangeResult>;
