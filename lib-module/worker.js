import { expose, transfer } from 'comlink';
import { fromFlags } from './collect.js';
import { createGpuEngine, EngineError, releaseArrays } from './engine-gpu.js';
import { createJsEngine } from './engine-js.js';
import { createWasmEngine } from './engine-wasm.js';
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
        async run({ id, prepare, range, task, arrays, limitMs }) {
            let kernel = ready.get(id);
            if (!kernel) {
                if (!prepare)
                    throw new Error('The kernel was not sent.');
                kernel = { ...start(prepare.kernel, prepare.engine), collect: prepare.kernel.collect };
                ready.set(id, kernel);
            }
            if (task !== undefined && arrays)
                kept.set(task, arrays);
            const read = task === undefined ? undefined : kept.get(task);
            const before = performance.now();
            let result;
            try {
                result = await kernel.run(read ? { ...range, arrays: read } : range, limitMs);
                if (kernel.collect && 'values' in result)
                    result = { found: fromFlags(result.values, range.start) };
            }
            catch (error) {
                if (!(error instanceof EngineError))
                    throw error;
                result = { failed: error.code, message: error.message };
            }
            const response = { ...result, engine: kernel.engine, ms: performance.now() - before };
            if ('values' in response)
                return transfer(response, [response.values.buffer]);
            return 'found' in response ? transfer(response, [response.found.buffer]) : response;
        }
    };
}
function start(kernel, choice) {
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
                throw new Error(`WebAssembly cannot be used here: ${String(error)}`);
        }
    }
    return { engine: 'js', run: createJsEngine(kernel) };
}
export const exposeComputeWorker = () => expose(createComputeWorker());
