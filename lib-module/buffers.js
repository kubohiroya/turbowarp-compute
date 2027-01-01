import { ComputeError } from './errors.js';
import { isInteger } from './ir.js';
import { fit } from './scratch-math.js';
/** Numbers in one buffer, and in all of them together. */
export const MAX_BUFFER = 1048576;
export const MAX_BUFFERED = 16 * MAX_BUFFER;
const ARRAYS = { num: Float64Array, f32: Float32Array, i32: Int32Array, u32: Uint32Array, bool: Uint8Array };
/**
 * Numbers kept by name, outside the lists of the project, so that many of them never become text. They are in the table
 * of TurboWarp-Arrays. But nobody else gets their references, so that only these blocks change them.
 */
export class Buffers {
    constructor(arrays) {
        this.arrays = arrays;
        this.all = new Map();
    }
    get(name) {
        const entry = this.all.get(name);
        if (!entry)
            return undefined;
        const { array, shape } = this.arrays.read(entry.ref);
        return { type: entry.type, numbers: array, shape };
    }
    /** What an array of TurboWarp-Arrays holds now. */
    given(value) {
        const { array, shape } = this.arrays.read(this.arrays.parse(value));
        if (array instanceof BigInt64Array || array instanceof BigUint64Array) {
            throw new ComputeError('INVALID_INPUT', 'Integers of 64 bits cannot be computed with.');
        }
        return { type: array instanceof Int32Array ? 'i32' : array instanceof Uint32Array ? 'u32' : undefined, numbers: array, shape };
    }
    /** Copies the numbers, which have to fit into the type. */
    set(name, type, numbers, shape) {
        if (numbers.length > MAX_BUFFER)
            throw new ComputeError('LIMIT', `${numbers.length} numbers are more than the ${MAX_BUFFER} a buffer can take.`);
        let others = 0;
        for (const [other, { length }] of this.all)
            if (other !== name)
                others += length;
        if (others + numbers.length > MAX_BUFFERED) {
            throw new ComputeError('LIMIT', `All buffers together can take ${MAX_BUFFERED} numbers. Delete some of them.`);
        }
        // The old numbers stay if there is no room for the new ones.
        const ref = this.arrays.adopt(ARRAYS[type].from(numbers), { shape, keep: 'project' });
        this.delete(name);
        this.all.set(name, { type, ref, length: numbers.length });
    }
    /** A copy for the blocks of TurboWarp-Arrays and other extensions. It ends with the run, as all arrays of blocks do. */
    toArray(name, owner) {
        const buffer = this.get(name);
        if (!buffer)
            throw noBuffer(name);
        return this.arrays.adopt(buffer.numbers.slice(), { shape: buffer.shape, owner });
    }
    /** Counted from 0. Empty text where there is nothing, as for a list. */
    item(name, index) {
        const buffer = this.get(name);
        const value = buffer?.numbers[index];
        if (value === undefined)
            return '';
        return buffer.type === 'bool' ? value === 1 : value;
    }
    replace(name, index, value) {
        const entry = this.all.get(name);
        if (!entry)
            return;
        const numbers = this.arrays.edit(entry.ref).array;
        if (numbers[index] === undefined)
            return;
        const { type } = entry;
        const fitting = type === 'bool' ? Number(value !== 0) : fit[type](value);
        if (!isInteger(type) && !Number.isFinite(fitting))
            throw new ComputeError('INVALID_INPUT', `${value} does not fit into the buffer ${name}.`);
        numbers[index] = fitting;
    }
    length(name) {
        return this.all.get(name)?.length ?? 0;
    }
    delete(name) {
        const entry = this.all.get(name);
        if (entry)
            this.arrays.release(entry.ref);
        this.all.delete(name);
    }
    clear() {
        for (const name of [...this.all.keys()])
            this.delete(name);
    }
}
export const noBuffer = (name) => new ComputeError('INVALID_INPUT', `There is no buffer ${name}.`);
