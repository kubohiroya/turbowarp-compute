/** The port of TurboWarp-Named-Functions, as far as this extension uses it. */
export const FUNCTION_CALLS_PORT = Symbol.for('@kubohiroya/turbowarp-named-functions/function-calls/v1');

/** Names the opcode of the `call` blocks that have one input for each argument. */
export const CALL_BLOCKS_PORT = Symbol.for('@kubohiroya/turbowarp-named-functions/call-blocks/v1');

export interface SavedBlock {
  id: string;
  opcode: string;
  next?: string | null;
  shadow?: boolean;
  inputs?: Record<string, {block?: string | null; shadow?: string | null}>;
  fields?: Record<string, {value?: unknown; id?: unknown}>;
  mutation?: unknown;
}
export type SavedBlocks = Record<string, SavedBlock>;

export interface FunctionSource {
  readonly name: string;
  readonly targetId: string;
  readonly blockId: string;
  readonly parameters: Record<string, unknown>;
  readonly returns?: Record<string, unknown>;
}

export interface FunctionCallsPort {
  readonly returnOpcode: string;
  argumentName(block: SavedBlock, blocks: SavedBlocks): string | undefined;
  resolve(callee: string, targetId: string): FunctionSource | undefined;
  /** From 0.30.0 on. Does not reject. */
  callResult?(callee: string, args: unknown, targetId: string): Promise<CallResult>;
  /** Up to 0.29.1. */
  call?(callee: string, args: unknown, targetId: string): Promise<unknown>;
  adopt(promise: Promise<unknown>): {$promise: string};
}

export type CallResult = {readonly ok: true; readonly value: unknown} | {readonly ok: false; readonly code: string; readonly message: string};

/** Calls a function through whichever of the two the installed version offers, and gives why it failed, if it did. */
export async function callFunction(port: FunctionCallsPort, callee: string, args: unknown, targetId: string): Promise<string | undefined> {
  try {
    if (!port.callResult) {
      if (!port.call) throw new Error('This version of TurboWarp-Named-Functions offers no way to call it.');
      await port.call(callee, args, targetId);
      return undefined;
    }
    const result = await port.callResult(callee, args, targetId);
    // Stopping the project is no failure. Older versions ended such a call without a value.
    return result.ok || result.code === 'CANCELLED' ? undefined : result.message;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
