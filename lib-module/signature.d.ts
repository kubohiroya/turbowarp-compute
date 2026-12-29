import type { FunctionSource } from './function-port.js';
import type { Handwritten } from './ir.js';
/** A handwritten function with the types that the definition gives it. Without `returns`, it gives a number. */
export declare function handwritten(source: FunctionSource, language: Handwritten['language'], text: string): Handwritten;
