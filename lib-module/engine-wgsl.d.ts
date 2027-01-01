import { type Handwritten } from './ir.js';
import type { AnyKernel } from './kernel.js';
export declare const WORKGROUP_SIZE = 64;
/** Turns a program into a compute shader that works out one item in each invocation. */
export declare function compileWgsl({ program, bindings, arrays }: AnyKernel): string;
/** Checks what can be known without a GPU. */
export declare function checkWgsl(program: Handwritten): void;
