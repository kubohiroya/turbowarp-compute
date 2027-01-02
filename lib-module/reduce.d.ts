import { type Part } from './fold.js';
import type { FunctionSource } from './function-port.js';
import type { TaskInput } from './input.js';
import type { Handwritten, Program, ValueType } from './ir.js';
import type { Binding } from './kernel.js';
import type { TaskCallbacks, TaskHandle, TaskManager, TaskRequest } from './manager.js';
import type { ReadArray } from './read-arrays.js';
interface Given extends Omit<Part, 'kinds'> {
    /** Values of the variables and the arrays that it reads. */
    outer: readonly number[];
    arrays: readonly ReadArray[];
}
export interface Reduction {
    make: Given & {
        bindings: readonly Binding[];
        args: readonly number[];
        itemType: ValueType;
    };
    combine: Given;
    /** Combined once, with the value of all items. It is the result if there are none. */
    initial: number;
    input: TaskInput;
    engine: TaskRequest['engine'];
    timeoutMs: number;
}
/** As many items as the numbers of 32 bits can count. */
export declare const MAX_COUNT: number;
/**
 * Reduces items to one value, in rounds: each leaves one value of every `FOLD`. A round is a task of its own, but to the
 * outside they look like one.
 */
export declare function submitReduction(manager: TaskManager, { make, combine, initial, input, engine, timeoutMs }: Reduction, callbacks: TaskCallbacks): TaskHandle;
/** What combines two values gets two and returns another one of the same type. */
export declare function checkCombine({ name, targetId, blockId }: FunctionSource, { params, result }: Program | Handwritten): void;
export declare function checkReduction(make: FunctionSource, made: Program, combine: FunctionSource, combined: Program): void;
export declare function checkBlocks({ name }: FunctionSource, program: Program | Handwritten): asserts program is Program;
/** Where an item is its own number, the function has to be able to tell all of them apart. */
export declare function checkCount(source: FunctionSource, { params }: Program, bindings: readonly Binding[], count: number, gpu: boolean): void;
export {};
