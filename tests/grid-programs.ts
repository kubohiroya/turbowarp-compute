import type {GridRule, GridTask} from '../src/grid.js';
import type {Binding, Kernel} from '../src/kernel.js';
import type {Lowered} from '../src/lower.js';
import {randomNumbers} from './array-programs.js';
import {arg, call, change, get, give, lower, op, repeat, save, set, source, when, type Node} from './helpers.js';

type Value = string | number | Node;
export const neighbor = (right: Value, down: Value): Node => ({opcode: 'kubohiroyacompute_neighbor', inputs: {RIGHT: right, DOWN: down}});

export interface GridProgram {
  lowered: Lowered;
  kernel(rule?: Partial<GridRule>): Kernel;
  /** The same step written without any of this extension. `at` gives a cell by its row and column, over the edge as well. */
  plain(at: (row: number, column: number) => number, row: number, column: number, index: number): number;
  /** One more than the largest cell to begin with. */
  kinds: number;
  /** Is 0 unless given. */
  least?: number;
  args: number[];
}
const make = (lowered: Lowered, bindings: Binding[], grid: GridRule, rest: Omit<GridProgram, 'lowered' | 'kernel'>): GridProgram =>
  ({lowered, ...rest, kernel: (rule) => ({program: lowered.program, bindings, grid: {...grid, ...rule}})});

/** Goes through all cells up to `reach` far, with their distances in `dx` and `dy`. */
const allAround = (reach: number, ...body: Node[]): Node[] => [
  set('dy', -reach), repeat(2 * reach + 1, set('dx', -reach), repeat(2 * reach + 1, ...body, change('dx', 1)), change('dy', 1))
];
const sum = (at: (row: number, column: number) => number, row: number, column: number, reach: number, value: (cell: number, dx: number, dy: number) => number = (cell) => cell) => {
  let total = 0;
  for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) total += value(at(row + dy, column + dx), dx, dy);
  return total;
};

/** Conway's Game of Life. The cell itself is counted too. */
const count = [set('sum', 0), ...allAround(1, change('sum', neighbor(get('dx'), get('dy'))))];
const alive = (own: number, total: number) => Number(total === 3 || (own === 1 && total === 4));
const life = make(lower([source({cell: 'number'}, 'next'), save([
  ...count, when(op('equals', get('sum'), 3), [give(1)]), when(op('equals', get('sum'), 4), [give(arg('cell'))]), give(0)
])]), ['item'], {around: 1, edge: 'wrap'}, {kinds: 2, args: [], plain: (at, row, column) => alive(at(row, column), sum(at, row, column, 1))});
const lifeOfBooleans = make(lower([source({cell: 'boolean'}, 'next'), save([
  ...count, give(op('or', op('equals', get('sum'), 3), op('and', arg('cell'), op('equals', get('sum'), 4))))
])]), ['item'], {around: 1, edge: 'zero'}, {kinds: 2, args: [], plain: life.plain});

/** Integers from far away, in another function, with the number of the cell and an argument. */
const typed = (name: string, params: Record<string, string>) => ({
  ...source({}, name), parameters: {type: 'object', properties: Object.fromEntries(Object.entries(params).map(([key, format]) => [key, format === 'number' ? {type: 'number'} : {type: 'integer', format}]))}
});
const weigh = (dx: number, dy: number) => dx * 3 + dy * 5 + 30;
const far = make(lower([{...typed('far', {cell: 'int32', i: 'int32', by: 'int32'}), returns: {type: 'integer', format: 'int32'}}, save([
  set('sum', 0),
  ...allAround(4, change('sum', call('weighed', {dx: get('dx'), dy: get('dy')}))),
  give({opcode: 'kubohiroyacompute_convertNumber', fields: {TYPE: 'i32'}, inputs: {VALUE: op('mod', op('add', get('sum'), {
    opcode: 'kubohiroyacompute_convertNumber', fields: {TYPE: 'f64'}, inputs: {VALUE: op('add', arg('i'), arg('by'))}
  }), 7)}})
])], [typed('weighed', {dx: 'number', dy: 'number'}), save([
  give(op('multiply', neighbor(arg('dx'), arg('dy')), op('add', op('add', op('multiply', arg('dx'), 3), op('multiply', arg('dy'), 5)), 30)))
])]), ['item', 'index', {arg: 0}], {around: 4, edge: 'wrap'}, {
  kinds: 7, args: [11], plain: (at, row, column, index) => (sum(at, row, column, 4, (cell, dx, dy) => cell * weigh(dx, dy)) + index + 11) % 7
});
// The function asks for no 64 bits; a conversion to f64 does.
delete (far.lowered.program as {double?: boolean}).double;

