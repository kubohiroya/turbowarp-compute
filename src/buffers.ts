import type {ArrayRef, ArraysPort, PlainArray, Shape} from '@kubohiroya/turbowarp-arrays/port';
import {ComputeError} from './errors.js';
import {isInteger, type ValueType} from './ir.js';
import {fit} from './scratch-math.js';

/** Numbers in one buffer. Up to here WebGPU can tell the places apart. TurboWarp-Arrays limits all arrays together. */
export const MAX_BUFFER = 2 ** 24;

const ARRAYS = {num: Float64Array, f32: Float32Array, i32: Int32Array, u32: Uint32Array, bool: Uint8Array} as const;
export interface NumberBuffer {
  /** Undefined for a type that only TurboWarp-Arrays has, and for fractions from there, which may be infinite. */
  readonly type: ValueType | undefined;
  readonly numbers: PlainArray;
  readonly shape: Shape;
}
interface Entry {
  readonly type: ValueType;
  readonly ref: ArrayRef;
  readonly length: number;
}

/**
 * Numbers kept by name, outside the lists of the project, so that many of them never become text. They are in the table
 * of TurboWarp-Arrays. But nobody else gets their references, so that only these blocks change them.
 */
export class Buffers {
  private readonly all = new Map<string, Entry>();

  public constructor(private readonly arrays: ArraysPort) {}

  public get(name: string): NumberBuffer | undefined {
    const entry = this.all.get(name);
    if (!entry) return undefined;
    const {array, shape} = this.arrays.read(entry.ref);
    return {type: entry.type, numbers: array as PlainArray, shape};
  }

  /** What an array of TurboWarp-Arrays holds now. */
  public given(value: unknown): NumberBuffer {
    const {array, shape} = this.arrays.read(this.arrays.parse(value));
    if (array instanceof BigInt64Array || array instanceof BigUint64Array) {
      throw new ComputeError('INVALID_INPUT', 'Integers of 64 bits cannot be computed with.');
    }
    return {type: array instanceof Int32Array ? 'i32' : array instanceof Uint32Array ? 'u32' : undefined, numbers: array, shape};
  }

  /** Copies the numbers, which have to fit into the type. */
  public set(name: string, type: ValueType, numbers: ArrayLike<number>, shape?: Shape): void {
    if (numbers.length > MAX_BUFFER) throw new ComputeError('LIMIT', `${numbers.length} numbers are more than the ${MAX_BUFFER} a buffer can take.`);
    const made = new ARRAYS[type](numbers);
    const old = this.all.get(name);
    const before = old && this.arrays.read(old.ref);
    // The old numbers do not count against the new ones, but they stay if there is no room even so.
    this.delete(name);
    try {
      this.all.set(name, {type, ref: this.arrays.adopt(made, {shape, keep: 'project'}), length: made.length});
    } catch (error) {
      if (before) this.all.set(name, {...old, ref: this.arrays.adopt(before.array, {shape: before.shape, keep: 'project'})});
      throw error;
    }
  }

  /** A copy for the blocks of TurboWarp-Arrays and other extensions. It ends with the run, as all arrays of blocks do. */
  public toArray(name: string, owner: string): ArrayRef {
    const buffer = this.get(name);
    if (!buffer) throw noBuffer(name);
    return this.arrays.adopt(buffer.numbers.slice() as PlainArray, {shape: buffer.shape, owner});
  }

  /** Counted from 0. Empty text where there is nothing, as for a list. */
  public item(name: string, index: number): number | boolean | '' {
    const buffer = this.get(name);
    const value = buffer?.numbers[index];
    if (value === undefined) return '';
    return buffer!.type === 'bool' ? value === 1 : value;
  }

  public replace(name: string, index: number, value: number): void {
    const entry = this.all.get(name);
    if (!entry) return;
    const numbers = this.arrays.edit(entry.ref).array as PlainArray;
    if (numbers[index] === undefined) return;
    const {type} = entry;
    const fitting = type === 'bool' ? Number(value !== 0) : fit[type](value);
    if (!isInteger(type) && !Number.isFinite(fitting)) throw new ComputeError('INVALID_INPUT', `${value} does not fit into the buffer ${name}.`);
    numbers[index] = fitting;
  }

  public length(name: string): number {
    return this.all.get(name)?.length ?? 0;
  }

  public delete(name: string): void {
    const entry = this.all.get(name);
    if (entry) this.arrays.release(entry.ref);
    this.all.delete(name);
  }

  public clear(): void {
    for (const name of [...this.all.keys()]) this.delete(name);
  }
}

export const noBuffer = (name: string) => new ComputeError('INVALID_INPUT', `There is no buffer ${name}.`);
