import type {FunctionSource} from '../src/function-port.js';
import type {Binding, Kernel} from '../src/kernel.js';
import type {Lowered} from '../src/lower.js';
import type {ReadArray} from '../src/read-arrays.js';
import {arg, call, change, get, give, lower, math, op, repeat, save, set, source, variable, when, type Node} from './helpers.js';

type Value = string | number | Node;
const block = (name: string, inputs: Record<string, Value>, fields: Record<string, string> = {}): Node => ({opcode: `kubohiroyaarrays_${name}`, inputs, fields});
export const item = (array: string, index: Value) => block('item', {ARRAY: variable(array), INDEX: index});
export const cell = (array: string, row: Value, column: Value) => block('at', {ARRAY: variable(array), ROW: row, COLUMN: column});
export const pixel = (array: string, x: Value, y: Value, channel: string) => block('pixel', {PICTURE: variable(array), X: x, Y: y}, {CHANNEL: channel});
export const sizeOf = (array: string, info: string) => block('info', {ARRAY: variable(array)}, {INFO: info});
export const bufferItem = (name: string, index: Value): Node => ({opcode: 'kubohiroyacompute_bufferItem', inputs: {BUFFER: name, INDEX: index}});

export interface ArrayProgram {
  lowered: Lowered;
  kernel(arrays: readonly ReadArray[]): Kernel;
  arrays(size: number): ReadArray[];
  /** Items of the task, each being its own number. */
  count(size: number): number;
  args: number[];
}
const make = (bindings: Binding[], args: number[], lowered: Lowered, arrays: ArrayProgram['arrays'], count: ArrayProgram['count']): ArrayProgram => ({
  lowered, arrays, count, args,
  kernel: (given) => ({program: lowered.program, bindings, arrays: given.map(({kind}) => kind)})
});
const number = (name: string, ...params: string[]): FunctionSource => source(Object.fromEntries(params.map((param) => [param, 'number'])), name);

/** The same numbers on every run. */
export function randomNumbers(seed: number): (below: number) => number {
  return (below) => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return (seed >>> 8) % below;
  };
}
const picture = (size: number): ReadArray => {
  const random = randomNumbers(size);
  return {kind: 'u8', numbers: Uint8ClampedArray.from({length: size * size * 4}, () => random(256)), rows: size, columns: size};
};
const table = (size: number, seed: number): ReadArray => {
  const random = randomNumbers(seed);
  return {kind: 'f64', numbers: Float64Array.from({length: size * size}, () => random(19) - 9), rows: size, columns: size};
};
const floorDivide = (a: Value, b: Value) => math('floor', op('divide', a, b));
/** x, y and the channel of a number of a picture. */
const position = (array: string) => [
  set('pixel', floorDivide(arg('i'), 4)), set('channel', op('mod', arg('i'), 4)),
  set('x', op('mod', get('pixel'), sizeOf(array, 'columns'))), set('y', floorDivide(get('pixel'), sizeOf(array, 'columns')))
];

/** The mean of nine places. Places beyond the edge are left out. */
const blur = make(['item'], [], lower([number('blur', 'i'), save([
  ...position('photo'),
  when(op('equals', get('channel'), 3), [give(item('photo', arg('i')))]),
  set('sum', 0), set('count', 0), set('dy', -1),
  repeat(3, set('dx', -1), repeat(3,
    set('u', op('add', get('x'), get('dx'))), set('v', op('add', get('y'), get('dy'))),
    when(op('not', op('or', op('or', op('lt', get('u'), 0), op('lt', get('v'), 0)),
      op('not', op('and', op('lt', get('u'), sizeOf('photo', 'columns')), op('lt', get('v'), sizeOf('photo', 'rows')))))), [
      change('sum', item('photo', op('add', op('multiply', op('add', op('multiply', get('v'), sizeOf('photo', 'columns')), get('u')), 4), get('channel')))),
      change('count', 1)
    ]),
    change('dx', 1)), change('dy', 1)),
  give(op('round', op('divide', get('sum'), get('count'))))
])]), (size) => [picture(size)], (size) => size * size * 4);

