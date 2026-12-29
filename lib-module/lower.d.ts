import type { FunctionCallsPort, FunctionSource, SavedBlocks } from './function-port.js';
import { type Program } from './ir.js';
type Port = Pick<FunctionCallsPort, 'returnOpcode' | 'argumentName'>;
/** The arguments of a function in the order of its definition, as this extension can pass them. */
export declare function parametersOf(source: Pick<FunctionSource, 'name' | 'parameters'>): Program['params'];
/** Turns the script of a function into a program, or throws a ComputeError that names the block in the way. */
export declare function lowerFunction(source: FunctionSource, blocks: SavedBlocks, port: Port): Program;
export {};
