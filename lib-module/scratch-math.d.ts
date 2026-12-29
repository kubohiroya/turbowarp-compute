import type { MathFunction } from './ir.js';
/** `mod` of the VM: the sign follows the divisor. */
export declare function scratchMod(left: number, right: number): number;
/** The math blocks, with the formulas of the VM so that every engine reports the same digits. */
export declare const scratchMath: Readonly<Record<MathFunction, (value: number) => number>>;
