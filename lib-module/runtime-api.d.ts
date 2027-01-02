import type { SavedBlocks } from './function-port.js';
/** Structural host contract; owners may extend it for optional TurboWarp capabilities. */
export interface TurboWarpExtension {
    getInfo(): Record<string, unknown>;
}
export interface ScratchTranslate {
    (text: string): string;
    (message: {
        default: string;
        description?: string;
    }, placeholders?: Record<string, string | number>): string;
}
export interface ScratchApi {
    extensions: {
        unsandboxed: boolean;
        register(extension: TurboWarpExtension): void;
    };
    BlockType: Record<'COMMAND' | 'REPORTER' | 'BOOLEAN' | 'HAT', string>;
    ArgumentType: Record<'STRING' | 'NUMBER' | 'BOOLEAN', string>;
    Cast: {
        toString(value: unknown): string;
        toNumber(value: unknown): number;
        toBoolean(value: unknown): boolean;
    };
    translate: ScratchTranslate;
    /** Present when the extension runs unsandboxed. */
    vm?: {
        runtime: RuntimeLike;
    };
}
/** The part of the VM's runtime that is used here. */
export interface RuntimeLike {
    on(event: string, listener: (...values: never[]) => void): void;
    readonly targets: readonly {
        id: string;
        isOriginal?: boolean;
        blocks: {
            _blocks: SavedBlocks;
        };
    }[];
    getTargetById(id: string): {
        id: string;
        blocks: {
            _blocks: SavedBlocks;
        };
        /** Finds a variable of this sprite or, failing that, of the stage. */
        lookupVariableById(id: string): {
            value: unknown;
        } | undefined;
    } | undefined;
}
export interface BlockUtility {
    target: {
        id: string;
    };
    thread?: object;
}
export interface ExtensionModuleMetadata {
    readonly formatVersion: 1;
    readonly id: string;
    readonly unsandboxed: 'required' | 'optional' | 'not-needed';
}
