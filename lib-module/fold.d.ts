import type { ArrayKind, Program, ValueType } from './ir.js';
import type { Binding, Kernel } from './kernel.js';
import type { ReadArray } from './read-arrays.js';
/**
 * How many values one call of a fold combines, in order. It is the same for every engine and any number of Workers, so
 * that fractions are added in the same order everywhere. A GPU works out this many items one after another.
 */
export declare const FOLD = 256;
/** How the values of a type are stored where a fold reads them. */
export declare const FOLD_KINDS: Readonly<Record<ValueType, ArrayKind>>;
/** A function that a fold calls. The arguments of `bindings` are the first ones of the fold. */
export interface Part {
    program: Program;
    /** Stop unless the result is a whole number. */
    whole?: boolean;
    /** How the arrays that it reads are stored. */
    kinds: readonly ArrayKind[];
}
export interface FoldPlan {
    /** Makes the values out of the items. Without it, the values are read as they are. */
    make?: Part & {
        bindings: readonly Binding[];
    };
    combine: Part;
    /** The type of the items that are read. Without it, an item is its own number. */
    items?: ValueType | undefined;
    /** There is only one call, whose result is combined with the initial value. */
    last: boolean;
}
/**
 * A program that works out the values of up to `FOLD` items and combines them. Each call is an item for the engines, which
 * know nothing about folds. Its arguments are those of `make`, the initial value, the number of all items and the number of
 * the first item that the Worker has; the items are one more array.
 */
export declare function foldKernel({ make, combine, items, last }: FoldPlan): Kernel;
/** The items of a range as the array that the program reads them from. */
export declare function foldItems(kind: ArrayKind, items: Float64Array<ArrayBuffer>): ReadArray;
