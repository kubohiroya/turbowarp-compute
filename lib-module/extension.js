import { catchesErrors } from '@kubohiroya/turbowarp-runtime-adapter/ports';
import { installArrays } from '@kubohiroya/turbowarp-arrays/port';
import { extensionConfig } from './config.js';
import definitions from './block-definitions.json' with { type: 'json' };
import { Buffers, MAX_BUFFER, noBuffer } from './buffers.js';
import { checkWat } from './engine-wasm.js';
import { checkWgsl } from './engine-wgsl.js';
import { CONVERSION_NOTES_PORT, noteText, readUses } from './conversion-notes.js';
import { ComputeError } from './errors.js';
import { callFunction, CALL_BLOCKS_PORT, FUNCTION_CALLS_PORT } from './function-port.js';
import { checkNoNeighbor, checkStep, readGrid, wholeSteps } from './grid-input.js';
import { bindArguments, MAX_ITEMS, readCount, readGiven, readItems, readValue } from './input.js';
import { isJapanese, japaneseLabels, japaneseMenuTexts } from './japanese-labels.js';
import { BIT_OPERATIONS, lowerFunction, NUMBER_TYPES, ruleOf } from './lower.js';
import { DEFAULT_TIMEOUT_MS, TaskManager } from './manager.js';
import { makeWorker } from './make-worker.js';
import { checkGpuBytes, snapshot } from './read-arrays.js';
import { checkBlocks, checkCombine, checkCount, checkReduction, MAX_COUNT, submitReduction } from './reduce.js';
import { FOLD_KINDS } from './fold.js';
import { bitOperation, fit } from './scratch-math.js';
import { handwritten } from './signature.js';
import { checkSinglePrecision } from './single-precision.js';
const KEPT_TASKS = 100;
const blockDefinitions = definitions.blocks;
export class ComputeExtension {
    constructor(scratch, manager) {
        this.scratch = scratch;
        this.tasks = new Map();
        /** By the hat of the function and the language. */
        this.implementations = new Map();
        this.timeoutMs = DEFAULT_TIMEOUT_MS;
        this.taskCount = 0;
        this.error = '';
        this.manager = manager ?? new TaskManager({ createWorker: makeWorker });
        this.runtime = scratch.vm?.runtime;
        this.buffers = new Buffers(installArrays(this.runtime ?? {}));
        if (this.runtime) {
            const notes = { notes: (targetId, locale) => this.conversionNotes(targetId, locale) };
            this.runtime[CONVERSION_NOTES_PORT] = notes;
        }
        // The green flag, the stop button and loading another project all stop everything first.
        this.runtime?.on('PROJECT_STOP_ALL', () => this.manager.cancelAll('The project was stopped.'));
        this.runtime?.on('RUNTIME_DISPOSED', () => {
            this.manager.release('The project was closed.');
            this.buffers.clear();
            this.implementations.clear();
            this.timeoutMs = DEFAULT_TIMEOUT_MS;
        });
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
        this.startThenCall(args, () => this.itemsOf(args), util);
    }
    startCount(args, util) {
        this.startThenCall(args, () => this.countOf(args), util);
    }
    startInto(args, util) {
        this.startThenCall(args, () => readGiven(args.ITEMS, this.buffers), util, this.target(args));
    }
    startCollect(args, util) {
        this.startThenCall(args, () => readGiven(args.ITEMS, this.buffers), util, { ...this.target(args), collect: true });
    }
    promiseItems(args, util) {
        return this.startPromise(args, () => this.itemsOf(args), util);
    }
    promiseCount(args, util) {
        return this.startPromise(args, () => this.countOf(args), util);
    }
    promiseInto(args, util) {
        return this.startPromise(args, () => readGiven(args.ITEMS, this.buffers), util, this.target(args));
    }
    promiseCollect(args, util) {
        return this.startPromise(args, () => readGiven(args.ITEMS, this.buffers), util, { ...this.target(args), collect: true });
    }
    startSteps(args, util) {
        this.startThenCall(args, () => readGiven(args.ITEMS, this.buffers), util, { ...this.target(args), grid: this.gridOf(args) });
    }
    promiseSteps(args, util) {
        return this.startPromise(args, () => readGiven(args.ITEMS, this.buffers), util, { ...this.target(args), grid: this.gridOf(args) });
    }
    startSettle(args, util) {
        this.startThenCall(args, () => readGiven(args.ITEMS, this.buffers), util, { ...this.target(args), grid: this.settlingGridOf(args) });
    }
    promiseSettle(args, util) {
        return this.startPromise(args, () => readGiven(args.ITEMS, this.buffers), util, { ...this.target(args), grid: this.settlingGridOf(args) });
    }
    startReduce(args, util) {
        this.startThenCall(args, () => readGiven(args.ITEMS, this.buffers), util, { reduce: args });
    }
    promiseReduce(args, util) {
        return this.startPromise(args, () => readGiven(args.ITEMS, this.buffers), util, { reduce: args });
    }
    /** Only a converted function has cells around its own. */
    neighbor() {
        return '';
    }
    gridOf({ TIMES, AROUND, EDGE }) {
        const { Cast } = this.scratch;
        return { times: Cast.toNumber(TIMES), around: Cast.toNumber(AROUND), edge: Cast.toString(EDGE) };
    }
    settlingGridOf(args) {
        const { Cast } = this.scratch;
        return { ...this.gridOf(args), settle: { back: Cast.toString(args.BACK), within: Cast.toNumber(args.WITHIN) } };
    }
    target({ BUFFER }) {
        return { buffer: this.scratch.Cast.toString(BUFFER) };
    }
    itemsOf({ ITEMS }) {
        const given = readGiven(ITEMS, this.buffers);
        if ('count' in given)
            throw new ComputeError('INVALID_INPUT', 'The items must be a JSON array or a buffer.');
        return given;
    }
    countOf({ COUNT }) {
        return readCount(this.scratch.Cast.toNumber(COUNT));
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
            case 'steps': return task.steps;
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
    implement({ FUNCTION, LANGUAGE, SOURCE }, util) {
        this.attempt(util, () => {
            const language = this.scratch.Cast.toString(LANGUAGE);
            if (language !== 'wat' && language !== 'wgsl')
                throw new ComputeError('INVALID_INPUT', `There is no language ${language}.`);
            const source = this.sourceOf(FUNCTION, util.target.id);
            const text = this.scratch.Cast.toString(SOURCE);
            const key = implementationKey(source, language);
            this.implementations.delete(key);
            if (text.trim() === '')
                return;
            try {
                const program = handwritten(source, language, text);
                if (language === 'wat')
                    checkWat(program);
                else
                    checkWgsl(program);
                this.implementations.set(key, { source: text });
            }
            catch (error) {
                // Kept, so that a start says so and does not quietly use the blocks.
                if (error instanceof ComputeError)
                    this.implementations.set(key, { error });
                throw error;
            }
        });
    }
    /** Works the items out twice, from the blocks in JavaScript and with the engine, and reports where they differ first. */
    async compare(args, util) {
        this.error = '';
        const handles = [];
        try {
            const engine = readEngine(this.scratch.Cast.toString(args.ENGINE));
            const given = readGiven(args.ITEMS, this.buffers);
            const requests = ['js', engine].map((choice) => this.request({ ...args, ENGINE: choice }, given, util.target.id, MAX_BUFFER));
            const [blocks, found] = await Promise.all(requests.map(({ request }) => new Promise((resolve, reject) => {
                handles.push(this.manager.submit(request, { onSettled: (outcome) => {
                        if (outcome.state === 'done')
                            resolve(outcome.values);
                        else
                            reject(new ComputeError(outcome.error.code, `${request.engine === 'js' ? 'Blocks' : 'Engine'}: ${outcome.error.message}`));
                    } }));
            })));
            const tolerance = Math.max(0, this.scratch.Cast.toNumber(args.TOLERANCE));
            const item = blocks.findIndex((value, index) => Math.abs(value - found[index]) > tolerance * Math.max(1, Math.abs(value)));
            if (item < 0)
                return '';
            const shown = (value) => (requests[0].program.result === 'bool' ? value === 1 : value);
            return JSON.stringify({ item, blocks: shown(blocks[item]), engine: shown(found[item]) });
        }
        catch (error) {
            for (const handle of handles)
                handle.cancel();
            this.failed(util, error);
            return JSON.stringify({ error: this.error });
        }
    }
    /** For the tasks that start from now on. */
    setTimeLimit({ SECONDS }, util) {
        this.attempt(util, () => {
            const seconds = this.scratch.Cast.toNumber(SECONDS);
            if (seconds < 0)
                throw new ComputeError('INVALID_INPUT', 'The time limit must be 0 or more seconds.');
            this.timeoutMs = seconds * 1000;
        });
    }
    setBuffer({ BUFFER, NUMBERS, TYPE }, util) {
        this.attempt(util, () => {
            const type = NUMBER_TYPES[this.scratch.Cast.toString(TYPE)] ?? 'num';
            const given = this.itemsOf({ ITEMS: NUMBERS });
            const input = readItems(given, { rule: 'number', type }, MAX_BUFFER);
            if ('items' in input)
                this.buffers.set(this.scratch.Cast.toString(BUFFER), type, input.items, shapeOf(given));
        });
    }
    buffer({ BUFFER }) {
        return JSON.stringify({ $buffer: this.scratch.Cast.toString(BUFFER) });
    }
    /** For the blocks of TurboWarp-Arrays and the tasks of TurboWarp-Parallel. */
    bufferArray({ BUFFER }, util) {
        let array = '';
        this.attempt(util, () => { array = JSON.stringify(this.buffers.toArray(this.scratch.Cast.toString(BUFFER), util.target.id)); });
        return array;
    }
    bufferItem({ BUFFER, INDEX }) {
        return this.buffers.item(this.scratch.Cast.toString(BUFFER), this.scratch.Cast.toNumber(INDEX));
    }
    bufferLength({ BUFFER }) {
        return this.buffers.length(this.scratch.Cast.toString(BUFFER));
    }
    replaceItem({ BUFFER, INDEX, VALUE }, util) {
        this.attempt(util, () => this.buffers.replace(this.scratch.Cast.toString(BUFFER), this.scratch.Cast.toNumber(INDEX), this.scratch.Cast.toNumber(VALUE)));
    }
    deleteBuffer({ BUFFER }) {
        this.buffers.delete(this.scratch.Cast.toString(BUFFER));
    }
    attempt(util, work) {
        this.error = '';
        try {
            work();
        }
        catch (error) {
            this.failed(util, error);
        }
    }
    /** In the `try` of Named Functions the error goes there, and is not kept here. */
    failed(util, error) {
        if (catchesErrors(this.runtime, util?.thread))
            throw error;
        this.error = describe(error);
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
    startThenCall(args, input, util, into) {
        const callee = this.scratch.Cast.toString(args.THEN);
        const targetId = util.target.id;
        this.start(args, input, into, targetId, (outcome, task) => {
            if (outcome.state !== 'cancelled')
                this.callBack(callee, targetId, outcome, task, into);
        });
    }
    startPromise(args, input, util, into) {
        const port = this.port();
        if (!port) {
            this.failed(util, noPort());
            return '';
        }
        return JSON.stringify(port.adopt(new Promise((resolve, reject) => {
            this.start(args, input, into, util.target.id, (outcome) => {
                if (outcome.state === 'done')
                    resolve(outcome.result);
                else
                    reject(new Error(outcome.error));
            });
        })));
    }
    /** Every start makes a task, also one that cannot run, so that its end is always reported the same way. */
    start(args, input, into, targetId, settled) {
        const task = { id: ++this.taskCount, targetId, state: 'queued', progress: 0, engine: '', ms: 0, steps: '', error: '' };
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
            const given = input();
            const work = into?.reduce ? this.reduction(args, given, targetId, into.reduce) : this.each(args, given, targetId, into);
            task.handle = work.submit({
                onStarted: () => { task.state = 'running'; },
                onProgress: (done, total) => { task.progress = Math.floor((done / total) * 100); },
                onSettled: (outcome) => {
                    task.engine = outcome.stats.engine ?? '';
                    task.ms = Math.round(outcome.stats.totalMs * 10) / 10;
                    if (outcome.state === 'done')
                        task.steps = outcome.steps ?? '';
                    finish(outcome.state === 'done' ? work.keep(outcome.values)
                        : { state: outcome.state, error: describe(outcome.error) });
                }
            });
        }
        catch (error) {
            this.error = describe(error);
            queueMicrotask(() => finish({ state: 'failed', error: describe(error) }));
        }
    }
    /** A result for each item. */
    each(args, given, targetId, into) {
        const { request, program, source } = this.request(args, given, targetId, into ? MAX_BUFFER : MAX_ITEMS, into);
        return {
            submit: (callbacks) => this.manager.submit(request, callbacks),
            keep: (values) => this.keep(values, program, source, into, shapeOf(given))
        };
    }
    reduction(args, given, targetId, { COMBINE, INITIAL }) {
        const engine = readEngine(this.scratch.Cast.toString(args.ENGINE)), gpu = engine === 'webgpu';
        const make = this.programFor(args.FUNCTION, engine, targetId), combine = this.programFor(COMBINE, engine, targetId);
        const { program } = make, { program: combined } = combine;
        for (const each of [make, combine])
            checkNoNeighbor(each.source, each);
        checkBlocks(make.source, program);
        checkBlocks(combine.source, combined);
        checkReduction(make.source, program, combine.source, combined);
        const { bindings, args: values, itemRule } = bindArguments(make.source, program.params, args.ARGS, 'count' in given);
        const taken = combined.params.map(({ name }) => ruleOf(combine.source, name));
        const initial = readValue(INITIAL, { rule: taken[0], type: combined.result }, 'The initial value');
        const input = readItems(given, itemRule, 'count' in given ? MAX_COUNT : MAX_BUFFER);
        if ('count' in input)
            checkCount(make.source, program, bindings, input.count, gpu);
        // Together, so that an array which both read is copied once.
        const arrays = this.readArrays([...make.arrays, ...combine.arrays], gpu);
        const made = { outer: make.outer.map((variable) => this.read(variable)), arrays: arrays.slice(0, make.arrays.length) };
        const joined = { outer: combine.outer.map((variable) => this.read(variable)), arrays: arrays.slice(make.arrays.length) };
        if (gpu) {
            checkSinglePrecision(program, input, values, made.outer, bindings);
            checkSinglePrecision(combined, { count: 0 }, [initial], joined.outer, [{ arg: 0 }]);
            const items = 'items' in input ? [{ kind: FOLD_KINDS[itemRule.type], numbers: input.items, rows: 0, columns: 0 }] : [];
            checkGpuBytes([...arrays, ...items]);
        }
        const isWhole = ({ returns }) => returns?.type === 'integer';
        return {
            submit: (callbacks) => submitReduction(this.manager, {
                make: { program, ...made, bindings, args: values, itemType: itemRule.type, whole: isWhole(make.source) || taken[1] === 'integer' },
                combine: { program: combined, ...joined, whole: isWhole(combine.source) || taken[0] === 'integer' },
                initial, input, engine, timeoutMs: this.timeoutMs
            }, callbacks),
            keep: ([value]) => ({ state: 'done', result: combined.result === 'bool' ? value === 1 : value })
        };
    }
    request(args, given, targetId, max, into) {
        const engine = readEngine(this.scratch.Cast.toString(args.ENGINE));
        const { source, program: converted, outer: variables, arrays: sources, neighbor } = this.programFor(args.FUNCTION, engine, targetId);
        const collect = into?.collect;
        let program = converted;
        const grid = into?.grid && readGrid(into.grid, shapeOf(given));
        if (!grid)
            checkNoNeighbor(source, { neighbor });
        if (collect)
            checkCondition(source, program);
        const { bindings, args: values, itemRule } = bindArguments(source, program.params, args.ARGS, 'count' in given);
        if (grid) {
            checkStep(source, program, itemRule);
            program = wholeSteps(program, itemRule);
        }
        const outer = variables.map((variable) => this.read(variable));
        const input = readItems(given, itemRule, max);
        if (engine === 'webgpu')
            checkSinglePrecision(program, input, values, outer, bindings);
        const arrays = this.readArrays(sources, engine === 'webgpu');
        if (engine === 'webgpu')
            checkGpuBytes(arrays);
        const reading = arrays.length > 0;
        return {
            request: {
                kernel: { program, bindings, ...(collect ? { collect } : {}), ...(grid ? { grid: grid.rule } : {}), ...(reading ? { arrays: arrays.map(({ kind }) => kind) } : {}) }, input, args: values, outer,
                ...(reading ? { arrays } : {}), ...(grid ? { grid: grid.size } : {}), engine, timeoutMs: this.timeoutMs
            }, program, source
        };
    }
    /** What was written by hand for the engine comes before the blocks. */
    programFor(name, engine, targetId) {
        const source = this.sourceOf(name, targetId);
        const language = engine === 'webgpu' ? 'wgsl' : 'wat';
        const written = engine === 'js' ? undefined : this.implementations.get(implementationKey(source, language));
        if (!written)
            return this.convert(name, targetId);
        if ('error' in written)
            throw written.error;
        return { source, program: handwritten(source, language, written.source), outer: [], arrays: [] };
    }
    /** The outcome of a task that is done, in the buffer if there is one. */
    keep(values, program, source, into, shape) {
        if (into?.collect)
            return this.store(into.buffer, 'u32', values, undefined);
        const item = ['num', 'f32'].includes(program.result) && source.returns?.type === 'integer' ? firstFraction(values) : -1;
        if (item >= 0) {
            return { state: 'failed', error: describe(new ComputeError('NUMERIC', `Item ${item} (from 0) gives ${values[item]}, not a whole number.`, { item })) };
        }
        if (!into)
            return { state: 'done', result: program.result === 'bool' ? Array.from(values, (value) => value === 1) : [...values] };
        return this.store(into.buffer, program.result, values, shape);
    }
    store(name, type, values, shape) {
        try {
            this.buffers.set(name, type, values, shape);
            return { state: 'done', result: name };
        }
        catch (error) {
            return { state: 'failed', error: describe(error) };
        }
    }
    callBack(callee, targetId, outcome, task, into) {
        const port = this.port();
        // A clone may have been deleted before a task that could not start was reported.
        if (!port || !this.runtime?.getTargetById(targetId))
            return;
        const all = {
            result: outcome.state === 'done' ? outcome.result : into ? '' : [], error: outcome.state === 'done' ? '' : outcome.error, task: task.id
        };
        const declared = port.resolve(callee, targetId)?.parameters.properties ?? {};
        const args = Object.fromEntries(Object.entries(all).filter(([name]) => Object.hasOwn(declared, name)));
        void callFunction(port, callee, args, targetId).then((failure) => {
            if (failure !== undefined)
                this.error = `The function to call afterwards failed: ${failure}`;
        });
    }
    conversionNotes(targetId, locale) {
        const notes = new Map();
        if (!this.runtime || !this.port())
            return [];
        const originals = this.runtime.targets.filter(({ isOriginal }) => isOriginal !== false);
        for (const { callee, targetId: from, collect, plain, combine } of readUses(originals, extensionConfig.id)) {
            let source;
            try {
                source = this.port()?.resolve(callee, from);
                if (!source)
                    continue;
                const lowered = this.convert(callee, from);
                if (collect)
                    checkCondition(source, lowered.program);
                if (plain)
                    checkNoNeighbor(source, lowered);
                if (combine)
                    checkCombine(source, lowered.program);
            }
            catch (error) {
                // A definition that Named Functions itself refuses is for that extension to report.
                if (!source || !(error instanceof ComputeError))
                    continue;
                // What is wrong with a definition as a whole is said at its hat.
                const place = error.place.blockId && error.place.targetId ? error.place : source;
                if (place.targetId === targetId && !notes.has(place.blockId)) {
                    notes.set(place.blockId, { blockId: place.blockId, message: noteText(callee, error, locale) });
                }
            }
        }
        return [...notes.values()];
    }
    sourceOf(name, targetId) {
        const port = this.port();
        if (!port)
            throw noPort();
        const callee = this.scratch.Cast.toString(name);
        const source = port.resolve(callee, targetId);
        if (!source)
            throw new ComputeError('INVALID_INPUT', `There is no function ${callee} here.`);
        return source;
    }
    convert(name, targetId) {
        const source = this.sourceOf(name, targetId);
        const port = this.port();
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
    /** The arrays as they are now. One that is read under two names is copied once. */
    readArrays(sources, gpu) {
        const copies = new Map();
        return sources.map((source) => {
            const { name, variable } = source;
            const value = variable && this.runtime?.getTargetById(variable.targetId)?.lookupVariableById(variable.id)?.value;
            const found = variable ? this.buffers.given(value) : this.buffers.get(name);
            if (!found)
                throw noBuffer(name);
            const taken = snapshot(source, found, gpu, copies.get(found.numbers));
            copies.set(found.numbers, taken);
            return taken;
        });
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
/** A loop, as `findIndex` takes several times as long for millions of numbers. */
function firstFraction(values) {
    for (let index = 0; index < values.length; index++)
        if (!Number.isInteger(values[index]))
            return index;
    return -1;
}
/** There is one result for each item. So a picture or a table stays one. */
const shapeOf = (given) => ('buffer' in given ? given.buffer.shape : undefined);
/** Clones share the blocks of their sprite, and so what was written for them. */
const implementationKey = ({ blockId }, language) => `${language} ${blockId}`;
function readEngine(value) {
    if (value === 'auto' || value === 'wasm' || value === 'js' || value === 'webgpu')
        return value;
    throw new ComputeError('INVALID_INPUT', `There is no engine ${value}.`);
}
function checkCondition({ name, targetId, blockId }, { result }) {
    if (result === 'bool')
        return;
    const reason = `To collect numbers, ${name} has to return true or false, not a number`;
    throw new ComputeError('NOT_CONVERTIBLE', `${reason}.`, {
        targetId, blockId, reason, japanese: `番号を集めるには、${name} は数ではなく、真か偽を返さなければなりません`
    });
}
const noPort = () => new ComputeError('UNAVAILABLE', 'Add TurboWarp-Named-Functions 0.22.0 or newer to the project.');
function describe(error) {
    // The errors of TurboWarp-Arrays have codes, too, but may come from a copy of it in another extension.
    if (error instanceof Error && 'code' in error)
        return `${String(error.code)}: ${error.message}`;
    return String(error);
}
