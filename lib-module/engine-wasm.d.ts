import type { Kernel, RunRange } from './kernel.js';
export interface WasmModule {
    bytes: Uint8Array<ArrayBuffer>;
    imports: Record<string, (...values: number[]) => number>;
}
export declare function compileWasm({ program, bindings }: Kernel): WasmModule;
/** Compiles now, so a page that forbids WebAssembly fails here and not in the middle of a task. */
export declare function createWasmEngine(kernel: Kernel): RunRange;
