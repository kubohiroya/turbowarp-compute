import {describe, expect, it} from 'vitest';
import {createJsEngine} from '../src/engine-js.js';
import {createWasmEngine} from '../src/engine-wasm.js';
import {MATH_FUNCTIONS, typeOf, type Expression, type FunctionBody, type NumberType, type Program, type Statement} from '../src/ir.js';
import type {Kernel, RangeResult} from '../src/kernel.js';
import {scratchMod} from '../src/scratch-math.js';
import {typedPrograms} from './typed-programs.js';
import {lower, mandelbrot, mandelbrotSource, save} from './helpers.js';

const num = (name: string) => ({name, type: 'num' as const});
const item: Expression = {op: 'param', index: 0, type: 'num'};
const other: Expression = {op: 'param', index: 1, type: 'num'};
const constant = (value: number): Expression => ({op: 'const', value});
const returning = (value: Expression): Program =>
  ({version: 2, functions: [], outer: 0, params: [num('a'), num('b')], locals: [], result: typeOf(value), body: [{op: 'return', value}]});

function both(kernel: Kernel, items: number[], args: number[], outer: number[] = []): RangeResult {
  const range = () => ({start: 0, count: items.length, items: Float64Array.from(items), args, outer});
  const js = createJsEngine(kernel)(range());
  const wasm = createWasmEngine(kernel)(range());
  if ('values' in js && 'values' in wasm) {
    // Bytes, so that 0 and -0 differ.
    expect(new Uint8Array(wasm.values.buffer)).toEqual(new Uint8Array(js.values.buffer));
  } else expect(wasm).toEqual(js);
  return js;
}
const values = (result: RangeResult) => ('values' in result ? [...result.values] : result);

