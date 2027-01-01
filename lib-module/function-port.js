/** The port of TurboWarp-Named-Functions, as far as this extension uses it. */
export const FUNCTION_CALLS_PORT = Symbol.for('@kubohiroya/turbowarp-named-functions/function-calls/v1');
/** Names the opcode of the `call` blocks that have one input for each argument. */
export const CALL_BLOCKS_PORT = Symbol.for('@kubohiroya/turbowarp-named-functions/call-blocks/v1');
/** Calls a function through whichever of the two the installed version offers, and gives why it failed, if it did. */
export async function callFunction(port, callee, args, targetId) {
    try {
        if (!port.callResult) {
            if (!port.call)
                throw new Error('This version of TurboWarp-Named-Functions offers no way to call it.');
            await port.call(callee, args, targetId);
            return undefined;
        }
        const result = await port.callResult(callee, args, targetId);
        // Stopping the project is no failure. Older versions ended such a call without a value.
        return result.ok || result.code === 'CANCELLED' ? undefined : result.message;
    }
    catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}
