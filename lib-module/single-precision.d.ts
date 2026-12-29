import type { Program } from './ir.js';
import type { TaskInput } from './input.js';
/** Refuses, before a task starts, numbers that would become others on a GPU. */
export declare function checkSinglePrecision(program: Program, input: TaskInput, passed: readonly number[]): void;
