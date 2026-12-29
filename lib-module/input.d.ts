import type { FunctionSource } from './function-port.js';
import { type Program, type ValueType } from './ir.js';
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
export declare function bindArguments(source: FunctionSource, params: Program['params'], text: unknown, counted: boolean): {
    bindings: Binding[];
    args: number[];
    itemRule: ItemRule;
};
export declare function readItems(value: unknown, rule: ItemRule): TaskInput;
export declare function readCount(value: number): TaskInput;
