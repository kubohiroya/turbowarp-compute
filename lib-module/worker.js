import { expose, releaseProxy, transfer } from 'comlink';
import { fromFlags } from './collect.js';
import { foldItems } from './fold.js';
import { createGpuEngine, EngineError, releaseArrays } from './engine-gpu.js';
import { createGpuGridEngine } from './engine-gpu-grid.js';
import { createJsEngine, createJsGridEngine } from './engine-js.js';
import { createWasmEngine, createWasmGridEngine } from './engine-wasm.js';
import { isHandwritten } from './ir.js';
/** Plain functions, so tests can use them without a Worker. */
export function createComputeWorker() {
    const ready = new Map();
    const kept = new Map();
    return {
        forget(task) {
            const arrays = kept.get(task);
            if (arrays)
                releaseArrays(arrays);
            kept.delete(task);
        },
        async run({ id, prepare, range, grid, task, arrays, limitMs }, progress) {
            let kernel = ready.get(id);
            if (!kernel) {
                if (!prepare)
                    throw new Error('The kernel was not sent.');
                kernel = { ...start(prepare.kernel, prepare.engine), collect: prepare.kernel.collect, items: prepare.kernel.fold?.items };
                ready.set(id, kernel);
            }
            if (task !== undefined && arrays)
                kept.set(task, arrays);
            const read = task === undefined ? undefined : kept.get(task);
            const before = performance.now();
            let result;
            const folded = kernel.items && range.items ? [...(read ?? []), foldItems(kernel.items, range.items)] : undefined;
            try {
                const { items, ...rest } = range;
                const given = folded ? { ...rest, arrays: folded } : read ? { ...range, arrays: read } : range;
                result = grid ? await kernel.runGrid({ ...given, ...grid, items: items }, (steps) => { void progress?.(steps); }, limitMs)
                    : await kernel.run(given, limitMs);
                if (kernel.collect && 'values' in result)
                    result = { found: fromFlags(result.values, range.start) };
            }
            catch (error) {
                if (!(error instanceof EngineError))
                    throw error;
                result = { failed: error.code, message: error.message };
            }
            finally {
                if (folded)
                    releaseArrays(folded);
                // The type stays out of the signature, as the declarations of this package cannot refer to Comlink.
                if (progress && releaseProxy in progress)
                    progress[releaseProxy]();
            }
            const response = { ...result, engine: kernel.engine, ms: performance.now() - before };
            if ('values' in response)
                return transfer(response, [response.values.buffer]);
            return 'found' in response ? transfer(response, [response.found.buffer]) : response;
        }
    };
}
function start(kernel, choice) {
    if (kernel.grid)
        return startGrid(kernel, choice);
    if (choice === 'webgpu')
        return { engine: 'webgpu', run: createGpuEngine(kernel) };
    if (isHandwritten(kernel.program))
        return { engine: 'wasm', run: createWasmEngine(kernel) };
    if (choice !== 'js') {
        try {
            return { engine: 'wasm', run: createWasmEngine(kernel) };
        }
        catch (error) {
            // `auto` may use JavaScript instead, and says so. A chosen engine is never replaced.
            if (choice === 'wasm')
                throw noWasm(error);
        }
    }
    return { engine: 'js', run: createJsEngine(kernel) };
}
function startGrid(kernel, choice) {
    if (choice === 'webgpu')
        return { engine: 'webgpu', runGrid: createGpuGridEngine(kernel) };
    if (choice !== 'js') {
        try {
            return { engine: 'wasm', runGrid: createWasmGridEngine(kernel) };
        }
        catch (error) {
            if (choice === 'wasm')
                throw noWasm(error);
        }
    }
    return { engine: 'js', runGrid: createJsGridEngine(kernel) };
}
const noWasm = (error) => new Error(`WebAssembly cannot be used here: ${String(error)}`);
export const exposeComputeWorker = () => expose(createComputeWorker());
