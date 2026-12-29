import { ComputeError } from './errors.js';
import type { ValueType } from './ir.js';
/**
 * Assembles handwritten functions in the WebAssembly text format. Only functions of numbers are taken: no
 * import, memory, table or global, so what they give depends on their arguments alone.
 */
export declare const TYPE_CODES: {
    readonly i32: 127;
    readonly i64: 126;
    readonly f32: 125;
    readonly f64: 124;
};
export type WatType = keyof typeof TYPE_CODES;
/** A number without a type has 64 bits. */
export declare const WAT_TYPES: Readonly<Record<ValueType, WatType>>;
export declare const signatureText: (params: readonly string[], result: string) => string;
export interface WatFunction {
    name: string | undefined;
    line: number;
    params: WatType[];
    results: WatType[];
    locals: WatType[];
    /** Without the last `end`. */
    code: number[];
    /** The line that each piece of the code comes from, by its position there. */
    lines: {
        at: number;
        line: number;
    }[];
}
export declare function compileError(message: string, line?: number): ComputeError;
export declare function assembleWat(source: string): WatFunction[];
