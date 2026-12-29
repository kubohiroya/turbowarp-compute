import type {BitOperation, MathFunction, NumberType} from './ir.js';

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

/** Brings a number into a type. The blocks and the JavaScript engine use the same, so they agree. */
export const fit: Readonly<Record<NumberType, (value: number) => number>> = {
  num: (value) => value,
  f32: Math.fround,
  i32: (value) => value | 0,
  u32: (value) => value >>> 0
};

/** Works on 32 bits. Only `right` depends on the type before the result is brought into it. */
export function bitOperation(name: BitOperation, type: 'i32' | 'u32', left: number, right: number): number {
  switch (name) {
    case 'and': return fit[type](left & right);
    case 'or': return fit[type](left | right);
    case 'xor': return fit[type](left ^ right);
    case 'left': return fit[type](left << right);
    case 'right': return type === 'i32' ? left >> right : left >>> right;
  }
}
