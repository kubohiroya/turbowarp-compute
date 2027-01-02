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
interface Into {
    BUFFER: unknown;
}
interface Combining {
    COMBINE: unknown;
    INITIAL: unknown;
}
interface Steps {
    TIMES: unknown;
    AROUND: unknown;
    EDGE: unknown;
}
interface Settling {
    BACK: unknown;
    WITHIN: unknown;
}
export declare class ComputeExtension implements TurboWarpExtension {
    private readonly scratch;
    private readonly runtime;
    private readonly manager;
    private readonly tasks;
    private readonly buffers;
    /** By the hat of the function and the language. */
    private readonly implementations;
    private timeoutMs;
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
    startInto(args: StartArgs & Items & Into & {
        THEN: unknown;
    }, util: BlockUtility): void;
    startCollect(args: StartArgs & Items & Into & {
        THEN: unknown;
    }, util: BlockUtility): void;
    promiseItems(args: StartArgs & Items, util: BlockUtility): string;
    promiseCount(args: StartArgs & Count, util: BlockUtility): string;
    promiseInto(args: StartArgs & Items & Into, util: BlockUtility): string;
    promiseCollect(args: StartArgs & Items & Into, util: BlockUtility): string;
    startSteps(args: StartArgs & Items & Into & Steps & {
        THEN: unknown;
    }, util: BlockUtility): void;
    promiseSteps(args: StartArgs & Items & Into & Steps, util: BlockUtility): string;
    startSettle(args: StartArgs & Items & Into & Steps & Settling & {
        THEN: unknown;
    }, util: BlockUtility): void;
    promiseSettle(args: StartArgs & Items & Into & Steps & Settling, util: BlockUtility): string;
    startReduce(args: StartArgs & Items & Combining & {
        THEN: unknown;
    }, util: BlockUtility): void;
    promiseReduce(args: StartArgs & Items & Combining, util: BlockUtility): string;
    /** Only a converted function has cells around its own. */
    neighbor(): string;
    private gridOf;
    private settlingGridOf;
    private target;
    private itemsOf;
    private countOf;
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
    implement({ FUNCTION, LANGUAGE, SOURCE }: {
        FUNCTION: unknown;
        LANGUAGE: unknown;
        SOURCE: unknown;
    }, util: BlockUtility): void;
    /** Works the items out twice, from the blocks in JavaScript and with the engine, and reports where they differ first. */
    compare(args: StartArgs & Items & {
        TOLERANCE: unknown;
    }, util: BlockUtility): Promise<string>;
    /** For the tasks that start from now on. */
    setTimeLimit({ SECONDS }: {
        SECONDS: unknown;
    }, util?: BlockUtility): void;
    setBuffer({ BUFFER, NUMBERS, TYPE }: Into & {
        NUMBERS: unknown;
        TYPE: unknown;
    }, util?: BlockUtility): void;
    buffer({ BUFFER }: Into): string;
    /** For the blocks of TurboWarp-Arrays and the tasks of TurboWarp-Parallel. */
    bufferArray({ BUFFER }: Into, util: BlockUtility): string;
    bufferItem({ BUFFER, INDEX }: Into & {
        INDEX: unknown;
    }): number | boolean | string;
    bufferLength({ BUFFER }: Into): number;
    replaceItem({ BUFFER, INDEX, VALUE }: Into & {
        INDEX: unknown;
        VALUE: unknown;
    }, util?: BlockUtility): void;
    deleteBuffer({ BUFFER }: Into): void;
    private attempt;
    /** In the `try` of Named Functions the error goes there, and is not kept here. */
    private failed;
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
    /** A result for each item. */
    private each;
    private reduction;
    private request;
    /** What was written by hand for the engine comes before the blocks. */
    private programFor;
    /** The outcome of a task that is done, in the buffer if there is one. */
    private keep;
    private store;
    private callBack;
    private conversionNotes;
    private sourceOf;
    private convert;
    /** A variable that holds a number, as a number or as typed text. */
    private read;
    /** The arrays as they are now. One that is read under two names is copied once. */
    private readArrays;
    private port;
    private forgetOldTasks;
}
export {};
