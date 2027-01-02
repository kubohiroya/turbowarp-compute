import {describe, expect, it, vi} from 'vitest';
import {firstFault, nextParts} from '../src/engine-gpu-grid.js';
import {createJsGridEngine} from '../src/engine-js.js';
import {createWasmGridEngine} from '../src/engine-wasm.js';
import {compileGridWgsl} from '../src/engine-wgsl.js';
import {checkStep, readGrid, wholeSteps} from '../src/grid-input.js';
import {MAX_AROUND, sometimes, type GridTask} from '../src/grid.js';
import type {Kernel} from '../src/kernel.js';
import {item} from './array-programs.js';
import {gridPrograms, gridTask, neighbor, plainSettle, plainSteps} from './grid-programs.js';
import {arg, give, lower, op, save, source, type Node} from './helpers.js';

const engines = {js: createJsGridEngine, wasm: createWasmGridEngine};
const both = (kernel: Kernel, task: GridTask) => Object.values(engines).map((create) => create(kernel)(task, () => {}));
const reading = (value: Node, around = 1): Kernel =>
  ({program: lower([source({cell: 'number'}), save([give(value)])]).program, bindings: ['item'], grid: {around, edge: 'wrap'}});
const cells = (rows: number, columns: number, times: number, ...items: number[]): GridTask => ({rows, columns, times, args: [], outer: [], items: Float64Array.from(items)});

