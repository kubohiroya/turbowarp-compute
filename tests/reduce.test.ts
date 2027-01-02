import {describe, expect, it} from 'vitest';
import {createJsEngine} from '../src/engine-js.js';
import {createWasmEngine} from '../src/engine-wasm.js';
import {compileWgsl} from '../src/engine-wgsl.js';
import {FOLD, foldItems, foldKernel, type Part} from '../src/fold.js';
import {checkCount, checkReduction} from '../src/reduce.js';
import {item, sizeOf} from './array-programs.js';
import {arg, give, lower, op, save, source, type Node} from './helpers.js';

const made = (params: string[], ...script: Node[]): Part =>
  ({program: lower([source(Object.fromEntries(params.map((name) => [name, 'number']))), save(script)]).program, kinds: []});
const add = made(['sum', 'x'], give(op('add', arg('sum'), arg('x'))));

describe('a fold', () => {
  it('reads the arrays of both functions and the items after them', () => {
    const scaled = {...made(['x'], give(op('multiply', arg('x'), item('a', 0)))), kinds: ['u8' as const], bindings: ['item' as const]};
    const shifted = {...made(['sum', 'x'], give(op('add', op('add', arg('sum'), arg('x')), sizeOf('b', 'length')))), kinds: ['f64' as const]};
    const kernel = foldKernel({make: scaled, combine: shifted, items: 'num', last: true});
    const arrays = [
      {kind: 'u8' as const, numbers: Uint8Array.of(10), rows: 1, columns: 1}, {kind: 'f64' as const, numbers: Float64Array.of(0, 0, 0), rows: 3, columns: 1},
      foldItems('f64', Float64Array.of(1, 2, 3))
    ];
    expect(kernel.arrays).toEqual(['u8', 'f64', 'f64']);
    // 10 + 20 + 3, + 30 + 3, and 1000 + that + 3.
    for (const create of [createJsEngine, createWasmEngine]) {
      expect(create(kernel)({start: 0, count: 1, args: [1000, 3, 0], outer: [], arrays})).toEqual({values: Float64Array.of(1069)});
    }
  });

  it('counts to the last number that 32 bits hold', () => {
    const own = {...made(['i'], give(arg('i'))), bindings: ['item' as const]};
    const largest = made(['sum', 'x'], give(op('add', op('multiply', arg('sum'), 0), arg('x'))));
    const count = 2 ** 32 - 1, last = Math.ceil(count / FOLD) - 1;
    for (const create of [createJsEngine, createWasmEngine]) {
      expect(create(foldKernel({make: own, combine: largest, last: false}))({start: last, count: 1, args: [0, count, last * FOLD], outer: []}))
        .toEqual({values: Float64Array.of(count - 1)});
    }
  });

  it('stops at a result that is no whole number, if it has to be one', () => {
    const half = {...made(['i'], give(op('divide', arg('i'), 2))), bindings: ['item' as const]};
    for (const create of [createJsEngine, createWasmEngine]) {
      const run = (whole: boolean) => create(foldKernel({make: {...half, whole}, combine: add, last: true}))({start: 0, count: 1, args: [0, 3, 0], outer: []});
      expect([run(false), run(true)]).toEqual([{values: Float64Array.of(1.5)}, {fault: 0}]);
    }
  });

  it('takes typed items of an array on a GPU as they are', () => {
    const typed = (items: 'i32' | 'f32' | 'num') => compileWgsl(foldKernel({combine: add, items, last: false}));
    expect(typed('i32')).toContain('bitcast<i32>(compute_data[start0()');
    expect(typed('num')).toContain('read0(place(');
  });
});

describe('the functions of a reduction', () => {
  const two = source({sum: 'number', x: 'number'}, 'two');
  it('have to fit together', () => {
    const {program: number} = made(['x'], give(arg('x'))), {program: truth} = made(['x'], give(op('gt', arg('x'), 1)));
    checkReduction(source({}, 'one'), number, two, add.program);
    expect(() => checkReduction(source({}, 'one'), truth, two, add.program)).toThrow('one returns a boolean, but two takes a number without a type.');
    expect(() => checkReduction(source({}, 'one'), number, two, number)).toThrow('two has to take two arguments, the result so far and a value, not 1.');
    expect(() => checkReduction(source({}, 'one'), truth, two, made(['a', 'b'], give(op('gt', arg('a'), arg('b')))).program)).toThrow('a is a number without a type and the result a boolean');
  });

  it('have to be able to count so far', () => {
    const {program} = made(['i'], give(arg('i')));
    checkCount(two, program, ['item'], 2 ** 32 - 1, false);
    checkCount(two, program, ['item'], 2 ** 24, true);
    expect(() => checkCount(two, program, ['item'], 2 ** 24 + 2, true)).toThrow('Give it the type uint32');
  });
});