/** Reads the red of the place that a turn brings here, and 0 where there is none. */
const half = op('divide', op('subtract', sizeOf('photo', 'columns'), 1), 2);
const turn = make(['item', {arg: 0}], [30], lower([number('turn', 'i', 'angle'), save([
  set('x', op('subtract', op('mod', arg('i'), sizeOf('photo', 'columns')), half)),
  set('y', op('subtract', floorDivide(arg('i'), sizeOf('photo', 'columns')), half)),
  set('u', op('round', op('add', half, op('add', op('multiply', get('x'), math('cos', arg('angle'))), op('multiply', get('y'), math('sin', arg('angle'))))))),
  set('v', op('round', op('add', half, op('subtract', op('multiply', get('y'), math('cos', arg('angle'))), op('multiply', get('x'), math('sin', arg('angle'))))))),
  when(op('or', op('or', op('lt', get('u'), 0), op('lt', get('v'), 0)),
    op('or', op('gt', op('add', get('u'), 1), sizeOf('photo', 'columns')), op('gt', op('add', get('v'), 1), sizeOf('photo', 'rows')))), [give(0)]),
  give(pixel('photo', get('u'), get('v'), 'red'))
])]), (size) => [picture(size)], (size) => size * size);

const product = make(['item'], [], lower([number('product', 'i'), save([
  set('row', floorDivide(arg('i'), sizeOf('b', 'columns'))), set('column', op('mod', arg('i'), sizeOf('b', 'columns'))),
  set('k', 0), set('sum', 0),
  repeat(sizeOf('a', 'columns'),
    change('sum', op('multiply', cell('a', get('row'), get('k')), cell('b', get('k'), get('column')))), change('k', 1)),
  give(get('sum'))
])]), (size) => [table(size, 1), table(size, 2)], (size) => size * size);

/**
 * Schelling's model of segregation: 1 where somebody has too few neighbours of the same kind. Opposite edges meet.
 * After https://github.com/kubohiroya/webgpu-react-bitmap-viewport (MIT).
 */
const unhappyFunctions: Parameters<typeof lower> = [[number('unhappy', 'i', 'tolerance'), save([
  set('x', op('mod', arg('i'), sizeOf('town', 'columns'))), set('y', floorDivide(arg('i'), sizeOf('town', 'columns'))),
  set('kind', cell('town', get('y'), get('x'))),
  when(op('equals', get('kind'), 0), [give(0)]),
  // Everybody is among their own neighbours here, and so is taken away at the end.
  set('same', -1), set('all', -1), set('dy', -1),
  repeat(3, set('dx', -1), repeat(3,
    set('other', call('at', {x: op('add', get('x'), get('dx')), y: op('add', get('y'), get('dy'))})),
    change('all', op('gt', get('other'), 0)), change('same', op('equals', get('other'), get('kind'))),
    change('dx', 1)), change('dy', 1)),
  when(op('equals', get('all'), 0), [give(1)]),
  when(op('lt', op('divide', get('same'), get('all')), arg('tolerance')), [give(1)]),
  give(0)
])], [number('at', 'x', 'y'), save([
  give(cell('town', op('mod', arg('y'), sizeOf('town', 'rows')), op('mod', arg('x'), sizeOf('town', 'columns'))))
])]];
const town = (size: number): ReadArray[] => {
  const random = randomNumbers(size);
  const kinds = Uint8Array.from({length: size * size}, () => (random(4) === 0 ? 0 : 1 + random(5)));
  // One for each sprite whose function reads the variable.
  return [0, 1].map(() => ({kind: 'u8', numbers: kinds, rows: size, columns: size}));
};
const unhappy = make(['item', {arg: 0}], [0.55], lower(...unhappyFunctions), town, (size) => size * size);
/** The same as a condition, for collecting. */
export const isUnhappy = make(['item', {arg: 0}], [0.55], lower([number('isUnhappy', 'i', 'tolerance'), save([
  give(op('equals', call('unhappy', {i: arg('i'), tolerance: arg('tolerance')}), 1))
])], ...unhappyFunctions), town, (size) => size * size);

export const arrayPrograms = {blur, turn, product, unhappy};
