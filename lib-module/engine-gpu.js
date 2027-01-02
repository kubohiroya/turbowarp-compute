import { compileWgsl, WORKGROUP_SIZE } from './engine-wgsl.js';
import { isHandwritten } from './ir.js';
import { gpuWords, layOut } from './read-arrays.js';
/** What keeps an engine from working at all. Plain classes, as the Worker sends only the two texts. */
export class EngineError extends Error {
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}
export const NO_FAULT = 0xffffffff;
const FAULT_SIZE = 4;
let current;
/** One device for the whole Worker, asked for again after it was lost. */
function acquireDevice() {
    current ?? (current = requestDevice().then((device) => {
        void device.lost.then(() => forget(asked));
        return device;
    }, (error) => {
        forget(asked);
        throw error;
    }));
    const asked = current;
    return current;
}
/** Another device may have been asked for since. */
function forget(asked) {
    if (current === asked)
        current = undefined;
}
async function requestDevice() {
    // Also missing on a page that did not come over HTTPS.
    const gpu = globalThis.navigator?.gpu;
    const adapter = await gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter)
        throw new EngineError('UNAVAILABLE', 'WebGPU cannot be used here.');
    try {
        return await adapter.requestDevice();
    }
    catch (error) {
        throw new EngineError('UNAVAILABLE', `WebGPU cannot be used here: ${messageOf(error)}`);
    }
}
/** Runs a program on the GPU. Each range is one submission, and nothing is kept on the GPU in between. */
export function createGpuEngine(kernel) {
    const attempt = withDevice(compileWgsl(kernel), isHandwritten(kernel.program) ? kernel.program.source.split('\n').length : 0);
    return (range, limitMs) => {
        const work = range.count === 0 ? Promise.resolve({ values: new Float64Array(0) }) : attempt((prepared) => run(prepared, kernel, range));
        return limitMs === undefined ? work : within(limitMs, work);
    };
}
/** Does work with the compiled code, and tells what went wrong in the words of this extension. */
export function withDevice(code, ownLines = 0, steps = false) {
    let prepared;
    return async (work) => {
        const device = await acquireDevice();
        try {
            if (prepared?.device !== device)
                prepared = await compile(device, code, ownLines, steps);
            return await work(prepared);
        }
        catch (error) {
            if (await isLost(device)) {
                throw new EngineError('DEVICE_LOST', 'The GPU was lost in the middle of the task. Starting it again may work.');
            }
            throw error instanceof EngineError ? error : new EngineError('UNAVAILABLE', `WebGPU failed: ${messageOf(error)}`);
        }
    };
}
/** An error in the first lines, which are handwritten, is reported with its line. */
export async function compile(device, code, ownLines, steps = false) {
    // Written out, as the layout made from the code would leave out what a function does not read.
    const layout = device.createBindGroupLayout({
        entries: ['uniform', 'read-only-storage', 'read-only-storage', 'storage', 'storage', 'read-only-storage']
            .map((type, binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type, ...(steps && binding === 0 ? { hasDynamicOffset: true } : {}) } }))
    });
    const module = device.createShaderModule({ code });
    try {
        const pipeline = await device.createComputePipelineAsync({
            layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }), compute: { module, entryPoint: 'compute_main' }
        });
        return { device, layout, pipeline };
    }
    catch (error) {
        const { messages } = await module.getCompilationInfo();
        const first = messages.find(({ type }) => type === 'error');
        throw new EngineError('COMPILE', `${first && first.lineNum <= ownLines ? `Line ${first.lineNum}` : 'The GPU does not take the function'}: ${first?.message ?? messageOf(error)}`);
    }
}
/**
 * While the GPU works, the Worker only waits, so it can keep the time itself. Giving the device up frees what
 * the task holds. Whether work that the GPU has begun ends early as well is up to the browser.
 */
