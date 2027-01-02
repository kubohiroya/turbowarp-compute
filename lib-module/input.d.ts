import { type Buffers, type NumberBuffer } from './buffers.js';
import type { FunctionSource } from './function-port.js';
import { type Signature, type ValueType } from './ir.js';
import type { Binding } from './kernel.js';
/** Arrays travel as JSON text on the main thread, which larger ones would hold up. */
export declare const MAX_ITEMS = 100000;
/** What a value has to be: the type of the JSON Schema, and the one it is computed with. */
export interface ItemRule {
    rule: string;
    type: ValueType;
}
export type TaskInput = {
    items: Float64Array<ArrayBuffer>;
} | {
    count: number;
};
/**
 * Gives every parameter its source: a value of the arguments or, for those left out, the item and then its
 * number, in the order of the definition.
 */
export declare function bindArguments(source: FunctionSource, params: Signature['params'], text: unknown, counted: boolean): {
    bindings: Binding[];
    args: number[];
    itemRule: ItemRule;
};
/** What a block was given as its items: a list, a buffer or another array, or how many there are when an item is its own number. */
export type GivenItems = {
    list: unknown[];
} | {
    buffer: NumberBuffer;
} | {
    count: number;
};
export declare function readGiven(value: unknown, buffers: Buffers): GivenItems;
export declare function readCount(value: number): {
    count: number;
};
/** Checks the items and copies them, so that later changes do not reach the task. */
export declare function readItems(given: GivenItems, rule: ItemRule, max: number): TaskInput;
/** One value that a block was given, as a number or as text. */
export declare function readValue(value: unknown, rule: ItemRule, what: string): number;
