import type { RangeResult } from './kernel.js';
import type { ReadArray } from './read-arrays.js';
/** What is beyond the edge of a table: the other side, or 0. */
export type Edge = 'wrap' | 'zero';
/** One step ago, or two: then cells that only go back and forth have settled as well. */
export type Back = 1 | 2;
/** How a program sees the cells around its own. It is compiled into the program. */
export interface GridRule {
    /** The farthest cell that it reads, in each direction. */
    readonly around: number;
    readonly edge: Edge;
    /** The steps end early once no cell differs by more than `within` from what it was this many steps ago. */
    readonly back?: Back;
}
/** More would not fit into the 16 KiB that every WebGPU device has for a workgroup. */
export declare const MAX_AROUND = 15;
export interface GridSize {
    readonly rows: number;
    readonly columns: number;
    /** How often all cells are worked out, each time from the results before. */
    readonly times: number;
    /** For a rule with `back`. */
    readonly within?: number;
}
export interface GridTask extends GridSize {
    items: Float64Array<ArrayBuffer>;
    args: readonly number[];
    outer: readonly number[];
    arrays?: readonly ReadArray[];
}
/** Tells now and then how many steps are done. */
export type Progress = (steps: number) => void;
export type RunGrid = (task: GridTask, progress: Progress, limitMs?: number) => RangeResult | Promise<RangeResult>;
export declare function sometimes(progress: Progress, now?: () => number): Progress;
/** Cells with a margin of `around` on each side, so that a CPU engine reads a neighbour without looking for the edge. */
export declare const paddedLength: ({ rows, columns }: GridSize, { around }: GridRule) => number;
/** Works all steps out in two tables that change places. `work` does one row: it reads and writes at the same place of each. */
export declare function stepThrough({ items, ...size }: GridTask, rule: GridRule, single: boolean, tables: readonly [Float64Array, Float64Array], progress: Progress, work: (row: number, place: number, from: 0 | 1) => {
    fault: number;
    outside?: true;
} | undefined): RangeResult;
