import {expose, transfer} from 'comlink';
import {createJsEngine} from './engine-js.js';
import {createWasmEngine} from './engine-wasm.js';
import type {Kernel, Range, RangeResult, RunRange} from './kernel.js';

export type EngineName = 'js' | 'wasm';
export type EngineChoice = EngineName | 'auto';

export interface RangeRequest {
  /** Names a kernel together with the engine chosen for it. */
  id: string;
  /** Sent with the first range of a kernel; the Worker keeps it for the next ones. */
  prepare?: {kernel: Kernel; engine: EngineChoice};
  range: Range;
}
export type RangeResponse = RangeResult & {engine: EngineName; ms: number};

/** Plain functions, so tests can use them without a Worker. */
export function createComputeWorker() {
  const ready = new Map<string, {engine: EngineName; run: RunRange}>();
  return {
    run({id, prepare, range}: RangeRequest): RangeResponse {
      let kernel = ready.get(id);
      if (!kernel) {
        if (!prepare) throw new Error('The kernel was not sent.');
        kernel = start(prepare.kernel, prepare.engine);
        ready.set(id, kernel);
      }
      const before = performance.now();
      const result = kernel.run(range);
      const response = {...result, engine: kernel.engine, ms: performance.now() - before};
      return 'values' in response ? transfer(response, [response.values.buffer]) : response;
    }
  };
}
export type ComputeWorker = ReturnType<typeof createComputeWorker>;

function start(kernel: Kernel, choice: EngineChoice): {engine: EngineName; run: RunRange} {
  if (choice !== 'js') {
    try {
      return {engine: 'wasm', run: createWasmEngine(kernel)};
    } catch (error) {
      // `auto` may use JavaScript instead, and says so. A chosen engine is never replaced.
      if (choice === 'wasm') throw new Error(`WebAssembly cannot be used here: ${String(error)}`);
    }
  }
  return {engine: 'js', run: createJsEngine(kernel)};
}

export const exposeComputeWorker = (): void => expose(createComputeWorker());
