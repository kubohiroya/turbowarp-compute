import type { ValueType } from './ir.js';
/** A number without a type has 32 bits. */
export declare const WGSL_TYPES: Readonly<Record<ValueType, string>>;
/** Names of what is put around a function begin with this, so nothing written by hand can meet them. */
export declare const RESERVED = "compute_";
export interface WgslFunction {
    params: string[];
    result: string;
}
/** Refuses what reaches beyond a function, and reads the types of `fn kernel`. */
export declare function readWgsl(source: string): WgslFunction;
