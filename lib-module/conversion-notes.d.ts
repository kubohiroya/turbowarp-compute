import type { ComputeError } from './errors.js';
import type { SavedBlocks } from './function-port.js';
/** Where an editor finds, on the VM's runtime, the blocks that keep a function from being converted. */
export declare const CONVERSION_NOTES_PORT: unique symbol;
export interface ConversionNote {
    readonly blockId: string;
    /** One sentence for a person, in the language that was asked for. */
    readonly message: string;
}
export interface ConversionNotesPort {
    /**
     * The notes on blocks of this sprite or stage. Only functions that a compute block of the project names in typed
     * text are looked at, and not those that are written by hand for its engine: other functions need no conversion.
     */
    notes(targetId: string, locale: string): readonly ConversionNote[];
}
/** A function that some compute block converts from its blocks. */
export interface Use {
    callee: string;
    targetId: string;
    /** Some block needs it to be a condition. */
    collect?: true;
    /** Some block uses it for items that have no cells around them. */
    plain?: true;
    /** Some block combines two values with it. */
    combine?: true;
}
/** The functions that need their blocks converted, each named once for each sprite. */
export declare function readUses(targets: readonly {
    id: string;
    blocks: {
        _blocks: SavedBlocks;
    };
}[], extensionId: string): Use[];
export declare function noteText(callee: string, error: ComputeError, locale: string): string;
