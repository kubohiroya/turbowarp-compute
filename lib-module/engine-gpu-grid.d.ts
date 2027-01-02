import { type RunGrid } from './grid.js';
import type { Kernel } from './kernel.js';
/** Some tiles of one step. */
interface Part {
    step: number;
    first: number;
    count: number;
}
/** Takes the next parts, in order, for as many tiles as wanted. */
export declare function nextParts(from: {
    step: number;
    tile: number;
}, tiles: number, times: number, wanted: number): Part[];
/** The smallest fault of a step. After the faults of all slots comes a counter, which is not one. */
export declare function firstFault(faults: Uint32Array, parts: readonly Part[], step: number): number;
/** Runs all steps of a grid on the GPU. Cells come back only after the last one; in between, only faults are looked at, and whether cells still change. */
export declare function createGpuGridEngine(kernel: Kernel): RunGrid;
export {};
