export type ComputeErrorCode =
  | 'NOT_CONVERTIBLE' | 'COMPILE' | 'UNAVAILABLE' | 'INVALID_INPUT' | 'LIMIT' | 'NUMERIC' | 'TIMEOUT' | 'WORKER_LOST' | 'DEVICE_LOST' | 'QUEUE_FULL'
  | 'CANCELLED';

/** Where to look: a block of the script, or an item of the input, counted from 0. */
export interface ComputeErrorPlace {
  blockId?: string;
  item?: number;
}

export class ComputeError extends Error {
  public constructor(
    public readonly code: ComputeErrorCode,
    message: string,
    public readonly place: ComputeErrorPlace = {}
  ) {
    super(message);
    this.name = 'ComputeError';
  }
}
