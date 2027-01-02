import { type Handwritten } from './ir.js';
import type { AnyKernel, Kernel } from './kernel.js';
export declare const WORKGROUP_SIZE = 64;
/** A workgroup of a grid works out a tile: it is as wide as the group, and goes down row by row. */
export declare const TILE_ROWS = 64;
/** How many dispatches of one submission can each report a fault. */
export declare const FAULT_SLOTS = 256;
/** Turns a program into a compute shader that works out one item in each invocation. */
export declare function compileWgsl({ program, bindings, arrays }: AnyKernel): string;
/**
 * One step of a grid. Reading the cells around each one from the buffer would take (2r+1)² loads for it. Instead a group
 * keeps the 2r+1 rows it needs in a ring buffer in its own, faster memory: going down by one row, it loads only the
 * next one, over the row that no cell needs any more.
 */
export declare function compileGridWgsl({ program, bindings, arrays, grid }: Kernel): string;
/** Checks what can be known without a GPU. */
export declare function checkWgsl(program: Handwritten): void;
