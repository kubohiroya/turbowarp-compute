import type {MathFunction} from './ir.js';

/** `mod` of the VM: the sign follows the divisor. */
export function scratchMod(left: number, right: number): number {
  const rest = left % right;
  return rest / right < 0 ? rest + right : rest;
}

const degrees = (value: number) => (Math.PI * value) / 180;
const tenDigits = (value: number) => Math.round(value * 1e10) / 1e10;

/** The math blocks, with the formulas of the VM so that every engine reports the same digits. */
export const scratchMath: Readonly<Record<MathFunction, (value: number) => number>> = {
  abs: Math.abs,
  floor: Math.floor,
  ceiling: Math.ceil,
  sqrt: Math.sqrt,
  round: Math.round,
  sin: (value) => tenDigits(Math.sin(degrees(value))),
  cos: (value) => tenDigits(Math.cos(degrees(value))),
  tan: (value) => {
    const angle = value % 360;
    if (angle === 90 || angle === -270) return Infinity;
    if (angle === -90 || angle === 270) return -Infinity;
    return tenDigits(Math.tan(degrees(angle)));
  },
  asin: (value) => (Math.asin(value) * 180) / Math.PI,
  acos: (value) => (Math.acos(value) * 180) / Math.PI,
  atan: (value) => (Math.atan(value) * 180) / Math.PI,
  ln: Math.log,
  log: (value) => Math.log(value) / Math.LN10,
  'e ^': Math.exp,
  '10 ^': (value) => Math.pow(10, value)
};
