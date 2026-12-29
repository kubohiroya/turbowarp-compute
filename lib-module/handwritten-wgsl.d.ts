import type { ValueType } from './ir.js';
/** A number without a type has 32 bits. */
export declare const WGSL_TYPES: Readonly<Record<ValueType, string>>;
/** Names of what is put around a function begin with this, so nothing written by hand can meet them. */
export declare const RESERVED = "compute_";
export interface WgslFunction {
    params: string[];
    result: string;
    /** The source with a check in every loop. Lines stay where they were. */
    code: string;
}
/**
 * Reads handwritten WGSL as far as needed: the types of `fn kernel`, and where loops begin. A GPU cannot be
 * stopped, so each round of a loop runs `tired` first and leaves the function when it is true.
 */
export declare function readWgsl(source: string, tired: string): WgslFunction;
