import { type RunGrid } from './grid.js';
import { type Handwritten } from './ir.js';
import type { AnyKernel, RunRange } from './kernel.js';
export interface WasmModule {
    bytes: Uint8Array<ArrayBuffer>;
    imports: Record<string, (...values: number[]) => number>;
    /** The line of a handwritten source behind a place in the bytes. */
    lineAt?(offset: number): number | undefined;
}
export declare function compileWasm(kernel: AnyKernel): WasmModule;
/** Checks the source of a handwritten function without running it. */
export declare function checkWat(program: Handwritten): void;
/** Compiles now, so a page that forbids WebAssembly fails here and not in the middle of a task. */
export declare function createWasmEngine(kernel: AnyKernel): RunRange;
export declare function createWasmGridEngine(kernel: AnyKernel): RunGrid;
