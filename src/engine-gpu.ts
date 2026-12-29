import {compileWgsl, WORKGROUP_SIZE} from './engine-wgsl.js';
import type {ComputeErrorCode} from './errors.js';
import {isHandwritten, type ValueType} from './ir.js';
import type {AnyKernel, Range, RangeResult, RunRangeLater} from './kernel.js';

/** What keeps an engine from working at all. Plain classes, as the Worker sends only the two texts. */
export class EngineError extends Error {
  public constructor(public readonly code: ComputeErrorCode, message: string) {
    super(message);
  }
}

const NO_FAULT = 0xffffffff;
const FAULTS_SIZE = 8;

let current: Promise<GPUDevice> | undefined;

/** One device for the whole Worker, asked for again after it was lost. */
function acquireDevice(): Promise<GPUDevice> {
  current ??= requestDevice().then((device) => {
    void device.lost.then(() => { current = undefined; });
    return device;
  }, (error: unknown) => {
    current = undefined;
    throw error;
  });
  return current;
}

async function requestDevice(): Promise<GPUDevice> {
  // Also missing on a page that did not come over HTTPS.
  const gpu = (globalThis.navigator as Navigator | undefined)?.gpu as GPU | undefined;
  const adapter = await gpu?.requestAdapter({powerPreference: 'high-performance'});
  if (!adapter) throw new EngineError('UNAVAILABLE', 'WebGPU cannot be used here.');
  try {
    return await adapter.requestDevice();
  } catch (error) {
    throw new EngineError('UNAVAILABLE', `WebGPU cannot be used here: ${messageOf(error)}`);
  }
}

interface Prepared {
  device: GPUDevice;
  layout: GPUBindGroupLayout;
  pipeline: GPUComputePipeline;
}

/** Runs a program on the GPU. Each range is one submission, and nothing is kept on the GPU in between. */
export function createGpuEngine(kernel: AnyKernel): RunRangeLater {
  const code = compileWgsl(kernel);
  let prepared: Prepared | undefined;
  return async (range) => {
    if (range.count === 0) return {values: new Float64Array(0)};
    const device = await acquireDevice();
    try {
      if (prepared?.device !== device) prepared = await compile(device, code, isHandwritten(kernel.program) ? kernel.program.source.split('\n').length : 0);
      return await run(prepared, kernel, range);
    } catch (error) {
      if (await isLost(device)) {
        throw new EngineError('DEVICE_LOST', 'The GPU was lost in the middle of the task. Starting it again may work.');
      }
      throw error instanceof EngineError ? error : new EngineError('UNAVAILABLE', `WebGPU failed: ${messageOf(error)}`);
    }
  };
}

/** An error in the first lines, which are handwritten, is reported with its line. */
async function compile(device: GPUDevice, code: string, ownLines: number): Promise<Prepared> {
  // Written out, as the layout made from the code would leave out what a function does not read.
  const layout = device.createBindGroupLayout({
    entries: (['uniform', 'read-only-storage', 'read-only-storage', 'storage', 'storage'] as const)
      .map((type, binding) => ({binding, visibility: GPUShaderStage.COMPUTE, buffer: {type}}))
  });
  const module = device.createShaderModule({code});
  try {
    const pipeline = await device.createComputePipelineAsync({
      layout: device.createPipelineLayout({bindGroupLayouts: [layout]}), compute: {module, entryPoint: 'compute_main'}
    });
    return {device, layout, pipeline};
  } catch (error) {
    const {messages} = await module.getCompilationInfo();
    const first = messages.find(({type}) => type === 'error');
    throw new EngineError('COMPILE', `${first && first.lineNum <= ownLines ? `Line ${first.lineNum}` : 'The GPU does not take the function'}: ${first?.message ?? messageOf(error)}`);
  }
}

