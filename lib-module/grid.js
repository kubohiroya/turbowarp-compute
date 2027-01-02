/** More would not fit into the 16 KiB that every WebGPU device has for a workgroup. */
export const MAX_AROUND = 15;
const PROGRESS_MS = 100;
export function sometimes(progress, now = () => performance.now()) {
    let last = now();
    return (steps) => {
        if (now() - last < PROGRESS_MS)
            return;
        last = now();
        progress(steps);
    };
}
/** Cells with a margin of `around` on each side, so that a CPU engine reads a neighbour without looking for the edge. */
export const paddedLength = ({ rows, columns }, { around }) => (rows + 2 * around) * (columns + 2 * around);
/** Works all steps out in two tables that change places. `work` does one row: it reads and writes at the same place of each. */
export function stepThrough({ items, ...size }, rule, tables, progress, work) {
    const { rows, columns, times } = size, { around } = rule;
    const stride = columns + 2 * around;
    const first = (row) => (row + around) * stride + around;
    const report = sometimes(progress);
    for (let row = 0; row < rows; row++)
        tables[0].set(items.subarray(row * columns, (row + 1) * columns), first(row));
    for (let step = 0; step < times; step++) {
        const from = (step % 2);
        fillMargin(tables[from], size, rule);
        for (let row = 0; row < rows; row++) {
            const stopped = work(row, first(row), from);
            if (stopped)
                return { ...stopped, step };
        }
        report(step + 1);
    }
    const values = new Float64Array(rows * columns);
    for (let row = 0; row < rows; row++)
        values.set(tables[times % 2].subarray(first(row), first(row) + columns), row * columns);
    return { values };
}
function fillMargin(table, { rows, columns }, { around, edge }) {
    // A table is made of zeros, and no step writes into the margin.
    if (edge === 'zero' || around === 0)
        return;
    const stride = columns + 2 * around;
    const wrapped = (at, size) => ((at % size) + size) % size;
    for (let row = 0; row < rows; row++) {
        const start = (row + around) * stride + around;
        for (let by = 1; by <= around; by++) {
            table[start - by] = table[start + wrapped(-by, columns)];
            table[start + columns - 1 + by] = table[start + wrapped(by - 1, columns)];
        }
    }
    for (let by = 1; by <= around; by++) {
        for (const row of [-by, rows - 1 + by]) {
            const source = (wrapped(row, rows) + around) * stride;
            table.copyWithin((row + around) * stride, source, source + stride);
        }
    }
}
