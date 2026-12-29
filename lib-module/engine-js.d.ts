import type { Kernel, RunRange } from './kernel.js';
/**
 * Runs a program as nested functions. It is the reference for the other engines, and needs no code
 * generation, so it also works on a page that forbids `eval` and WebAssembly.
 */
export declare function createJsEngine({ program, bindings }: Kernel): RunRange;
