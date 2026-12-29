import {expose, transfer} from 'comlink';
import type {ComputeErrorCode} from './errors.js';
import {createGpuEngine, EngineError} from './engine-gpu.js';
import {createJsEngine} from './engine-js.js';
import {createWasmEngine} from './engine-wasm.js';
import {isHandwritten} from './ir.js';
import type {AnyKernel, Kernel, Range, RangeResult, RunRange, RunRangeLater} from './kernel.js';

export type EngineName = 'js' | 'wasm' | 'webgpu';
export type EngineChoice = EngineName | 'auto';

export interface RangeRequest {
  /** Names a kernel together with the engine chosen for it. */
  id: string;
  /** Sent with the first range of a kernel; the Worker keeps it for the next ones. */
  prepare?: {kernel: AnyKernel; engine: EngineChoice};
  range: Range;
  /** Time that is left for the task. Only WebGPU looks at it: the other engines keep the Worker too busy to. */
  limitMs?: number;
}
/** `failed` is about the engine and not about one item. */
export type RangeResponse = (RangeResult | {failed: ComputeErrorCode; message: string}) & {engine: EngineName; ms: number};

interface Ready {engine: EngineName; run: RunRange | RunRangeLater}

/** Plain functions, so tests can use them without a Worker. */
export function createComputeWorker() {
  const ready = new Map<string, Ready>();
  return {
    async run({id, prepare, range, limitMs}: RangeRequest): Promise<RangeResponse> {
      let kernel = ready.get(id);
      if (!kernel) {
        if (!prepare) throw new Error('The kernel was not sent.');
        kernel = start(prepare.kernel, prepare.engine);
        ready.set(id, kernel);
      }
      const before = performance.now();
      let result;
      try {
        result = await kernel.run(range, limitMs);
      } catch (error) {
        if (!(error instanceof EngineError)) throw error;
        result = {failed: error.code, message: error.message};
      }
      const response = {...result, engine: kernel.engine, ms: performance.now() - before};
      return 'values' in response ? transfer(response, [response.values.buffer]) : response;
    }
  };
}
export type ComputeWorker = ReturnType<typeof createComputeWorker>;

function start(kernel: AnyKernel, choice: EngineChoice): Ready {
  if (choice === 'webgpu') return {engine: 'webgpu', run: createGpuEngine(kernel)};
  if (isHandwritten(kernel.program)) return {engine: 'wasm', run: createWasmEngine(kernel)};
  if (choice !== 'js') {
    try {
      return {engine: 'wasm', run: createWasmEngine(kernel)};
    } catch (error) {
      // `auto` may use JavaScript instead, and says so. A chosen engine is never replaced.
      if (choice === 'wasm') throw new Error(`WebAssembly cannot be used here: ${String(error)}`);
    }
  }
  return {engine: 'js', run: createJsEngine(kernel as Kernel)};
}

export const exposeComputeWorker = (): void => expose(createComputeWorker());