describe('JavaScript and WebAssembly give the same bits', () => {
  const samples = [0, -0, 0.1, -0.1, 0.5, -0.5, 0.49999999999999994, 1.5, 2.5, -2.5, 3, -7, 90, -90, 270, 1e-300, 2 ** 52 + 1, 2 ** 53, 1e300, -1e300];

  it('in arithmetic and comparisons', () => {
    for (const op of ['add', 'subtract', 'multiply', 'divide', 'mod', 'lt', 'gt', 'equals'] as const) {
      for (const right of samples) {
        for (const left of samples) both({program: returning({op, left: item, right: other}), bindings: ['item', {arg: 0}]}, [left], [right]);
      }
    }
  });

  it('in every math block', () => {
    for (const name of MATH_FUNCTIONS) {
      for (const sample of samples) both({program: returning({op: 'math', name, value: item}), bindings: ['item', 'index']}, [sample], []);
    }
  });

  it('in random programs', () => {
    let seed = 20261229;
    const random = (below: number) => {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      return (seed >>> 8) % below;
    };
    const pick = <T>(list: readonly T[]) => list[random(list.length)]!;
    const number = (depth: number): Expression => {
      if (depth === 0 || random(4) === 0) {
        return pick<Expression>([item, other, constant(pick(samples)), {op: 'local', index: random(3), type: 'num'}, {op: 'outer', index: random(2)}]);
      }
      if (random(5) === 0) return {op: 'math', name: pick(MATH_FUNCTIONS), value: number(depth - 1)};
      if (random(8) === 0) return {op: 'number', value: bool(depth - 1)};
      if (random(10) === 0) {
        const args = [0, 1].map((): Expression => ({op: 'checked', whole: false, value: number(depth - 1)}));
        return {op: 'call', index: random(callable), type: 'num', args};
      }
      return {op: pick(['add', 'subtract', 'multiply', 'divide', 'mod'] as const), left: number(depth - 1), right: number(depth - 1)};
    };
    const bool = (depth: number): Expression => {
      if (depth > 0 && random(3) === 0) return {op: pick(['and', 'or'] as const), left: bool(depth - 1), right: bool(depth - 1)};
      if (depth > 0 && random(4) === 0) return {op: 'not', value: bool(depth - 1)};
      if (random(8) === 0) return pick<Expression>([{op: 'true'}, {op: 'false'}, {op: 'local', index: 3, type: 'bool'}]);
      return {op: pick(['lt', 'gt', 'equals'] as const), left: number(depth), right: number(depth)};
    };
    const stack = (depth: number): Statement[] => Array.from({length: 1 + random(3)}, (): Statement => {
      const kind = random(depth > 0 ? 7 : 3);
      if (kind < 2) return {op: 'set', index: random(3), value: number(2)};
      if (kind === 2) return {op: 'set', index: 3, value: bool(1)};
      if (kind < 5) return {op: 'if', condition: bool(1), then: stack(depth - 1), otherwise: random(2) ? stack(depth - 1) : []};
      if (kind === 5) return {op: 'repeat', times: constant(pick([0, 1, 2.4, 2.5, 3, -1])), body: stack(depth - 1)};
      return {op: 'if', condition: bool(1), then: [{op: 'return', value: number(1)}], otherwise: []};
    });
    let callable = 0;
    let usable = 0;
    for (let round = 0; round < 1500; round++) {
      const made = (depth: number) => ({
        params: [num('a'), num('b')], locals: ['num', 'num', 'num', 'bool'] as const, result: 'num' as const,
        body: [...stack(depth), {op: 'return' as const, value: number(depth)}]
      });
      // The second function may call the first, and the program both.
      const functions: FunctionBody[] = [returning({op: 'subtract', left: item, right: other})];
      callable = 1;
      functions.push(made(1));
      callable = 2;
      const program: Program = {version: 2, functions, outer: 2, ...made(2)};
      for (const sample of [pick(samples), random(20) - 10]) {
        if ('values' in both({program, bindings: ['item', {arg: 0}]}, [sample], [random(9) - 4], [random(5), 0.5])) usable++;
      }
    }
    // Most samples must get through, or the comparison would mean little.
    expect(usable).toBeGreaterThan(1500);
  });

  it('in random programs with declared types', () => {
    let usable = 0;
    for (const program of typedPrograms(1500, ['i32', 'u32', 'f32'])) {
      for (const [first, ...rest] of [[7, 3, 0.5], [-2147483648, 4294967295, -1e10], [0, 0, 0]] as const) {
        const values = both({program, bindings: ['item', {arg: 0}, {arg: 1}]}, [first], rest);
        if ('values' in values) usable++;
      }
    }
    expect(usable).toBeGreaterThan(2000);
  });

  it('in a real function, whatever range it is asked for', () => {
    const kernel: Kernel = {
      program: lower([mandelbrotSource, save(mandelbrot)]).program, bindings: ['item', {arg: 0}, {arg: 1}, {arg: 2}]
    };
    const wasm = createWasmEngine(kernel), js = createJsEngine(kernel);
    const args = [240, 180, 128];
    for (const [start, count] of [[0, 1], [20000, 23200], [43199, 1], [100, 3]] as const) {
      expect(wasm({start, count, args, outer: []})).toEqual(js({start, count, args, outer: []}));
    }
  });
});

