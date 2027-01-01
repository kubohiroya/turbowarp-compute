import {describe, expect, it} from 'vitest';
import {createJsEngine} from '../src/engine-js.js';
import {createWasmEngine} from '../src/engine-wasm.js';
import type {Program} from '../src/ir.js';
import {snapshot, type ReadArray} from '../src/read-arrays.js';
import {arrayPrograms, bufferItem, cell, item, pixel} from './array-programs.js';
import {arg, give, lower, op, save, source, variable} from './helpers.js';

const one = {...source({i: 'number'})};
const reading = (value: Parameters<typeof give>[0]) => lower([one, save([give(value)])]);
const both = (program: Program, arrays: ReadArray[], items: number[]) => [createJsEngine, createWasmEngine].map((create) => {
  const result = create({program, bindings: ['item'], arrays: arrays.map(({kind}) => kind)})({start: 0, count: items.length, items: Float64Array.from(items), args: [], outer: [], arrays});
  return 'values' in result ? [...result.values] : result;
});

describe('functions that read arrays', () => {
  it.each(Object.keys(arrayPrograms) as (keyof typeof arrayPrograms)[])('%s is the same in JavaScript and WebAssembly', (name) => {
    const made = arrayPrograms[name];
    const arrays = made.arrays(17).slice(0, made.lowered.arrays.length);
    const range = {start: 0, count: made.count(17), args: made.args, outer: [], arrays};
    const [js, wasm] = [createJsEngine, createWasmEngine].map((create) => create(made.kernel(arrays))(range));
    expect(js).toHaveProperty('values');
    expect(wasm).toEqual(js);
  });

  it('give the right numbers', () => {
    const {product, unhappy} = arrayPrograms;
    const table = (numbers: number[], columns: number): ReadArray => ({kind: 'f64', numbers: Float64Array.from(numbers), rows: numbers.length / columns, columns});
    const arrays = [table([1, 2, 3, 4, 5, 6], 3), table([1, 0, 0, 1, 2, 2], 2)];
    const order = product.lowered.arrays.map(({name}) => arrays['ab'.indexOf(name)]!);
    expect(createWasmEngine(product.kernel(order))({start: 0, count: 4, args: [], outer: [], arrays: order})).toEqual({values: Float64Array.of(7, 8, 16, 17)});
    const places = table([1, 1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4);
    const town = [places, places];
    // The 2 has one neighbour across the edge, of the other kind. The first 1 has one of each, which is just enough.
    expect(createWasmEngine(unhappy.kernel(town))({start: 0, count: 4, args: [0.5], outer: [], arrays: town})).toEqual({values: Float64Array.of(0, 0, 0, 1)});
  });

  it('read every kind of number', () => {
    const {program} = reading(item('a', arg('i')));
    for (const [kind, numbers] of Object.entries({
      f64: Float64Array.of(0.1, -1e300, 3), f32: Float32Array.of(0.5, -2, 3), i32: Int32Array.of(-(2 ** 31), 7, -1), u32: Uint32Array.of(2 ** 32 - 1, 0, 9),
      i16: Int16Array.of(-32768, 5, -1), u16: Uint16Array.of(65535, 1, 2), i8: Int8Array.of(-128, 127, -1), u8: Uint8Array.of(255, 0, 128)
    })) {
      const array = {kind, numbers, rows: 3, columns: 1} as ReadArray;
      for (const found of both(program, [array], [2, 0, 1])) expect(found).toEqual([numbers[2], numbers[0], numbers[1]]);
    }
  });

  it('stop at a place that is not there, and tell it from a wrong number', () => {
    const {program} = reading(item('a', arg('i')));
    const array: ReadArray = {kind: 'u8', numbers: Uint8Array.of(1, 2, 3), rows: 3, columns: 1};
    for (const wrong of [3, -1, 0.5, 1e300, -1e300]) {
      for (const found of both(program, [array], [0, 2, wrong, 9])) expect(found).toEqual({fault: 2, outside: true});
    }
    const table: ReadArray = {kind: 'u8', numbers: Uint8Array.of(1, 2, 3, 4), rows: 2, columns: 2};
    // Not the first number of the next row.
    for (const found of both(reading(cell('a', 0, arg('i'))).program, [table], [0, 2])) expect(found).toEqual({fault: 1, outside: true});
    const faulty = reading(op('divide', item('a', arg('i')), 0)).program;
    for (const found of both(faulty, [array], [0])) expect(found).toEqual({fault: 0});
  });

  it('take other arrays in the next task, and nested places', () => {
    const {program} = reading(item('a', item('a', arg('i'))));
    const kernel = {program, bindings: ['item' as const], arrays: ['u8' as const]};
    const run = createWasmEngine(kernel);
    for (const numbers of [Uint8Array.of(2, 0, 1), Uint8Array.from({length: 200_000}, (_, index) => index % 7)]) {
      const range = {start: 0, count: 3, args: [], outer: [], arrays: [{kind: 'u8' as const, numbers, rows: numbers.length, columns: 1}]};
      expect(run(range)).toEqual(createJsEngine(kernel)(range));
    }
  });

  it('name each array once, and the variable or buffer behind it', () => {
    const {arrays, outer} = reading(op('add', op('add', item('a', 1), cell('a', 0, 0)), op('add', bufferItem('a', 2), variable('a'))));
    expect(arrays).toEqual([
      {name: 'a', variable: {targetId: 'sprite0', id: 'a-id', name: 'a'}, table: true, picture: false}, {name: 'a', table: false, picture: false}
    ]);
    expect(outer).toHaveLength(1);
    expect(reading(pixel('p', 1, 2, 'opacity')).arrays[0]).toMatchObject({picture: true});
    expect(() => reading({opcode: 'kubohiroyaarrays_item', inputs: {ARRAY: '', INDEX: 1}})).toThrow('must be given as a variable');
  });
});

describe('arrays at the start of a task', () => {
  const wanted = {name: 'a', table: false, picture: false};
  it('are copied and checked', () => {
    const numbers = Float64Array.of(1, 2);
    const taken = snapshot(wanted, {numbers, shape: [2]}, false);
    numbers[0] = 9;
    expect(taken).toEqual({kind: 'f64', numbers: Float64Array.of(1, 2), rows: 2, columns: 1});
    expect(() => snapshot(wanted, {numbers: Float64Array.of(1, NaN), shape: [2]}, false)).toThrow('NaN at 1');
    expect(() => snapshot({...wanted, table: true}, {numbers, shape: [2]}, false)).toThrow('no rows and columns');
    expect(() => snapshot({...wanted, picture: true}, {numbers, shape: [1, 2]}, false)).toThrow('not a picture');
    const large = {numbers: Uint32Array.of(2 ** 24 + 1), shape: [1]};
    expect(snapshot(wanted, large, false).numbers[0]).toBe(2 ** 24 + 1);
    expect(() => snapshot(wanted, large, true)).toThrow('32-bit');
  });
});