async function run({device, layout, pipeline}: Prepared, kernel: AnyKernel, {start, count, items, args, outer}: Range): Promise<RangeResult> {
  const buffers: GPUBuffer[] = [];
  /** A buffer cannot be empty, so one that is not read gets a single number. */
  const buffer = (usage: number, content: number | Uint32Array<ArrayBuffer>) => {
    const size = typeof content === 'number' ? content : Math.max(4, content.byteLength);
    const made = device.createBuffer({size, usage: usage | GPUBufferUsage.COPY_DST});
    buffers.push(made);
    if (typeof content !== 'number') device.queue.writeBuffer(made, 0, content);
    return made;
  };
  const {STORAGE, UNIFORM, COPY_SRC, MAP_READ} = GPUBufferUsage;
  try {
    device.pushErrorScope('validation');
    device.pushErrorScope('out-of-memory');
    const {program: {params, result}, bindings} = kernel;
    const itemType = params[bindings.indexOf('item')]?.type;
    const values = !itemType ? new Uint32Array(0) : toBits(items ?? Array.from({length: count}, (_, index) => start + index), () => itemType);
    const argTypes = params.filter((_, index) => typeof bindings[index] === 'object').map(({type}) => type);
    const results = buffer(STORAGE | COPY_SRC, count * 4);
    const faults = buffer(STORAGE | COPY_SRC, Uint32Array.of(NO_FAULT, NO_FAULT));
    const read = buffer(MAP_READ, FAULTS_SIZE + count * 4);
    const bound = [
      buffer(UNIFORM, Uint32Array.of(start, count)), buffer(STORAGE, toBits([...args, ...outer], (index) => argTypes[index] ?? 'num')),
      buffer(STORAGE, values), results, faults
    ];
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, device.createBindGroup({
      layout, entries: bound.map((made, binding) => ({binding, resource: {buffer: made}}))
    }));
    pass.dispatchWorkgroups(Math.ceil(count / WORKGROUP_SIZE));
    pass.end();
    encoder.copyBufferToBuffer(faults, 0, read, 0, FAULTS_SIZE);
    encoder.copyBufferToBuffer(results, 0, read, FAULTS_SIZE, count * 4);
    device.queue.submit([encoder.finish()]);
    const [unread, ...problems] = await Promise.all([
      read.mapAsync(GPUMapMode.READ).then(() => undefined, (error: Error) => error), device.popErrorScope(), device.popErrorScope()
    ]);
    // What went wrong first says more than that the results cannot be read.
    const problem = problems.find((error) => error) ?? unread;
    if (problem) throw new Error(problem.message);
    const content = read.getMappedRange();
    const [number, rounds] = new Uint32Array(content, 0, 2) as unknown as [number, number];
    if (number !== NO_FAULT || rounds !== NO_FAULT) {
      return {fault: start + Math.min(number, rounds), why: number < rounds ? 'number' : 'rounds'};
    }
    return {values: Float64Array.from(new VIEWS[result](content, FAULTS_SIZE, count))};
  } finally {
    for (const made of buffers) made.destroy();
  }
}

/** Every number travels as 32 bits, so that integers and fractions can share a buffer. */
const VIEWS = {num: Float32Array, f32: Float32Array, i32: Int32Array, u32: Uint32Array, bool: Uint32Array} as const;

function toBits(values: ArrayLike<number>, typeAt: (index: number) => ValueType): Uint32Array<ArrayBuffer> {
  const bits = new Uint32Array(values.length);
  const views = {num: new Float32Array(bits.buffer), i32: new Int32Array(bits.buffer), u32: bits};
  for (let index = 0; index < values.length; index++) {
    const type = typeAt(index);
    views[type === 'f32' ? 'num' : type === 'bool' ? 'u32' : type][index] = values[index]!;
  }
  return bits;
}

/** A device tells that it was lost a moment after the work on it failed. */
function isLost(device: GPUDevice): Promise<boolean> {
  return Promise.race([
    device.lost.then(() => true),
    new Promise<boolean>((resolve) => { setTimeout(() => resolve(false), 100); })
  ]);
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
