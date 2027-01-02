import {expose, releaseProxy, transfer, type Remote} from 'comlink';
import {fromFlags} from './collect.js';
import {foldItems} from './fold.js';
import type {ComputeErrorCode} from './errors.js';
import {createGpuEngine, EngineError, releaseArrays} from './engine-gpu.js';
import {createGpuGridEngine} from './engine-gpu-grid.js';
import {createJsEngine, createJsGridEngine} from './engine-js.js';
import {createWasmEngine, createWasmGridEngine} from './engine-wasm.js';
import type {GridSize, Progress, RunGrid} from './grid.js';
import {isHandwritten, type ArrayKind} from './ir.js';
import type {ReadArray} from './read-arrays.js';
import type {AnyKernel, Kernel, Range, RangeResult, RunRange, RunRangeLater} from './kernel.js';

export type EngineName = 'js' | 'wasm' | 'webgpu';
export type EngineChoice = EngineName | 'auto';

export interface RangeRequest {
  /** Names a kernel together with the engine chosen for it. */
  id: string;
  /** Sent with the first range of a kernel; the Worker keeps it for the next ones. */
  prepare?: {kernel: AnyKernel; engine: EngineChoice};
  range: Omit<Range, 'arrays'>;
  /** For a kernel with `grid`. The range holds all of its cells then. */
  grid?: GridSize;
  /** For a program that reads arrays. They come with the first range of the task and stay until `forget`. */
  task?: number;
  arrays?: readonly ReadArray[];
  /** Time that is left for the task. Only WebGPU looks at it: the other engines keep the Worker too busy to. */
  limitMs?: number;
}
/** `failed` is about the engine and not about one item. */
export type RangeResponse = (RangeResult | {failed: ComputeErrorCode; message: string}) & {engine: EngineName; ms: number};

interface Ready {engine: EngineName; run?: RunRange | RunRangeLater; runGrid?: RunGrid; collect?: true | undefined; items?: ArrayKind | undefined}

/** Plain functions, so tests can use them without a Worker. */
export function createComputeWorker() {
  const ready = new Map<string, Ready>();
  const kept = new Map<number, readonly ReadArray[]>();
  return {
    forget(task: number): void {
      const arrays = kept.get(task);
      if (arrays) releaseArrays(arrays);
      kept.delete(task);
    },
    async run({id, prepare, range, grid, task, arrays, limitMs}: RangeRequest, progress?: Progress): Promise<RangeResponse> {
      let kernel = ready.get(id);
      if (!kernel) {
        if (!prepare) throw new Error('The kernel was not sent.');
        kernel = {...start(prepare.kernel, prepare.engine), collect: prepare.kernel.collect, items: prepare.kernel.fold?.items};
        ready.set(id, kernel);
      }
      if (task !== undefined && arrays) kept.set(task, arrays);
      const read = task === undefined ? undefined : kept.get(task);
      const before = performance.now();
      let result;
      const folded = kernel.items && range.items ? [...(read ?? []), foldItems(kernel.items, range.items)] : undefined;
      try {
        const {items, ...rest} = range;
        const given = folded ? {...rest, arrays: folded} : read ? {...range, arrays: read} : range;
        result = grid ? await kernel.runGrid!({...given, ...grid, items: items!}, (steps) => { void progress?.(steps); }, limitMs)
          : await kernel.run!(given, limitMs);
        if (kernel.collect && 'values' in result) result = {found: fromFlags(result.values, range.start)};
      } catch (error) {
        if (!(error instanceof EngineError)) throw error;
        result = {failed: error.code, message: error.message};
      } finally {
        if (folded) releaseArrays(folded);
        // The type stays out of the signature, as the declarations of this package cannot refer to Comlink.
        if (progress && releaseProxy in progress) (progress as unknown as Remote<Progress>)[releaseProxy]();
      }
      const response = {...result, engine: kernel.engine, ms: performance.now() - before};
      if ('values' in response) return transfer(response, [response.values.buffer]);
      return 'found' in response ? transfer(response, [response.found.buffer]) : response;
    }
  };
}
export type ComputeWorker = ReturnType<typeof createComputeWorker>;

function start(kernel: AnyKernel, choice: EngineChoice): Ready {
  if (kernel.grid) return startGrid(kernel as Kernel, choice);
  if (choice === 'webgpu') return {engine: 'webgpu', run: createGpuEngine(kernel)};
  if (isHandwritten(kernel.program)) return {engine: 'wasm', run: createWasmEngine(kernel)};
  if (choice !== 'js') {
    try {
      return {engine: 'wasm', run: createWasmEngine(kernel)};
    } catch (error) {
      // `auto` may use JavaScript instead, and says so. A chosen engine is never replaced.
      if (choice === 'wasm') throw noWasm(error);
    }
  }
  return {engine: 'js', run: createJsEngine(kernel as Kernel)};
}

function startGrid(kernel: Kernel, choice: EngineChoice): Ready {
  if (choice === 'webgpu') return {engine: 'webgpu', runGrid: createGpuGridEngine(kernel)};
  if (choice !== 'js') {
    try {
      return {engine: 'wasm', runGrid: createWasmGridEngine(kernel)};
    } catch (error) {
      if (choice === 'wasm') throw noWasm(error);
    }
  }
  return {engine: 'js', runGrid: createJsGridEngine(kernel)};
}

const noWasm = (error: unknown) => new Error(`WebAssembly cannot be used here: ${String(error)}`);

export const exposeComputeWorker = (): void => expose(createComputeWorker());
