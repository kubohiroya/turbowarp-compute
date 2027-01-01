export type ComputeErrorCode =
  | 'NOT_CONVERTIBLE' | 'COMPILE' | 'UNAVAILABLE' | 'INVALID_INPUT' | 'LIMIT' | 'NUMERIC' | 'OUTSIDE' | 'TIMEOUT' | 'WORKER_LOST' | 'DEVICE_LOST' | 'QUEUE_FULL'
  | 'CANCELLED';

/** Where to look: a block of the script, an item of the input, counted from 0, or a line. */
export interface ComputeErrorPlace {
  blockId?: string;
  /** The sprite of the block. */
  targetId?: string;
  /** The message without the place, and the same in Japanese, for a note in the editor. */
  reason?: string;
  japanese?: string;
  item?: number;
  /** Line of a handwritten source, counted from 1. */
  line?: number;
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
