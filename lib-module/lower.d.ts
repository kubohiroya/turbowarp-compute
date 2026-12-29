import type { FunctionCallsPort, FunctionSource, SavedBlocks } from './function-port.js';
import { type Program } from './ir.js';
/** Where the scripts are found. */
export interface Project {
    port: Pick<FunctionCallsPort, 'returnOpcode' | 'argumentName' | 'resolve'>;
    /** Opcode of the `call` blocks with one input for each argument, as saved. */
    callOpcode: string | undefined;
    blocksOf(targetId: string): SavedBlocks;
}
/** A variable of the project whose value is read when a task starts. */
export interface OuterVariable {
    targetId: string;
    id: string;
    name: string;
}
export interface Lowered {
    program: Program;
    /** The variables behind `outer`, in that order. */
    outer: readonly OuterVariable[];
}
/** The arguments of a function in the order of its definition, as this extension can pass them. */
export declare function parametersOf(source: Pick<FunctionSource, 'name' | 'parameters'>): Program['params'];
/** The JSON Schema type of an argument. */
export declare function ruleOf(source: Pick<FunctionSource, 'parameters'>, name: string): string;
/** Turns the script of a function into a program, or throws a ComputeError that names the block in the way. */
export declare function lowerFunction(source: FunctionSource, project: Project): Lowered;
