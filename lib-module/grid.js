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
export function stepThrough({ items, ...size }, rule, single, tables, progress, work) {
    const { rows, columns, times, within = 0 } = size, { around, back } = rule;
    const stride = columns + 2 * around;
    const first = (row) => (row + around) * stride + around;
    const report = sometimes(progress);
    for (let row = 0; row < rows; row++)
        tables[0].set(items.subarray(row * columns, (row + 1) * columns), first(row));
    const differs = single ? singlesDiffer : numbersDiffer;
    const before = new Float64Array(columns);
    let steps = 0;
    for (let settled = false; steps < times && !settled; steps++) {
        const from = (steps % 2);
        // The table to write into still holds the cells of two steps ago, but not yet in the first step.
        settled = back === 1 || (back === 2 && steps > 0);
        fillMargin(tables[from], size, rule);
        for (let row = 0; row < rows; row++) {
            const place = first(row);
            // One cell that differs is enough, so the rest of the step costs nothing more.
            if (settled)
                before.set(tables[back === 1 ? from : 1 - from].subarray(place, place + columns));
            const stopped = work(row, place, from);
            if (stopped)
                return { ...stopped, step: steps };
            if (settled)
                settled = !differs(tables[1 - from], place, before, within);
        }
        report(steps + 1);
    }
    const values = new Float64Array(rows * columns);
    for (let row = 0; row < rows; row++)
        values.set(tables[steps % 2].subarray(first(row), first(row) + columns), row * columns);
    return { values, steps };
}
function numbersDiffer(table, place, before, within) {
    for (let at = 0; at < before.length; at++)
        if (Math.abs(table[place + at] - before[at]) > within)
            return true;
    return false;
}
/** With 32 bits, like WebGPU, so that a task ends after the same step. */
function singlesDiffer(table, place, before, within) {
    const limit = Math.fround(within);
    for (let at = 0; at < before.length; at++)
        if (Math.fround(Math.abs(table[place + at] - before[at])) > limit)
            return true;
    return false;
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
