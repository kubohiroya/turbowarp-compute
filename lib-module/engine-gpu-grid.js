import { columnBits, NO_FAULT, places, toBits, upload, VIEWS, withDevice, within } from './engine-gpu.js';
import { compileGridWgsl, FAULT_SLOTS, TILE_ROWS, WORKGROUP_SIZE } from './engine-wgsl.js';
import { sometimes } from './grid.js';
import { isInteger } from './ir.js';
import { GPU_RANGE, paced } from './pace.js';
/** What every device takes at once in one direction. */
const MAX_GROUPS = 65535;
/** Each dispatch has its own part of the uniform buffer, at a place that every device allows. */
const UNIFORM_STRIDE = 256;
/** After the faults comes the last step, counted from 1, in which a cell changed. */
const FAULT_BYTES = (FAULT_SLOTS + 1) * 4;
const STEP_BYTES = 32;
const LARGEST_F32 = 2 ** 128 - 2 ** 104;
/** Takes the next parts, in order, for as many tiles as wanted. */
export function nextParts(from, tiles, times, wanted) {
    const parts = [];
    let { step, tile } = from;
    for (let left = wanted; left > 0 && step < times && parts.length < FAULT_SLOTS;) {
        const count = Math.min(left, tiles - tile, MAX_GROUPS);
        parts.push({ step, first: tile, count });
        left -= count;
        tile += count;
        if (tile === tiles)
            [step, tile] = [step + 1, 0];
    }
    return parts;
}
/** The smallest fault of a step. After the faults of all slots comes a counter, which is not one. */
export function firstFault(faults, parts, step) {
    return parts.reduce((least, part, slot) => (part.step === step ? Math.min(least, faults[slot]) : least), NO_FAULT);
}
/** Runs all steps of a grid on the GPU. Cells come back only after the last one; in between, only faults are looked at, and whether cells still change. */
export function createGpuGridEngine(kernel) {
    const attempt = withDevice(compileGridWgsl(kernel), 0, true);
    return (task, progress, limitMs) => {
        const work = attempt((prepared) => run(prepared, kernel, task, sometimes(progress)));
        return limitMs === undefined ? work : within(limitMs, work);
    };
}
async function run({ device, layout, pipeline }, { program: { params, result }, bindings, grid }, task, progress) {
    const { rows, columns, times, within = 0, items, args, outer, arrays = [] } = task;
    const back = grid?.back;
    if (times === 0 || items.length === 0)
        return { values: items, steps: 0 };
    const tiles = Math.ceil(columns / WORKGROUP_SIZE) * Math.ceil(rows / TILE_ROWS);
    const size = items.length * 4;
    const buffers = [];
    const buffer = (usage, bytes, content) => {
        const made = device.createBuffer({ size: Math.max(4, bytes), usage: usage | GPUBufferUsage.COPY_DST });
        buffers.push(made);
        if (content)
            device.queue.writeBuffer(made, 0, content);
        return made;
    };
    const { STORAGE, UNIFORM, COPY_SRC, MAP_READ } = GPUBufferUsage;
    /** What went wrong first says more than that the results cannot be read. */
    const checked = async (work) => {
        device.pushErrorScope('validation');
        device.pushErrorScope('out-of-memory');
        const [done, ...problems] = await Promise.all([work().then((value) => ({ value }), (error) => ({ error })), device.popErrorScope(), device.popErrorScope()]);
        const problem = problems.find((error) => error) ?? ('error' in done ? done.error : undefined);
        if (problem)
            throw new Error(problem.message);
        return done.value;
    };
    try {
        const argTypes = params.filter((_, index) => typeof bindings[index] === 'object').map(({ type }) => type);
        const given = toBits([...args, ...outer, ...places(arrays)], (index) => argTypes[index] ?? (index < args.length + outer.length ? 'num' : 'u32'));
        const uniforms = buffer(UNIFORM, FAULT_SLOTS * UNIFORM_STRIDE);
        const values = buffer(STORAGE, given.byteLength, given);
        // The results of a step are the cells of the next one, so the two only change places.
        const cells = [buffer(STORAGE | COPY_SRC, size, columnBits(items, params[bindings.indexOf('item')].type)), buffer(STORAGE | COPY_SRC, size)];
        const fault = buffer(STORAGE | COPY_SRC, FAULT_BYTES), readFault = buffer(MAP_READ, FAULT_BYTES);
        const data = arrays.length ? upload(device, arrays) : buffer(STORAGE, 4);
        const groups = [0, 1].map((from) => device.createBindGroup({
            layout, entries: [{ buffer: uniforms, size: STEP_BYTES }, ...[values, cells[from], cells[1 - from], fault, data].map((made) => ({ buffer: made }))]
                .map((resource, binding) => ({ binding, resource }))
        }));
        const noFaults = new Uint32Array(FAULT_SLOTS).fill(NO_FAULT);
        // Two steps ago, there is nothing to compare the first step with, so it counts as a change.
        device.queue.writeBuffer(fault, FAULT_SLOTS * 4, Uint32Array.of(back === 2 ? 1 : 0));
        const limit = isInteger(result) || result === 'bool' ? Math.min(Math.floor(within), 2 ** 32 - 1) : new Uint32Array(Float32Array.of(Math.min(within, LARGEST_F32)).buffer)[0];
        /** Gives the fault of each part. */
        const submit = (parts) => checked(async () => {
            const settings = new Uint32Array(parts.length * UNIFORM_STRIDE / 4);
            parts.forEach(({ step, first }, slot) => settings.set([first, slot, rows, columns, step + 1, limit], slot * UNIFORM_STRIDE / 4));
            device.queue.writeBuffer(uniforms, 0, settings);
            device.queue.writeBuffer(fault, 0, noFaults);
            const encoder = device.createCommandEncoder();
            const pass = encoder.beginComputePass();
            pass.setPipeline(pipeline);
            parts.forEach(({ step, count }, slot) => {
                pass.setBindGroup(0, groups[step % 2], [slot * UNIFORM_STRIDE]);
                pass.dispatchWorkgroups(count);
            });
            pass.end();
            encoder.copyBufferToBuffer(fault, 0, readFault, 0, FAULT_BYTES);
            device.queue.submit([encoder.finish()]);
            await readFault.mapAsync(GPUMapMode.READ);
            const faults = new Uint32Array(readFault.getMappedRange().slice(0));
            readFault.unmap();
            return faults;
        });
        let wanted = Math.ceil(GPU_RANGE / (WORKGROUP_SIZE * TILE_ROWS));
        let steps = times;
        for (let at = { step: 0, tile: 0 }; at.step < times;) {
            const parts = nextParts(at, tiles, times, wanted);
            const before = performance.now();
            const faults = await submit(parts);
            const ms = performance.now() - before;
            const last = parts.at(-1);
            at = last.first + last.count === tiles ? { step: last.step + 1, tile: 0 } : { step: last.step, tile: last.first + last.count };
            const failed = parts.find((_, slot) => faults[slot] !== NO_FAULT);
            if (failed) {
                // Later steps worked with what this one left. Cells of it with smaller numbers may be in tiles that are still to come.
                const { step } = failed;
                let first = firstFault(faults, parts, step);
                while (at.step === step) {
                    const rest = nextParts(at, tiles, step + 1, wanted);
                    first = Math.min(first, firstFault(await submit(rest), rest, step));
                    const end = rest.at(-1).first + rest.at(-1).count;
                    at = end === tiles ? { step: step + 1, tile: 0 } : { step, tile: end };
                }
                return { fault: first >>> 1, step, ...(first % 2 ? {} : { outside: true }) };
            }
            const changed = faults[FAULT_SLOTS];
            if (back && changed < at.step) {
                // The step after the last change was the first without one. Those that followed in this submission did nothing.
                steps = changed + 1;
                break;
            }
            wanted = Math.max(1, paced(parts.reduce((sum, { count }) => sum + count, 0), ms));
            progress(at.step);
        }
        const read = buffer(MAP_READ, size);
        return await checked(async () => {
            const encoder = device.createCommandEncoder();
            encoder.copyBufferToBuffer(cells[steps % 2], 0, read, 0, size);
            device.queue.submit([encoder.finish()]);
            await read.mapAsync(GPUMapMode.READ);
            return { values: new Float64Array(new VIEWS[result](read.getMappedRange())), steps };
        });
    }
    finally {
        for (const made of buffers)
            made.destroy();
    }
}
