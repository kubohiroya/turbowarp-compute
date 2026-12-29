import { type Handwritten } from './ir.js';
import type { AnyKernel } from './kernel.js';
/**
 * How often one item may go round its loops, all of them together. Work on a GPU cannot be stopped, and one
 * that does not answer holds up the whole screen.
 */
export declare const MAX_ROUNDS = 100000;
export declare const WORKGROUP_SIZE = 64;
/** Turns a program into a compute shader that works out one item in each invocation. */
export declare function compileWgsl({ program, bindings }: AnyKernel): string;
/** Checks what can be known without a GPU. */
export declare function checkWgsl(program: Handwritten): void;