export async function within(limitMs, work) {
    const used = current;
    let timer;
    const late = new Promise((_, reject) => {
        timer = setTimeout(() => {
            forget(used);
            void used?.then((device) => device.destroy(), () => { });
            reject(new EngineError('TIMEOUT', 'The GPU did not finish in time.'));
        }, limitMs);
    });
    try {
        return await Promise.race([work, late]);
    }
    finally {
        clearTimeout(timer);
    }
}
/** The arrays of the tasks that are running. They stay on the GPU from the first range to the last. */
const uploads = new Map();
export function releaseArrays(arrays) {
    uploads.get(arrays)?.buffer.destroy();
    uploads.delete(arrays);
}
export function upload(device, arrays) {
    const found = uploads.get(arrays);
    if (found?.device === device)
        return found.buffer;
    releaseArrays(arrays);
    const { addresses, size: words } = layOut(arrays, gpuWords);
    const buffer = device.createBuffer({ size: Math.max(4, words * 4), usage: GPUBufferUsage.STORAGE, mappedAtCreation: true });
    const memory = buffer.getMappedRange();
    arrays.forEach(({ kind, numbers }, index) => {
        const at = addresses[index] * 4;
        if (kind === 'f64')
            new Float32Array(memory, at, numbers.length).set(numbers);
        else
            new Uint8Array(memory, at).set(new Uint8Array(numbers.buffer, numbers.byteOffset, numbers.byteLength));
    });
    buffer.unmap();
    uploads.set(arrays, { device, buffer });
    return buffer;
}
/** Where each array starts, and its sizes, as `engine-wgsl.ts` reads them after the arguments. */
export function places(arrays) {
    const { addresses } = layOut(arrays, gpuWords);
    return arrays.flatMap(({ numbers, rows, columns }, index) => [addresses[index], numbers.length, rows, columns]);
}
async function run({ device, layout, pipeline }, kernel, { start, count, items, args, outer, arrays = [] }) {
    const buffers = [];
    /** A buffer cannot be empty, so one that is not read gets a single number. */
    const buffer = (usage, content) => {
        const size = typeof content === 'number' ? content : Math.max(4, content.byteLength);
        const made = device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
        buffers.push(made);
        if (typeof content !== 'number')
            device.queue.writeBuffer(made, 0, content);
        return made;
    };
    const { STORAGE, UNIFORM, COPY_SRC, MAP_READ } = GPUBufferUsage;
    try {
        device.pushErrorScope('validation');
        device.pushErrorScope('out-of-memory');
        const { program: { params, result }, bindings } = kernel;
        const itemType = params[bindings.indexOf('item')]?.type;
        const values = !itemType ? new Uint32Array(0) : columnBits(items ?? numbersFrom(start, count), itemType);
        const argTypes = params.filter((_, index) => typeof bindings[index] === 'object').map(({ type }) => type);
        const results = buffer(STORAGE | COPY_SRC, count * 4);
        const fault = buffer(STORAGE | COPY_SRC, Uint32Array.of(NO_FAULT));
        const read = buffer(MAP_READ, FAULT_SIZE + count * 4);
        const bound = [
            buffer(UNIFORM, Uint32Array.of(start, count)), buffer(STORAGE, toBits([...args, ...outer, ...places(arrays)], (index) => argTypes[index] ?? (index < args.length + outer.length ? 'num' : 'u32'))),
            buffer(STORAGE, values), results, fault, arrays.length ? upload(device, arrays) : buffer(STORAGE, 4)
        ];
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, device.createBindGroup({
            layout, entries: bound.map((made, binding) => ({ binding, resource: { buffer: made } }))
        }));
        pass.dispatchWorkgroups(Math.ceil(count / WORKGROUP_SIZE));
        pass.end();
        encoder.copyBufferToBuffer(fault, 0, read, 0, FAULT_SIZE);
        encoder.copyBufferToBuffer(results, 0, read, FAULT_SIZE, count * 4);
        device.queue.submit([encoder.finish()]);
        const [unread, ...problems] = await Promise.all([
            read.mapAsync(GPUMapMode.READ).then(() => undefined, (error) => error), device.popErrorScope(), device.popErrorScope()
        ]);
        // What went wrong first says more than that the results cannot be read.
        const problem = problems.find((error) => error) ?? unread;
        if (problem)
            throw new Error(problem.message);
        const content = read.getMappedRange();
        const [first] = new Uint32Array(content, 0, 1);
        if (first !== NO_FAULT)
            return { fault: start + (first >>> 1), ...(first % 2 ? {} : { outside: true }) };
        return { values: new Float64Array(new VIEWS[result](content, FAULT_SIZE, count)) };
    }
    finally {
        for (const made of buffers)
            made.destroy();
    }
}
/** Every number travels as 32 bits, so that integers and fractions can share a buffer. */
export const VIEWS = { num: Float32Array, f32: Float32Array, i32: Int32Array, u32: Uint32Array, bool: Uint32Array };
function numbersFrom(start, count) {
    const numbers = new Float64Array(count);
    for (let index = 0; index < count; index++)
        numbers[index] = start + index;
    return numbers;
}
/** The same as `toBits` for numbers of one type, which the browser converts all at once. */
export function columnBits(values, type) {
    const bits = new Uint32Array(values.length);
    new VIEWS[type](bits.buffer).set(values);
    return bits;
}
export function toBits(values, typeAt) {
    const bits = new Uint32Array(values.length);
    const views = { num: new Float32Array(bits.buffer), i32: new Int32Array(bits.buffer), u32: bits };
    for (let index = 0; index < values.length; index++) {
        const type = typeAt(index);
        views[type === 'f32' ? 'num' : type === 'bool' ? 'u32' : type][index] = values[index];
    }
    return bits;
}
/** A device tells that it was lost a moment after the work on it failed. */
function isLost(device) {
    return Promise.race([
        device.lost.then(() => true),
        new Promise((resolve) => { setTimeout(() => resolve(false), 100); })
    ]);
}
const messageOf = (error) => (error instanceof Error ? error.message : String(error));
