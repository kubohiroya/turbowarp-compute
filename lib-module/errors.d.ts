export type ComputeErrorCode = 'NOT_CONVERTIBLE' | 'COMPILE' | 'UNAVAILABLE' | 'INVALID_INPUT' | 'LIMIT' | 'NUMERIC' | 'TIMEOUT' | 'WORKER_LOST' | 'DEVICE_LOST' | 'QUEUE_FULL' | 'CANCELLED';
/** Where to look: a block of the script, or an item of the input, counted from 0. */
export interface ComputeErrorPlace {
    blockId?: string;
    item?: number;
}
export declare class ComputeError extends Error {
    readonly code: ComputeErrorCode;
    readonly place: ComputeErrorPlace;
    constructor(code: ComputeErrorCode, message: string, place?: ComputeErrorPlace);
}
