import type { Kernel, Range, RangeResult } from './kernel.js';
export type EngineName = 'js' | 'wasm';
export type EngineChoice = EngineName | 'auto';
export interface RangeRequest {
    /** Names a kernel together with the engine chosen for it. */
    id: string;
    /** Sent with the first range of a kernel; the Worker keeps it for the next ones. */
    prepare?: {
        kernel: Kernel;
        engine: EngineChoice;
    };
    range: Range;
}
export type RangeResponse = RangeResult & {
    engine: EngineName;
    ms: number;
};
/** Plain functions, so tests can use them without a Worker. */
export declare function createComputeWorker(): {
    run({ id, prepare, range }: RangeRequest): RangeResponse;
};
export type ComputeWorker = ReturnType<typeof createComputeWorker>;
export declare const exposeComputeWorker: () => void;
