import type { FunctionSource } from './function-port.js';
import type { Program } from './ir.js';
import type { Binding } from './kernel.js';
/** Arrays travel as JSON text on the main thread, which larger ones would hold up. */
export declare const MAX_ITEMS = 100000;
export type TaskInput = {
    items: Float64Array<ArrayBuffer>;
} | {
    count: number;
};
/**
 * Gives every parameter its source: a value of the arguments or, for those left out, the item and then its
 * number, in the order of the definition.
 */
export declare function bindArguments(source: FunctionSource, params: Program['params'], text: unknown, counted: boolean): {
    bindings: Binding[];
    args: number[];
    itemRule: string;
};
export declare function readItems(value: unknown, rule: string): TaskInput;
export declare function readCount(value: number): TaskInput;
