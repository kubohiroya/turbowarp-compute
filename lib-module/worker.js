import { expose, transfer } from 'comlink';
import { createJsEngine } from './engine-js.js';
import { createWasmEngine } from './engine-wasm.js';
/** Plain functions, so tests can use them without a Worker. */
export function createComputeWorker() {
    const ready = new Map();
    return {
        run({ id, prepare, range }) {
            let kernel = ready.get(id);
            if (!kernel) {
                if (!prepare)
                    throw new Error('The kernel was not sent.');
                kernel = start(prepare.kernel, prepare.engine);
                ready.set(id, kernel);
            }
            const before = performance.now();
            const result = kernel.run(range);
            const response = { ...result, engine: kernel.engine, ms: performance.now() - before };
            return 'values' in response ? transfer(response, [response.values.buffer]) : response;
        }
    };
}
function start(kernel, choice) {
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
