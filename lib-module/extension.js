import { extensionConfig } from './config.js';
import definitions from './block-definitions.json' with { type: 'json' };
import { ComputeError } from './errors.js';
import { CALL_BLOCKS_PORT, FUNCTION_CALLS_PORT } from './function-port.js';
import { bindArguments, readCount, readItems } from './input.js';
import { isJapanese, japaneseLabels, japaneseMenuTexts } from './japanese-labels.js';
import { BIT_OPERATIONS, lowerFunction, NUMBER_TYPES } from './lower.js';
import { TaskManager } from './manager.js';
import { makeWorker } from './make-worker.js';
import { bitOperation, fit } from './scratch-math.js';
import { checkSinglePrecision } from './single-precision.js';
const KEPT_TASKS = 100;
const blockDefinitions = definitions.blocks;
export class ComputeExtension {
    constructor(scratch, manager) {
        this.scratch = scratch;
        this.tasks = new Map();
        this.taskCount = 0;
        this.error = '';
        this.manager = manager ?? new TaskManager({ createWorker: makeWorker });
        this.runtime = scratch.vm?.runtime;
        // The green flag, the stop button and loading another project all stop everything first.
        this.runtime?.on('PROJECT_STOP_ALL', () => this.manager.cancelAll('The project was stopped.'));
        this.runtime?.on('RUNTIME_DISPOSED', () => this.manager.release('The project was closed.'));
        this.runtime?.on('targetWasRemoved', (target) => {
            for (const task of this.tasks.values()) {
                if (task.targetId === target.id)
                    task.handle?.cancel('The sprite that started the task is gone.');
            }
        });
    }
    getInfo() {
        const japanese = isJapanese(this.scratch.translate);
        const menus = definitions.menus;
        const menuText = (text) => (japanese ? japaneseMenuTexts[text] : undefined) ?? this.scratch.translate(text);
        return {
            id: extensionConfig.id,
            name: this.scratch.translate(definitions.extensionName),
            docsURI: extensionConfig.docsURI,
            blockIconURI: extensionConfig.blockIconURI,
            blocks: blockDefinitions.map((block) => ({
                opcode: block.opcode,
                blockType: this.scratch.BlockType[block.blockType],
                text: (japanese ? japaneseLabels[block.opcode] : undefined) ?? this.scratch.translate(block.text),
                arguments: Object.fromEntries(Object.entries(block.arguments).map(([name, { type, ...rest }]) => [name, { type: this.scratch.ArgumentType[type], ...rest }]))
            })),
            menus: Object.fromEntries(Object.entries(menus).map(([name, { acceptReporters, items }]) => [name, {
                    acceptReporters,
                    items: items.map((item) => {
                        const { text, value } = typeof item === 'string' ? { text: item, value: item } : item;
                        return { text: menuText(text), value };
                    })
                }]))
        };
    }
    startItems(args, util) {
        this.startThenCall(args, (rule) => readItems(args.ITEMS, rule), false, util);
    }
    startCount(args, util) {
        this.startThenCall(args, () => readCount(this.scratch.Cast.toNumber(args.COUNT)), true, util);
    }
    promiseItems(args, util) {
        return this.startPromise(args, (rule) => readItems(args.ITEMS, rule), false, util);
    }
    promiseCount(args, util) {
        return this.startPromise(args, () => readCount(this.scratch.Cast.toNumber(args.COUNT)), true, util);
    }
    lastTask() {
        return this.taskCount || '';
    }
    taskInfo({ TASK, INFO }) {
        const task = this.tasks.get(this.scratch.Cast.toNumber(TASK));
        if (!task)
            return '';
        switch (this.scratch.Cast.toString(INFO)) {
            case 'state': return task.state;
            case 'progress': return task.progress;
            case 'engine': return task.engine;
            case 'time': return task.ms;
            case 'error': return task.error;
            default: return '';
        }
    }
    cancelTask({ TASK }) {
        this.tasks.get(this.scratch.Cast.toNumber(TASK))?.handle?.cancel();
    }
    canConvert({ FUNCTION }, util) {
        try {
            this.convert(FUNCTION, util.target.id);
            this.error = '';
            return true;
        }
        catch (error) {
            this.error = describe(error);
            return false;
        }
    }
    convertNumber({ VALUE, TYPE }) {
        return this.into(VALUE, TYPE);
    }
    bitwise({ A, OPERATION, B, TYPE }) {
        const type = this.scratch.Cast.toString(TYPE) === 'u32' ? 'u32' : 'i32';
        const name = BIT_OPERATIONS[this.scratch.Cast.toString(OPERATION)] ?? 'and';
        return bitOperation(name, type, this.into(A, type), this.into(B, type));
    }
    /** The same as a converted function does. */
    into(value, type) {
        const name = this.scratch.Cast.toString(type);
        return fit[NUMBER_TYPES[name] ?? 'num'](this.scratch.Cast.toNumber(value));
    }
    lastError() {
        return this.error;
    }
    startThenCall(args, input, counted, util) {
        const callee = this.scratch.Cast.toString(args.THEN);
        const targetId = util.target.id;
        void this.start(args, input, counted, targetId, (outcome, task) => {
            if (outcome.state !== 'cancelled')
                this.callBack(callee, targetId, outcome, task);
        });
    }
    startPromise(args, input, counted, util) {
        const port = this.port();
        if (!port) {
            this.error = describe(noPort());
            return '';
        }
        return JSON.stringify(port.adopt(new Promise((resolve, reject) => {
            this.start(args, input, counted, util.target.id, (outcome) => {
                if (outcome.state === 'done')
                    resolve(outcome.result);
                else
                    reject(new Error(outcome.error));
            });
        })));
    }
    /** Every start makes a task, also one that cannot run, so that its end is always reported the same way. */
    start(args, input, counted, targetId, settled) {
        const task = { id: ++this.taskCount, targetId, state: 'queued', progress: 0, engine: '', ms: 0, error: '' };
        this.tasks.set(task.id, task);
        this.forgetOldTasks();
        const finish = (outcome) => {
            delete task.handle;
            task.state = outcome.state;
            if (outcome.state === 'done')
                task.progress = 100;
            else
                task.error = outcome.error;
            settled(outcome, task);
        };
        this.error = '';
        try {
            const { source, program, outer: variables } = this.convert(args.FUNCTION, targetId);
            const { bindings, args: values, itemRule } = bindArguments(source, program.params, args.ARGS, counted);
            const engine = readEngine(this.scratch.Cast.toString(args.ENGINE));
            const outer = variables.map((variable) => this.read(variable));
            const items = input(itemRule);
            if (engine === 'webgpu')
                checkSinglePrecision(program, items, values, outer, bindings);
            task.handle = this.manager.submit({ kernel: { program, bindings }, input: items, args: values, outer, engine }, {
                onStarted: () => { task.state = 'running'; },
                onProgress: (done, total) => { task.progress = Math.floor((done / total) * 100); },
                onSettled: (outcome) => {
                    task.engine = outcome.stats.engine ?? '';
                    task.ms = Math.round(outcome.stats.totalMs * 10) / 10;
                    finish(outcome.state === 'done' ? results(outcome.values, program, source)
                        : { state: outcome.state, error: describe(outcome.error) });
                }
            });
        }
        catch (error) {
            this.error = describe(error);
            queueMicrotask(() => finish({ state: 'failed', error: describe(error) }));
        }
    }
    callBack(callee, targetId, outcome, task) {
        const port = this.port();
        // A clone may have been deleted before a task that could not start was reported.
        if (!port || !this.runtime?.getTargetById(targetId))
            return;
        const all = {
            result: outcome.state === 'done' ? outcome.result : [], error: outcome.state === 'done' ? '' : outcome.error, task: task.id
        };
        const declared = port.resolve(callee, targetId)?.parameters.properties ?? {};
        const args = Object.fromEntries(Object.entries(all).filter(([name]) => Object.hasOwn(declared, name)));
        port.call(callee, args, targetId).catch((error) => {
            this.error = `The function to call afterwards failed: ${error instanceof Error ? error.message : String(error)}`;
        });
    }
    convert(name, targetId) {
        const port = this.port();
        if (!port)
            throw noPort();
        const callee = this.scratch.Cast.toString(name);
        const source = port.resolve(callee, targetId);
        if (!source)
            throw new ComputeError('INVALID_INPUT', `There is no function ${callee} here.`);
        const calls = this.runtime[CALL_BLOCKS_PORT];
        return { source, ...lowerFunction(source, {
                port, callOpcode: calls?.opcode, blocksOf: (id) => this.runtime?.getTargetById(id)?.blocks._blocks ?? {}
            }) };
    }
    /** A variable that holds a number, as a number or as typed text. */
    read({ targetId, id, name }) {
        const value = this.runtime?.getTargetById(targetId)?.lookupVariableById(id)?.value;
        const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
        if (typeof number !== 'number' || !Number.isFinite(number)) {
            throw new ComputeError('INVALID_INPUT', `The variable ${name} must hold a number.`);
        }
        return number;
    }
    port() {
        return this.runtime?.[FUNCTION_CALLS_PORT];
    }
    forgetOldTasks() {
        for (const task of this.tasks.values()) {
            if (this.tasks.size <= KEPT_TASKS)
                return;
            if (task.state !== 'queued' && task.state !== 'running')
                this.tasks.delete(task.id);
        }
    }
}
function results(values, program, source) {
    if (program.result === 'bool')
        return { state: 'done', result: Array.from(values, (value) => value === 1) };
    const item = source.returns?.type === 'integer' ? values.findIndex((value) => !Number.isInteger(value)) : -1;
    if (item < 0)
        return { state: 'done', result: [...values] };
    return {
        state: 'failed',
        error: describe(new ComputeError('NUMERIC', `Item ${item} (from 0) gives ${values[item]}, not a whole number.`, { item }))
    };
}
function readEngine(value) {
    if (value === 'auto' || value === 'wasm' || value === 'js' || value === 'webgpu')
        return value;
    throw new ComputeError('INVALID_INPUT', `There is no engine ${value}.`);
}
const noPort = () => new ComputeError('UNAVAILABLE', 'Add TurboWarp-Named-Functions 0.22.0 or newer to the project.');
function describe(error) {
    if (error instanceof ComputeError)
        return `${error.code}: ${error.message}`;
    return String(error);
}
