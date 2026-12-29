import { TaskManager } from './manager.js';
import type { BlockUtility, ScratchApi, TurboWarpExtension } from './runtime-api.js';
interface StartArgs {
    FUNCTION: unknown;
    ARGS: unknown;
    ENGINE: unknown;
}
interface Items {
    ITEMS: unknown;
}
interface Count {
    COUNT: unknown;
}
export declare class ComputeExtension implements TurboWarpExtension {
    private readonly scratch;
    private readonly runtime;
    private readonly manager;
    private readonly tasks;
    private taskCount;
    private error;
    constructor(scratch: ScratchApi, manager?: TaskManager);
    getInfo(): Record<string, unknown>;
    startItems(args: StartArgs & Items & {
        THEN: unknown;
    }, util: BlockUtility): void;
    startCount(args: StartArgs & Count & {
        THEN: unknown;
    }, util: BlockUtility): void;
    promiseItems(args: StartArgs & Items, util: BlockUtility): string;
    promiseCount(args: StartArgs & Count, util: BlockUtility): string;
    lastTask(): number | string;
    taskInfo({ TASK, INFO }: {
        TASK: unknown;
        INFO: unknown;
    }): string | number;
    cancelTask({ TASK }: {
        TASK: unknown;
    }): void;
    canConvert({ FUNCTION }: {
        FUNCTION: unknown;
    }, util: BlockUtility): boolean;
    convertNumber({ VALUE, TYPE }: {
        VALUE: unknown;
        TYPE: unknown;
    }): number;
    bitwise({ A, OPERATION, B, TYPE }: {
        A: unknown;
        OPERATION: unknown;
        B: unknown;
        TYPE: unknown;
    }): number;
    /** The same as a converted function does. */
    private into;
    lastError(): string;
    private startThenCall;
    private startPromise;
    /** Every start makes a task, also one that cannot run, so that its end is always reported the same way. */
    private start;
    private callBack;
    private convert;
    /** A variable that holds a number, as a number or as typed text. */
    private read;
    private port;
    private forgetOldTasks;
}
export {};
