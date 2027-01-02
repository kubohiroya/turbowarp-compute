import {FOLD, type Part} from '../src/fold.js';
import type {Program, ValueType} from '../src/ir.js';
import type {Binding} from '../src/kernel.js';
import type {Reduction} from '../src/reduce.js';
import {createJsEngine} from '../src/engine-js.js';
import {arg, bits, give, into, lower, op, save, source, variable, when, type Node} from './helpers.js';

const FORMATS: Record<string, unknown> = {num: {type: 'number'}, f32: {type: 'number', format: 'float'}, i32: {type: 'integer', format: 'int32'}, u32: {type: 'integer', format: 'uint32'}, bool: {type: 'boolean'}};
const program = (params: Record<string, ValueType>, ...script: Node[]): Program => {
  const made = source({});
  return lower([{...made, parameters: {type: 'object', properties: Object.fromEntries(Object.entries(params).map(([name, type]) => [name, FORMATS[type]]))}}, save(script)]).program;
};
const combine = (type: ValueType, ...script: Node[]) => program({sum: type, x: type}, ...script);
const largest = (type: ValueType) => combine(type, when(op('gt', arg('x'), arg('sum')), [give(arg('x'))], [give(arg('sum'))]));
const add = (type: ValueType) => combine(type, give(op('add', arg('sum'), arg('x'))));

interface Made {make: Program; bindings: readonly Binding[]; args?: number[]; combine: Program; itemType: ValueType; initial: number; outer?: number[]; item?: (index: number) => number; near?: number}
/** Reductions that every engine has to do in the same way. */
export const reductions = {
  /** Fractions, where the order of the additions shows in the last digits. */
  pi: {make: program({i: 'num', n: 'num'}, give(op('divide', op('divide', 4, op('add', 1, op('multiply', op('divide', op('add', arg('i'), 0.5), arg('n')), op('divide', op('add', arg('i'), 0.5), arg('n'))))), arg('n')))),
    bindings: ['item', {arg: 0}], args: [1000], combine: add('num'), itemType: 'num', initial: 0.25, near: 1e-4},
  /** Integers that wrap around. */
  hash: {make: program({i: 'u32'}, give(into(op('multiply', bits(arg('i'), 'XOR', into(40503, 'u32'), 'u32'), into(65537, 'u32')), 'u32'))),
    bindings: ['item'], combine: add('u32'), itemType: 'u32', initial: 7},
  /** Items that 32 bits of a fraction do not hold, with their numbers. */
  exact: {make: program({x: 'i32', at: 'i32'}, give(op('subtract', arg('x'), arg('at')))), bindings: ['item', 'index'], combine: largest('i32'), itemType: 'i32',
    initial: -2_147_483_648, item: (index) => 2_000_000_001 - (index * 7919) % 1_000_003},
  /** Two functions that read variables, of which each has its own. */
  variables: {make: program({x: 'num'}, give(op('multiply', arg('x'), variable('speed')))), bindings: ['item'], outer: [3, 1000], itemType: 'num', initial: 5,
    combine: combine('num', when(op('gt', op('add', arg('x'), arg('sum')), variable('limit')), [give(variable('limit'))], [give(op('add', arg('x'), arg('sum')))])), item: (index) => index % 5},
  small: {make: program({x: 'f32'}, give(op('multiply', arg('x'), into(0.5, 'f32')))), bindings: ['item'], combine: largest('f32'), itemType: 'f32', initial: 0, item: (index) => Math.fround(Math.abs(Math.sin(index) * 9))},
  booleans: {make: program({x: 'bool'}, give(op('not', arg('x')))), bindings: ['item'], combine: combine('bool', give(op('or', arg('sum'), arg('x')))), itemType: 'bool', initial: 0, item: (index) => Number(index !== 300)}
} satisfies Record<string, Made>;
export type ReductionName = keyof typeof reductions;

export function reduction(name: ReductionName, count: number, engine: Reduction['engine'], timeoutMs = 30_000): Reduction {
  const {make, bindings, args = [], combine: joined, itemType, initial, outer = [], item}: Made = reductions[name];
  const part = (made: Program, from: number): Omit<Part, 'kinds'> & {outer: number[]; arrays: []} => ({program: made, outer: outer.slice(from, from + made.outer), arrays: []});
  return {
    make: {...part(make, 0), bindings, args, itemType}, combine: part(joined, make.outer), initial, engine, timeoutMs,
    input: item ? {items: Float64Array.from({length: count}, (_, index) => item(index))} : {count}
  };
}

/** The same with a plain loop around single functions. */
export function plainReduction({make, combine: {program: joined, outer}, initial, input}: Reduction): number {
  const items = 'items' in input ? input.items : undefined, count = 'items' in input ? input.items.length : input.count;
  const made = createJsEngine({program: make.program, bindings: make.bindings})({start: 0, count, args: make.args, outer: make.outer, ...(items ? {items} : {})});
  const join = createJsEngine({program: joined, bindings: [{arg: 0}, {arg: 1}]});
  const two = (a: number, b: number) => (join({start: 0, count: 1, args: [a, b], outer}) as {values: Float64Array}).values[0]!;
  let values = [...(made as {values: Float64Array}).values];
  if (!values.length) return initial;
  do values = Array.from({length: Math.ceil(values.length / FOLD)}, (_, part) => values.slice(part * FOLD, (part + 1) * FOLD).reduce(two));
  while (values.length > 1);
  return two(initial, values[0]!);
}