/** Warmth that spreads, as fractions. */
const heat = make(lower([source({cell: 'number'}, 'heat'), save([
  give(op('add', arg('cell'), op('multiply', 0.2, op('subtract', op('add', op('add', neighbor(1, 0), neighbor(-1, 0)), op('add', neighbor(0, 1), neighbor(0, -1))), op('multiply', 4, neighbor(0, 0))))))
])]), ['item'], {around: 1, edge: 'zero'}, {
  kinds: 100, args: [],
  plain: (at, y, x) => at(y, x) + 0.2 * (((at(y, x + 1) + at(y, x - 1)) + (at(y + 1, x) + at(y - 1, x))) - 4 * at(y, x))
});

/** The larger number wins over the cell to its right, so a row comes to rest when its largest one went around. */
const left: Node = {opcode: 'kubohiroyacompute_convertNumber', fields: {TYPE: 'i32'}, inputs: {VALUE: neighbor(-1, 0)}};
const spread = make(lower([{...typed('spread', {cell: 'int32'}), returns: {type: 'integer', format: 'int32'}}, save([
  when(op('gt', left, arg('cell')), [give(left)]), give(arg('cell'))
])]), ['item'], {around: 1, edge: 'wrap'}, {kinds: 9, least: -4, args: [], plain: (at, y, x) => Math.max(at(y, x), at(y, x - 1))});

export const gridPrograms = {life, lifeOfBooleans, far, heat, spread};

export const gridTask = ({kinds, least = 0, args}: GridProgram, rows: number, columns: number, times: number): GridTask => {
  const random = randomNumbers(rows * 1000 + columns);
  return {rows, columns, times, args, outer: [], items: Float64Array.from({length: rows * columns}, () => least + random(kinds))};
};

/** All steps in plain JavaScript, looking every place up. */
export function plainSteps({plain}: GridProgram, {edge}: GridRule, {rows, columns, times, items}: GridTask): Float64Array {
  let cells = items;
  for (let step = 0; step < times; step++) {
    const now = cells;
    const at = (row: number, column: number) => {
      if (edge === 'zero' && (row < 0 || row >= rows || column < 0 || column >= columns)) return 0;
      return now[(((row % rows) + rows) % rows) * columns + (((column % columns) + columns) % columns)]!;
    };
    cells = cells.map((_, index) => plain(at, Math.floor(index / columns), index % columns, index));
  }
  return cells;
}

/** Step by step in plain JavaScript, until no cell differs from what it was `back` steps ago. */
export function plainSettle(made: GridProgram, rule: GridRule, task: GridTask): {values: Float64Array; steps: number} {
  const states = [task.items as Float64Array];
  for (let steps = 1; steps <= task.times; steps++) {
    const values = plainSteps(made, rule, {...task, times: 1, items: states.at(-1) as Float64Array<ArrayBuffer>});
    const before = states.at(-rule.back!);
    if (before && values.every((value, index) => Math.abs(value - before[index]!) <= (task.within ?? 0))) return {values, steps};
    states.push(values);
    if (states.length > 2) states.shift();
  }
  return {values: states.at(-1)!, steps: task.times};
}
