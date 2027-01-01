import type {PlainArray, Shape} from '@kubohiroya/turbowarp-arrays/port';
import type {NumberBuffer} from './buffers.js';
import {ComputeError} from './errors.js';
import type {ArrayKind} from './ir.js';
import type {ArraySource} from './lower.js';

/** An array that functions read, as it was when the task started. */
export interface ReadArray {
  readonly kind: ArrayKind;
  readonly numbers: PlainArray;
  readonly rows: number;
  readonly columns: number;
}

/** A place is a 32-bit fraction on a GPU, which holds every whole number only up to here. */
const GPU_LENGTH = 2 ** 24;
/** What every WebGPU device can bind at once. */
const GPU_BYTES = 128 * 1024 * 1024;

const KINDS: Readonly<Record<string, ArrayKind>> = {
  Float64Array: 'f64', Float32Array: 'f32', Int32Array: 'i32', Uint32Array: 'u32',
  Int16Array: 'i16', Uint16Array: 'u16', Int8Array: 'i8', Uint8Array: 'u8', Uint8ClampedArray: 'u8'
};

/** Checks an array and copies it, so that later changes do not reach the task. */
export function snapshot({name, table, picture}: ArraySource, {numbers, shape}: Pick<NumberBuffer, 'numbers' | 'shape'>, gpu: boolean, copied?: ReadArray): ReadArray {
  const invalid = (reason: string) => new ComputeError('INVALID_INPUT', `The array ${name} ${reason}`);
  const size = (wanted: Shape) => wanted.join(' x ');
  if (table && shape.length !== 2) throw invalid(`has ${size(shape)} numbers, and so no rows and columns.`);
  if (picture && (shape.length !== 3 || shape[2] !== 4)) throw invalid(`has ${size(shape)} numbers, which is not a picture.`);
  if (copied) return copied;
  const kind = KINDS[Object.prototype.toString.call(numbers).slice(8, -1)]!;
  if (gpu && numbers.length > GPU_LENGTH) throw new ComputeError('LIMIT', `The array ${name} has more than the ${GPU_LENGTH} numbers that WebGPU can count.`);
  // Shorter integers always fit.
  if (['f64', 'f32', 'i32', 'u32'].includes(kind)) {
    const whole = gpu ? GPU_LENGTH : Infinity;
    for (let index = 0; index < numbers.length; index++) {
      const value = numbers[index]!;
      if (!Number.isFinite(value)) throw invalid(`holds ${value} at ${index} (from 0), which is not a finite number.`);
      if (gpu && (Number.isInteger(value) ? Math.abs(value) > whole : !Number.isFinite(Math.fround(value)))) {
        throw invalid(`holds ${value} at ${index} (from 0). WebGPU works with 32-bit numbers, which hold whole numbers only up to ${GPU_LENGTH}.`);
      }
    }
  }
  return {kind, numbers: numbers.slice() as PlainArray, rows: shape[0]!, columns: shape[1] ?? 1};
}

/** Gives each array its address. Functions of two sprites can read the same one, which is there only once then. */
export function layOut(arrays: readonly ReadArray[], sizeOf: (array: ReadArray) => number): {addresses: number[]; size: number} {
  const known = new Map<PlainArray, number>();
  let size = 0;
  const addresses = arrays.map((array) => {
    const found = known.get(array.numbers);
    if (found !== undefined) return found;
    const address = size;
    known.set(array.numbers, address);
    size += sizeOf(array);
    return address;
  });
  return {addresses, size};
}

export function checkGpuBytes(arrays: readonly ReadArray[]): void {
  const bytes = layOut(arrays, gpuWords).size * 4;
  if (bytes > GPU_BYTES) throw new ComputeError('LIMIT', `The arrays that the function reads take ${bytes} bytes, more than the ${GPU_BYTES} for WebGPU.`);
}

/** How many numbers of an array share 32 bits on a GPU. */
export const perWord = (kind: ArrayKind): 1 | 2 | 4 => (kind === 'u8' || kind === 'i8' ? 4 : kind === 'u16' || kind === 'i16' ? 2 : 1);
export const gpuWords = ({kind, numbers}: ReadArray): number => Math.ceil(numbers.length / perWord(kind));
