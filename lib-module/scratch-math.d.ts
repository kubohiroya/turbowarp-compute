import type { BitOperation, MathFunction, NumberType } from './ir.js';
/** `mod` of the VM: the sign follows the divisor. */
export declare function scratchMod(left: number, right: number): number;
/** The math blocks, with the formulas of the VM so that every engine reports the same digits. */
export declare const scratchMath: Readonly<Record<MathFunction, (value: number) => number>>;
/** Brings a number into a type. The blocks and the JavaScript engine use the same, so they agree. */
export declare const fit: Readonly<Record<NumberType, (value: number) => number>>;
/** Works on 32 bits. Only `right` depends on the type before the result is brought into it. */
export declare function bitOperation(name: BitOperation, type: 'i32' | 'u32', left: number, right: number): number;
