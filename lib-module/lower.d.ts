import type { FunctionCallsPort, FunctionSource, SavedBlocks } from './function-port.js';
import { type NumberType, type Program } from './ir.js';
export declare const BIT_OPERATIONS: {
    readonly AND: "and";
    readonly OR: "or";
    readonly XOR: "xor";
    readonly '<<': "left";
    readonly '>>': "right";
};
/** The types by their names in the blocks. `f64` is a number without a type that asks for its 64 bits. */
export declare const NUMBER_TYPES: {
    readonly i32: "i32";
    readonly u32: "u32";
    readonly f32: "f32";
    readonly f64: "num";
};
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
/** An array that is read when a task starts: what a variable refers to then, or a buffer. */
export interface ArraySource {
    name: string;
    variable?: OuterVariable;
    /** Some block asks for rows and columns, or for a picture. */
    table: boolean;
    picture: boolean;
}
export interface Lowered {
    program: Program;
    /** The variables behind `outer`, in that order. */
    outer: readonly OuterVariable[];
    /** The arrays behind `read` and `size`, in that order. */
    arrays: readonly ArraySource[];
    /** The first block that reads a cell around the own one, which only a grid has. */
    neighbor?: {
        targetId: string;
        blockId: string;
    };
}
/** The arguments of a function in the order of its definition, as this extension can pass them. */
export declare function parametersOf(source: Pick<FunctionSource, 'name' | 'parameters'>): Program['params'];
/** The type of the number that a definition promises, if it names one. */
export declare function returnTypeOf(source: Pick<FunctionSource, 'name' | 'returns'>): NumberType | undefined;
/** Whether the definition asks for 64 bits somewhere. */
export declare function wantsDouble({ parameters, returns }: Pick<FunctionSource, 'parameters' | 'returns'>): boolean;
/** The JSON Schema type of an argument. */
export declare function ruleOf(source: Pick<FunctionSource, 'parameters'>, name: string): string;
/** Turns the script of a function into a program, or throws a ComputeError that names the block in the way. */
export declare function lowerFunction(source: FunctionSource, project: Project): Lowered;