describe('numbers as in Scratch', () => {
  const run = (value: Expression, items: number[], args: number[] = [0]) => values(both({program: returning(value), bindings: ['item', {arg: 0}]}, items, args));

  it('gives mod the sign of the divisor and rounds halves up', () => {
    expect([scratchMod(-1, 5), scratchMod(1, -5), scratchMod(5.5, 2)]).toEqual([4, -4, 1.5]);
    expect(run({op: 'math', name: 'round', value: item}, [2.5, -2.5, 0.49999999999999994])).toEqual([3, -2, 0]);
  });

  it('counts a result that is not a number as 0 in further arithmetic', () => {
    const nan: Expression = {op: 'divide', left: item, right: constant(0)};
    expect(run({op: 'add', left: nan, right: constant(5)}, [0])).toEqual([5]);
  });

  it('stops at the item whose value cannot be used', () => {
    const divided: Expression = {op: 'divide', left: constant(1), right: item};
    expect(run(divided, [2, 1, 0, 4])).toEqual({fault: 2, why: 'number'});
    const root: Expression = {op: 'math', name: 'sqrt', value: item};
    expect(run({op: 'lt', left: root, right: constant(1)}, [4, -1])).toEqual({fault: 1, why: 'number'});
    // Even in the half of a condition that does not matter.
    expect(run({op: 'or', left: {op: 'true'}, right: {op: 'lt', left: root, right: constant(1)}}, [-1])).toEqual({fault: 0, why: 'number'});
  });

  it('stops where a called function would refuse its argument', () => {
    const half: Expression = {op: 'divide', left: item, right: constant(2)};
    expect(run({op: 'checked', whole: true, value: half}, [4, 3])).toEqual({fault: 1, why: 'number'});
    expect(run({op: 'checked', whole: false, value: half}, [4, 3])).toEqual([2, 1.5]);
    expect(run({op: 'checked', whole: false, value: {op: 'divide', left: item, right: constant(0)}}, [1])).toEqual({fault: 0, why: 'number'});
  });

  it('wraps integers around and rounds f32', () => {
    const typed = (type: NumberType, value: Expression, items: number[], arg: number) => values(both(
      {program: {...returning(value), params: [{name: 'a', type}, {name: 'b', type}], result: typeOf(value)}, bindings: ['item', {arg: 0}]}, items, [arg]));
    const a = (type: NumberType): Expression => ({op: 'param', index: 0, type}), b = (type: NumberType): Expression => ({op: 'param', index: 1, type});
    const of = (op: 'add' | 'multiply' | 'mod', type: NumberType): Expression => ({op, type, left: a(type), right: b(type)});
    expect(typed('i32', of('add', 'i32'), [2147483647], 1)).toEqual([-2147483648]);
    expect(typed('u32', of('add', 'u32'), [4294967295], 2)).toEqual([1]);
    expect(typed('i32', of('multiply', 'i32'), [1103515245], 1103515245)).toEqual([Math.imul(1103515245, 1103515245)]);
    expect(typed('i32', of('mod', 'i32'), [-7, 7, -8], 4)).toEqual([1, 3, 0]);
    expect(typed('i32', of('mod', 'i32'), [1], 0)).toEqual({fault: 0, why: 'number'});
    expect(typed('f32', of('add', 'f32'), [Math.fround(0.1)], Math.fround(0.2))).toEqual([Math.fround(Math.fround(0.1) + Math.fround(0.2))]);
    const into = (type: NumberType): Expression => ({op: 'convert', type, value: a('num')});
    expect(typed('num', into('i32'), [3.9, -3.9, 2147483648, 4294967298.5], 0)).toEqual([3, -3, -2147483648, 2]);
    expect(typed('num', into('u32'), [-1, 4294967296.5], 0)).toEqual([4294967295, 0]);
    const shift = (type: 'i32' | 'u32'): Expression => ({op: 'bits', name: 'right', type, left: a(type), right: b(type)});
    expect(typed('i32', shift('i32'), [-8], 33)).toEqual([-4]);
    expect(typed('u32', shift('u32'), [4294967288], 1)).toEqual([2147483644]);
  });

  it('passes booleans in and out', () => {
    const program: Program = {
      version: 2, functions: [], outer: 0, params: [{name: 'on', type: 'bool'}, num('n')], locals: [], result: 'bool',
      body: [{op: 'return', value: {op: 'and', left: {op: 'param', index: 0, type: 'bool'}, right: {op: 'gt', left: {op: 'param', index: 1, type: 'num'}, right: constant(0)}}}]
    };
    expect(values(both({program, bindings: ['item', 'index']}, [1, 1, 0, 1], []))).toEqual([0, 1, 0, 1]);
  });
});
