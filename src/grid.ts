import type {RangeResult} from './kernel.js';
import type {ReadArray} from './read-arrays.js';

/** What is beyond the edge of a table: the other side, or 0. */
export type Edge = 'wrap' | 'zero';
/** How a program sees the cells around its own. It is compiled into the program. */
export interface GridRule {
  /** The farthest cell that it reads, in each direction. */
  readonly around: number;
  readonly edge: Edge;
}
/** More would not fit into the 16 KiB that every WebGPU device has for a workgroup. */
export const MAX_AROUND = 15;

export interface GridSize {
  readonly rows: number;
  readonly columns: number;
  /** How often all cells are worked out, each time from the results before. */
  readonly times: number;
}
export interface GridTask extends GridSize {
  items: Float64Array<ArrayBuffer>;
  args: readonly number[];
  outer: readonly number[];
  arrays?: readonly ReadArray[];
}
/** Tells now and then how many steps are done. */
export type Progress = (steps: number) => void;
export type RunGrid = (task: GridTask, progress: Progress, limitMs?: number) => RangeResult | Promise<RangeResult>;

const PROGRESS_MS = 100;
export function sometimes(progress: Progress, now = () => performance.now()): Progress {
  let last = now();
  return (steps) => {
    if (now() - last < PROGRESS_MS) return;
    last = now();
    progress(steps);
  };
}

/** Cells with a margin of `around` on each side, so that a CPU engine reads a neighbour without looking for the edge. */
export const paddedLength = ({rows, columns}: GridSize, {around}: GridRule): number => (rows + 2 * around) * (columns + 2 * around);

/** Works all steps out in two tables that change places. `work` does one row: it reads and writes at the same place of each. */
export function stepThrough(
  {items, ...size}: GridTask, rule: GridRule, tables: readonly [Float64Array, Float64Array], progress: Progress,
  work: (row: number, place: number, from: 0 | 1) => {fault: number; outside?: true} | undefined
): RangeResult {
  const {rows, columns, times} = size, {around} = rule;
  const stride = columns + 2 * around;
  const first = (row: number) => (row + around) * stride + around;
  const report = sometimes(progress);
  for (let row = 0; row < rows; row++) tables[0].set(items.subarray(row * columns, (row + 1) * columns), first(row));
  for (let step = 0; step < times; step++) {
    const from = (step % 2) as 0 | 1;
    fillMargin(tables[from], size, rule);
    for (let row = 0; row < rows; row++) {
      const stopped = work(row, first(row), from);
      if (stopped) return {...stopped, step};
    }
    report(step + 1);
  }
  const values = new Float64Array(rows * columns);
  for (let row = 0; row < rows; row++) values.set(tables[times % 2]!.subarray(first(row), first(row) + columns), row * columns);
  return {values};
}

function fillMargin(table: Float64Array, {rows, columns}: GridSize, {around, edge}: GridRule): void {
  // A table is made of zeros, and no step writes into the margin.
  if (edge === 'zero' || around === 0) return;
  const stride = columns + 2 * around;
  const wrapped = (at: number, size: number) => ((at % size) + size) % size;
  for (let row = 0; row < rows; row++) {
    const start = (row + around) * stride + around;
    for (let by = 1; by <= around; by++) {
      table[start - by] = table[start + wrapped(-by, columns)]!;
      table[start + columns - 1 + by] = table[start + wrapped(by - 1, columns)]!;
    }
  }
  for (let by = 1; by <= around; by++) {
    for (const row of [-by, rows - 1 + by]) {
      const source = (wrapped(row, rows) + around) * stride;
      table.copyWithin((row + around) * stride, source, source + stride);
    }
  }
}
