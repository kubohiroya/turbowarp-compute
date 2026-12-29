import {ComputeError} from './errors.js';
import {isInteger, type ValueType} from './ir.js';
import {fit} from './scratch-math.js';

/** Numbers in one buffer, and in all of them together. */
export const MAX_BUFFER = 1_048_576;
export const MAX_BUFFERED = 16 * MAX_BUFFER;

const ARRAYS = {num: Float64Array, f32: Float32Array, i32: Int32Array, u32: Uint32Array, bool: Uint8Array} as const;
type Numbers = InstanceType<(typeof ARRAYS)[ValueType]>;
export interface NumberBuffer {readonly type: ValueType; readonly numbers: Numbers}

/** Numbers kept by name, outside the lists of the project, so that many of them never become text. */
export class Buffers {
  private readonly all = new Map<string, NumberBuffer>();

  public get(name: string): NumberBuffer | undefined {
    return this.all.get(name);
  }

  /** Copies the numbers, which have to fit into the type. */
  public set(name: string, type: ValueType, numbers: ArrayLike<number>): void {
    if (numbers.length > MAX_BUFFER) throw new ComputeError('LIMIT', `${numbers.length} numbers are more than the ${MAX_BUFFER} a buffer can take.`);
    let others = 0;
    for (const [other, {numbers: {length}}] of this.all) if (other !== name) others += length;
    if (others + numbers.length > MAX_BUFFERED) {
      throw new ComputeError('LIMIT', `All buffers together can take ${MAX_BUFFERED} numbers. Delete some of them.`);
    }
    this.all.set(name, {type, numbers: ARRAYS[type].from(numbers)});
  }

  /** Counted from 0. Empty text where there is nothing, as for a list. */
  public item(name: string, index: number): number | boolean | '' {
    const buffer = this.all.get(name);
    const value = buffer?.numbers[index];
    if (value === undefined) return '';
    return buffer!.type === 'bool' ? value === 1 : value;
  }

  public replace(name: string, index: number, value: number): void {
    const buffer = this.all.get(name);
    if (buffer?.numbers[index] === undefined) return;
    const {type, numbers} = buffer;
    const fitting = type === 'bool' ? Number(value !== 0) : fit[type](value);
    if (!isInteger(type) && !Number.isFinite(fitting)) throw new ComputeError('INVALID_INPUT', `${value} does not fit into the buffer ${name}.`);
    numbers[index] = fitting;
  }

  public delete(name: string): void {
    this.all.delete(name);
  }

  public clear(): void {
    this.all.clear();
  }
}