describe('steps through a table', () => {
  it.each(Object.keys(gridPrograms) as (keyof typeof gridPrograms)[])('%s is the same as in plain JavaScript', (name) => {
    const made = gridPrograms[name];
    // Also tables that are smaller than what a cell looks at.
    for (const [rows, columns] of [[1, 1], [1, 9], [9, 1], [2, 3], [13, 17]] as const) {
      for (const edge of ['wrap', 'zero'] as const) {
        for (const times of [0, 1, 4]) {
          const kernel = made.kernel({edge}), task = gridTask(made, rows, columns, times);
          const values = plainSteps(made, kernel.grid!, task);
          for (const found of both(kernel, task)) expect(found).toEqual({values, steps: times});
        }
      }
    }
  });

  it('look right, down and over the edge, and leave the items as they were', () => {
    const task = cells(2, 3, 1, 1, 2, 3, 4, 5, 6);
    for (const [right, down, values] of [[1, 0, [2, 3, 1, 5, 6, 4]], [0, 1, [4, 5, 6, 1, 2, 3]], [-1, -1, [6, 4, 5, 3, 1, 2]]] as const) {
      for (const found of both(reading(neighbor(right, down)), task)) expect(found).toEqual({values: Float64Array.from(values), steps: 1});
    }
    expect([...task.items]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('stop where a cell looks too far, and tell the step', () => {
    for (const wrong of [2, -2, 0.5, 1e300]) {
      const byCell = reading(neighbor(op('multiply', wrong, op('equals', arg('cell'), 5)), 0));
      for (const found of both(byCell, cells(2, 2, 1, 1, 2, 5, 5))) expect(found).toEqual({fault: 2, outside: true, step: 0});
    }
    // 3 becomes 2, 1 and 0. Like in Scratch, 0 / 0 counts as 0 then, and so -1 is the first one that fails.
    const countdown = reading(op('subtract', op('divide', arg('cell'), op('gt', arg('cell'), 0)), 1));
    for (const found of both(countdown, cells(1, 3, 9, 7, 3, 9))) expect(found).toEqual({fault: 1, step: 4});
  });

  it('read arrays as they were at the start, and take another table in the next task', () => {
    const kernel: Kernel = {...reading(op('add', item('a', 1), neighbor(1, 0))), arrays: ['u8']};
    const arrays = [{kind: 'u8' as const, numbers: Uint8Array.of(0, 10), rows: 2, columns: 1}];
    for (const create of Object.values(engines)) {
      const run = create(kernel);
      expect(run({...cells(1, 2, 2, 1, 2), arrays}, () => {})).toEqual({values: Float64Array.of(21, 22), steps: 2});
      const large = {...cells(300, 300, 1, ...Array<number>(90_000).fill(1)), arrays};
      expect(run(large, () => {})).toEqual({values: new Float64Array(90_000).fill(11), steps: 1});
      expect(run({...cells(1, 2, 2, 1, 2), arrays}, () => {})).toEqual({values: Float64Array.of(21, 22), steps: 2});
    }
  });

  it.each([
    ['life', 1, 0], ['life', 2, 0], ['lifeOfBooleans', 2, 0], ['heat', 1, 0.01], ['heat', 2, 0.01], ['spread', 1, 0], ['spread', 2, 0], ['spread', 1, 3], ['far', 1, 0]
  ] as const)('%s ends when it differs from %i steps ago by %d at most', (name, back, within) => {
    // This one never settles, and each of its cells looks at 81 others.
    const made = gridPrograms[name], most = name === 'far' ? 30 : 300, seen = new Set<string>();
    for (const [rows, columns] of [[1, 1], [2, 3], [9, 8], [13, 17]] as const) {
      const kernel = made.kernel({back}), task = {...gridTask(made, rows, columns, most), within};
      const settled = plainSettle(made, kernel.grid!, task);
      seen.add(settled.steps < most ? 'settled' : 'never');
      // Also when it settles in the last step that is allowed, and when there is one too few.
      for (const times of [most, settled.steps, settled.steps - 1]) {
        for (const found of both(kernel, {...task, times})) expect(found).toEqual(plainSettle(made, kernel.grid!, {...task, times}));
      }
    }
    expect(seen).toContain(name === 'far' ? 'never' : 'settled');
  });

  it('compare fractions of 32 bits like a GPU does', () => {
    // 0.1 in 32 bits is a little more than in 64.
    const grow = {...reading(op('add', arg('cell'), 0.1)), grid: {around: 0, edge: 'zero', back: 1}} as Kernel;
    const single: Kernel = {...grow, program: {...grow.program, params: [{name: 'cell', type: 'f32'}], result: 'f32', body: [{op: 'return', value: {op: 'convert', type: 'f32', value: {op: 'const', value: 0.1}}}]}};
    for (const found of both(single, {...cells(1, 1, 9, 0), within: 0.1})) expect(found).toEqual({values: Float64Array.of(Math.fround(0.1)), steps: 1});
  });

  it('tell how far they are, but not at every step', () => {
    let time = 0;
    const told = vi.fn();
    const report = sometimes(told, () => time);
    for (let step = 1; step <= 10; step++) { time += 30; report(step); }
    expect(told.mock.calls).toEqual([[4], [8]]);
  });
});

describe('the parts of a submission to a GPU', () => {
  it('go through the tiles of each step in order', () => {
    expect(nextParts({step: 0, tile: 0}, 10, 3, 4)).toEqual([{step: 0, first: 0, count: 4}]);
    expect(nextParts({step: 0, tile: 4}, 10, 3, 18)).toEqual([{step: 0, first: 4, count: 6}, {step: 1, first: 0, count: 10}, {step: 2, first: 0, count: 2}]);
    expect(nextParts({step: 2, tile: 2}, 10, 3, 1000)).toEqual([{step: 2, first: 2, count: 8}]);
  });

  it('are no more than can report a fault, and no larger than a GPU takes', () => {
    expect(nextParts({step: 0, tile: 0}, 1, 1000, 5000)).toHaveLength(256);
    expect(nextParts({step: 0, tile: 0}, 100_000, 1, 200_000).map(({first, count}) => [first, count])).toEqual([[0, 65_535], [65_535, 34_465]]);
  });

  it('takes the first fault of a step, and not the counter after the slots', () => {
    const faults = new Uint32Array(257).fill(0xffff_ffff);
    faults.set([599, 30_011, 7]);
    for (const counter of [0, 301]) {
      faults[256] = counter;
      expect(firstFault(faults, [{step: 300, first: 4, count: 4}, {step: 300, first: 8, count: 4}, {step: 301, first: 0, count: 4}], 300)).toBe(599);
    }
  });

  it('keep no more rows than they need in the memory of a workgroup', () => {
    const ring = (around: number) => /compute_ring: array<array<u32, (\d+)>, (\d+)>/u.exec(compileGridWgsl(gridPrograms.life.kernel({around})))!.slice(1).map(Number);
    expect([0, 1, 2, 4].map(ring)).toEqual([[64, 1], [66, 4], [68, 8], [72, 16]]);
    const [columns, rows] = ring(MAX_AROUND);
    expect(columns! * rows! * 4).toBeLessThanOrEqual(16_384);
  });
});

describe('what a block says about the steps', () => {
  it('is checked', () => {
    const choice = {times: 3, around: 2, edge: 'zero'};
    expect(readGrid(choice, [4, 5])).toEqual({rule: {around: 2, edge: 'zero'}, size: {rows: 4, columns: 5, times: 3}});
    expect(readGrid({...choice, settle: {back: 'two ago', within: 0.5}}, [4, 5])).toEqual({rule: {around: 2, edge: 'zero', back: 2}, size: {rows: 4, columns: 5, times: 3, within: 0.5}});
    for (const [wrong, shape, message] of [
      [{times: -1}, [1, 1], 'number of steps'], [{times: 1.5}, [1, 1], 'number of steps'], [{around: 16}, [1, 1], '0 to 15'],
      [{settle: {back: 'x', within: 0}}, [1, 1], 'compared with x'], [{settle: {back: 'previous', within: -1}}, [1, 1], 'difference must be'],
      [{edge: 'x'}, [1, 1], 'no edge x'], [{}, [9], 'must be a table'], [{}, [2, 2, 4], 'must be a table'], [{}, undefined, 'must be a table']
    ] as const) expect(() => readGrid({...choice, ...wrong}, shape as number[] | undefined)).toThrow(message);
  });

  it('needs results that can be the next cells', () => {
    const made = source({cell: 'number'}, 'next');
    const program = lower([made, save([give(op('divide', arg('cell'), 2))])]).program;
    checkStep(made, program, {rule: 'number', type: 'num'});
    expect(() => checkStep(made, program, {rule: 'boolean', type: 'bool'})).toThrow('takes a cell that is a boolean but returns a number without a type');
    // 6 becomes 3, which is no even number.
    const kernel = (given: typeof program): Kernel => ({program: given, bindings: ['item'], grid: {around: 0, edge: 'zero'}});
    for (const found of both(kernel(wholeSteps(program, {rule: 'integer', type: 'num'})), cells(1, 2, 4, 8, 6))) expect(found).toEqual({fault: 1, step: 1});
    expect(wholeSteps(program, {rule: 'number', type: 'num'})).toBe(program);
  });
});
