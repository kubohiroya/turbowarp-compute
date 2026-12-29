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
  call(callee: string, args: unknown, targetId: string): Promise<unknown>;
  adopt(promise: Promise<unknown>): {$promise: string};
}
