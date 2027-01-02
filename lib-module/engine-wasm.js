import { paddedLength, stepThrough } from './grid.js';
import { isHandwritten, isInteger, typeOf } from './ir.js';
import { layOut } from './read-arrays.js';
import { fit, scratchMath, scratchMod } from './scratch-math.js';
import { assembleWat, compileError, signatureText, TYPE_CODES, WAT_TYPES } from './wat.js';
const F64 = 0x7c, F32 = 0x7d, I32 = 0x7f, VOID = 0x40;
const GET = 0x20, SET = 0x21, TEE = 0x22, CALL = 0x10, END = 0x0b, RETURN = 0x0f, UNREACHABLE = 0x00;
const BLOCK = 0x02, LOOP = 0x03, IF = 0x04, ELSE = 0x05, BR = 0x0c, BR_IF = 0x0d, SELECT = 0x1b;
const I32_CONST = 0x41, I32_EQZ = 0x45, I32_GE = 0x4e, I32_ADD = 0x6a, I32_AND = 0x71, I32_OR = 0x72;
const F64_EQ = 0x61, F64_NE = 0x62, F64_LT = 0x63, F64_GT = 0x64, F64_LE = 0x65, F64_GE = 0x66;
const F64_ADD = 0xa0, F64_SUB = 0xa1, F64_COPYSIGN = 0xa6, F64_OF_I32 = 0xb7;
const NATIVE = { abs: 0x99, ceiling: 0x9b, floor: 0x9c, sqrt: 0x9f };
const ARITHMETIC = { add: F64_ADD, subtract: F64_SUB, multiply: 0xa2, divide: 0xa3 };
const COMPARISON = { lt: F64_LT, gt: F64_GT, equals: F64_EQ };
// The same for 32 bits.
const PROMOTE = 0xbb, DEMOTE = 0xb6, F32_EQ = 0x5b, F32_NE = 0x5c;
const NATIVE32 = { abs: 0x8b, ceiling: 0x8d, floor: 0x8e, sqrt: 0x91 };
const ARITHMETIC32 = { add: 0x92, subtract: 0x93, multiply: 0x94, divide: 0x95 };
const I32_NE = 0x47, I32_LT = 0x48, I32_SUB = 0x6b, I32_XOR = 0x73, I32_REM = 0x6f, U32_REM = 0x70;
const INTEGER = { add: I32_ADD, subtract: I32_SUB, multiply: 0x6c };
const INTEGER_COMPARISON = { i32: { lt: I32_LT, gt: 0x4a, equals: 0x46 }, u32: { lt: 0x49, gt: 0x4b, equals: 0x46 } };
const BITS = { and: I32_AND, or: I32_OR, xor: I32_XOR, left: 0x74 };
const F64_ABS = 0x99, I32_OF_F64 = 0xaa, U32_OF_F64 = 0xab, F64_OF_U32 = 0xb8;
/** From a type to f64. A boolean is 1 or 0. */
const TO_F64 = { num: [], f32: [PROMOTE], i32: [F64_OF_I32], u32: [F64_OF_U32], bool: [F64_OF_I32] };
/** Only for values that are known to fit. */
const OF_F64 = {
    num: [], f32: [DEMOTE], i32: [I32_OF_F64], u32: [U32_OF_F64], bool: [I32_OF_F64]
};
/** Instructions that load a number of an array and make it f64, with the bytes it takes as a power of 2. */
const LOADS = {
    f64: { size: 3, code: [0x2b, 3, 0] }, f32: { size: 2, code: [0x2a, 2, 0, PROMOTE] },
    i32: { size: 2, code: [0x28, 2, 0, F64_OF_I32] }, u32: { size: 2, code: [0x28, 2, 0, F64_OF_U32] },
    i16: { size: 1, code: [0x2e, 1, 0, F64_OF_I32] }, u16: { size: 1, code: [0x2f, 1, 0, F64_OF_I32] },
    i8: { size: 0, code: [0x2c, 0, 0, F64_OF_I32] }, u8: { size: 0, code: [0x2d, 0, 0, F64_OF_I32] }
};
const ARRAY_GLOBALS = ['address', 'length', 'rows', 'columns'];
const PAGE = 65536;
export function compileWasm(kernel) {
    const { program, bindings, arrays = [] } = kernel;
    if (isHandwritten(program))
        return compileHandwritten({ program, bindings });
    const imported = [];
    const importIndex = (name, arity, apply) => {
        const found = imported.findIndex((entry) => entry.name === name);
        return found >= 0 ? found : imported.push({ name, arity, apply }) - 1;
    };
    const functions = [...program.functions, program];
    // Imports come first in the numbering of functions. The first round finds them all, the second uses them.
    const compileAll = () => functions.map((body) => ({
        params: body.params.map(({ type }) => wasmType(type)), results: [wasmType(body.result)],
        body: compileFunction(body, importIndex, (index) => imported.length + index, program.outer, arrays, kernel.grid?.around)
    }));
    compileAll();
    const compiled = compileAll();
    return {
        bytes: assemble(kernel, compiled, imported, functions.length - 1, program.outer),
        imports: Object.fromEntries(imported.map(({ name, apply }) => [name, apply]))
    };
}
function compileHandwritten({ program, bindings }) {
    const functions = assembleWat(program.source);
    const at = functions.length === 1 ? 0 : functions.findIndex(({ name }) => name === '$kernel');
    if (at < 0)
        throw compileError(functions.length ? 'One of the functions must have the name $kernel.' : 'There is no function.');
    const { params, results, line } = functions[at];
    const found = signatureText(params, results.join(' '));
    const expected = signatureText(program.params.map(({ type }) => WAT_TYPES[type]), WAT_TYPES[program.result]);
    if (found !== expected)
        throw compileError(`The function is ${found}, but its definition needs ${expected}.`, line);
    const compiled = functions.map((made) => ({
        params: made.params.map((type) => TYPE_CODES[type]), results: made.results.map((type) => TYPE_CODES[type]),
        body: functionBody(made.locals.map((type) => TYPE_CODES[type]), made.code)
    }));
    const map = { end: 0 };
    const bytes = assemble({ program, bindings }, compiled, [], at, 0, map);
    return {
        bytes, imports: {},
        lineAt(offset) {
            let end = map.end;
            for (let index = functions.length - 1; index >= 0; index--) {
                const start = end - compiled[index].body.length;
                const { code, lines, line: first } = functions[index];
                // The code stands before the `end` that closes the function.
                if (offset >= start)
                    return lines.filter(({ at: from }) => end - 1 - code.length + from <= offset).at(-1)?.line ?? first;
                end = start;
            }
            return undefined;
        }
    };
}
/** Checks the source of a handwritten function without running it. */
export function checkWat(program) {
    const { bytes, lineAt } = compileWasm({ program, bindings: program.params.map((_, arg) => ({ arg })) });
    if (WebAssembly.validate(bytes))
        return;
    let message = 'The function is not valid WebAssembly.';
    try {
        new WebAssembly.Module(bytes);
    }
    catch (error) {
        message = String(error.message);
    }
    // The place is part of the text in Chromium and Safari does without. What stands before it is about the module.
    const offset = /@\+(\d+)/u.exec(message)?.[1];
    const detail = message.replace(/^.*?failed: /u, '').replace(/ @\+\d+$/u, '');
    throw compileError(detail, offset === undefined ? undefined : lineAt?.(Number(offset)));
}
const wasmType = (type) => (type === 'num' ? F64 : type === 'f32' ? F32 : I32);
/** Puts `map` after the functions. The end of the last function is noted in `place`. */
function assemble({ program: { params, result }, bindings, arrays = [], grid }, functions, imported, kernel, outerCount, place) {
    // map's own parameters: 0 count, 1 start, 2 input, 3 output, 4... arguments. Its locals are the position and a result.
    const argCount = bindings.reduce((most, binding) => (typeof binding === 'object' ? Math.max(most, binding.arg + 1) : most), 0);
    const at = 4 + argCount + outerCount;
    const outer = Array.from({ length: outerCount }, (_, index) => index);
    const position = [GET, 1, GET, ...u32(at), F64_OF_I32, F64_ADD];
    const pass = bindings.flatMap((binding, index) => {
        const value = binding === 'index' ? position
            : binding === 'item' ? [GET, 2, 0x2b, 3, 0] : [GET, ...u32(4 + binding.arg)];
        return [...value, ...OF_F64[params[index].type]];
    });
    const advance = (local, by) => [GET, ...u32(local), I32_CONST, by, I32_ADD, SET, ...u32(local)];
    // Functions made from blocks look at their results themselves.
    const checked = !place || !['num', 'f32'].includes(result) ? [] : [
        TEE, ...u32(at + 1), GET, ...u32(at + 1), F64_SUB, ...f64(0), F64_NE, IF, VOID, UNREACHABLE, END, GET, ...u32(at + 1)
    ];
    const mapBody = functionBody([I32, F64], [
        ...outer.flatMap((index) => [GET, ...u32(4 + argCount + index), 0x24, ...u32(1 + index)]),
        BLOCK, VOID, LOOP, VOID, GET, ...u32(at), GET, 0, I32_GE, BR_IF, 1,
        GET, ...u32(at), 0x24, 0,
        ...(grid ? [GET, 2, 0x24, ...u32(arrayGlobal(outerCount, arrays.length, 0))] : []),
        GET, 3, ...pass, CALL, ...u32(imported.length + kernel), ...TO_F64[result], ...checked, 0x39, 3, 0,
        ...advance(2, 8), ...advance(3, 8), ...advance(at, 1), BR, 0, END, END
    ]);
    const types = [
        functionType([F64], [F64]),
        functionType([F64, F64], [F64]),
        ...functions.map((made) => functionType(made.params, made.results)),
        functionType([I32, F64, I32, I32, ...Array(argCount + outerCount).fill(F64)], [])
    ];
    const bytes = new Uint8Array([
        0x00, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
        ...section(1, types),
        ...section(2, imported.map(({ name, arity }) => [...text('m'), ...text(name), 0, arity - 1])),
        ...section(3, [...functions, 'map'].map((_, index) => u32(2 + index))),
        ...section(5, [[0, 1]]),
        ...section(6, [[I32, 1, I32_CONST, 0, END], ...outer.map(() => [F64, 1, ...f64(0), END]),
            ...Array.from({ length: 1 + arrays.length * ARRAY_GLOBALS.length + (grid ? 2 : 0) }, () => [I32, 1, I32_CONST, 0, END])]),
        ...section(7, [
            [...text('map'), 0, ...u32(imported.length + functions.length)], [...text('memory'), 2, 0], [...text('at'), 3, 0],
            [...text('outside'), 3, ...u32(1 + outerCount)],
            ...arrays.flatMap((_, array) => ARRAY_GLOBALS.map((name, index) => [...text(`${name}${array}`), 3, ...u32(arrayGlobal(outerCount, array, index))])),
            ...(grid ? [[...text('stride'), 3, ...u32(arrayGlobal(outerCount, arrays.length, 1))]] : [])
        ]),
        ...section(10, [...functions.map(({ body }) => body), mapBody])
    ]);
    if (place)
        place.end = bytes.length - mapBody.length;
    return bytes;
}
const arrayGlobal = (outerCount, array, index) => 2 + outerCount + array * ARRAY_GLOBALS.length + index;
function compileFunction({ params, locals, body }, importIndex, functionIndex, outerCount, arrays, around = 0) {
    // Three numbers of 64 bits, one of 32 and two integers for passing. The counters of repeat loops follow them.
    const firstLocal = params.length;
    const x = firstLocal + locals.length, y = x + 1, z = x + 2, single = x + 3, m = x + 4, n = x + 5;
    let counters = 0;
    /** The value, or a stop. x - x is 0 for every finite number and nothing else. */
    const finite = (node) => {
        const value = expression(node);
        if (typeOf(node) === 'f32') {
            return [...value, TEE, ...u32(single), GET, ...u32(single), ARITHMETIC32.subtract, ...f32(0), F32_NE, IF, VOID, UNREACHABLE, END,
                GET, ...u32(single)];
        }
        if (typeOf(node) !== 'num')
            return value;
        return [...value, TEE, ...u32(x), GET, ...u32(x), F64_SUB, ...f64(0), F64_NE, IF, VOID, UNREACHABLE, END, GET, ...u32(x)];
    };
    /** The value, or 0 for one that is not a number. */
    const usable = (value) => {
        const code = expression(value);
        if (alwaysNumber(value))
            return code;
        if (typeOf(value) === 'f32') {
            return [...code, SET, ...u32(single), GET, ...u32(single), ...f32(0), GET, ...u32(single), GET, ...u32(single), F32_EQ, SELECT];
        }
        return [...code, SET, ...u32(x), GET, ...u32(x), ...f64(0), GET, ...u32(x), GET, ...u32(x), F64_EQ, SELECT];
    };
    const arrayInfo = (array, what) => [0x23, ...u32(arrayGlobal(outerCount, array, ARRAY_GLOBALS.indexOf(what)))];
    /** A place as an integer, or a stop if there is none. What is no number fails every comparison. */
    const place = (at, array, limit) => [
        ...expression(at), TEE, ...u32(x), ...f64(0), F64_GE, GET, ...u32(x), ...arrayInfo(array, limit), F64_OF_U32, F64_LT, I32_AND,
        GET, ...u32(x), NATIVE.floor, GET, ...u32(x), F64_EQ, I32_AND,
        I32_EQZ, IF, VOID, I32_CONST, 1, 0x24, ...u32(1 + outerCount), UNREACHABLE, END, GET, ...u32(x), U32_OF_F64
    ];
    /** How far a neighbour is, as an integer, or a stop if that is too far. */
    const offset = (value) => [
        ...expression(value), TEE, ...u32(x), F64_ABS, ...f64(around), F64_LE, GET, ...u32(x), NATIVE.floor, GET, ...u32(x), F64_EQ, I32_AND,
        I32_EQZ, IF, VOID, I32_CONST, 1, 0x24, ...u32(1 + outerCount), UNREACHABLE, END, GET, ...u32(x), I32_OF_F64
    ];
    /** The same as f64, for what has no form of its own for 32 bits. */
    const wide = (value) => [...usable(value), ...TO_F64[typeOf(value)]];
    function expression(node) {
        switch (node.op) {
            case 'const': return node.type === 'f32' ? f32(node.value)
                : node.type === 'i32' || node.type === 'u32' ? i32(node.value) : f64(node.value);
            case 'true': return [I32_CONST, 1];
            case 'false': return [I32_CONST, 0];
            case 'param': return [GET, ...u32(node.index)];
            case 'local': return [GET, ...u32(firstLocal + node.index)];
            case 'number': return [...expression(node.value), ...(isInteger(typeOf(node)) ? [] : [F64_OF_I32, ...OF_F64[typeOf(node)]])];
            case 'convert': return convert(node.value, node.type);
            case 'outer': return [0x23, ...u32(1 + node.index)];
            case 'size': return [...arrayInfo(node.array, node.what), F64_OF_U32];
            case 'read': {
                const { array, at: [first, second], channel } = node;
                const { size, code: load } = LOADS[arrays[array]];
                return [
                    ...arrayInfo(array, 'address'),
                    ...(!second ? place(first, array, 'length') : [
                        ...place(first, array, 'rows'), ...arrayInfo(array, 'columns'), INTEGER.multiply, ...place(second, array, 'columns'), I32_ADD
                    ]),
                    ...(channel === undefined ? [] : [I32_CONST, 2, BITS.left, I32_CONST, channel, I32_ADD]),
                    // What makes it a 64-bit number comes after the three bytes that load it.
                    I32_CONST, size, BITS.left, I32_ADD, ...(node.type ? load.slice(0, 3) : load)
                ];
            }
            case 'neighbor': return [
                0x23, ...u32(arrayGlobal(outerCount, arrays.length, 0)),
                ...offset(node.down), 0x23, ...u32(arrayGlobal(outerCount, arrays.length, 1)), INTEGER.multiply, I32_ADD,
                ...offset(node.right), I32_CONST, 3, BITS.left, I32_ADD, ...LOADS.f64.code
            ];
            case 'checked': return [
                ...finite(node.value), ...(!node.whole ? [] : typeOf(node) === 'f32'
                    ? [NATIVE32.floor, GET, ...u32(single), F32_NE, IF, VOID, UNREACHABLE, END, GET, ...u32(single)]
                    : [NATIVE.floor, GET, ...u32(x), F64_NE, IF, VOID, UNREACHABLE, END, GET, ...u32(x)])
            ];
            case 'call': return [...node.args.flatMap(expression), CALL, ...u32(functionIndex(node.index))];
            case 'not': return [...expression(node.value), I32_EQZ];
            case 'and': return [...expression(node.left), ...expression(node.right), I32_AND];
            case 'or': return [...expression(node.left), ...expression(node.right), I32_OR];
            case 'add':
            case 'subtract':
            case 'multiply':
            case 'divide':
                // Integers are divided as numbers without a type.
                return [...usable(node.left), ...usable(node.right), isInteger(typeOf(node)) && node.op !== 'divide' ? INTEGER[node.op]
                        : typeOf(node) === 'f32' ? ARITHMETIC32[node.op] : ARITHMETIC[node.op]];
            case 'mod': {
                const type = typeOf(node);
                // Both stop when dividing by 0.
                if (type === 'u32')
                    return [...expression(node.left), ...expression(node.right), U32_REM];
                if (type === 'i32') {
                    return [
                        ...expression(node.left), ...expression(node.right), TEE, ...u32(m), I32_REM, TEE, ...u32(n), GET, ...u32(m), I32_ADD,
                        GET, ...u32(n),
                        GET, ...u32(n), I32_CONST, 0, I32_NE, GET, ...u32(n), GET, ...u32(m), I32_XOR, I32_CONST, 0, I32_LT, I32_AND, SELECT
                    ];
                }
                return [...wide(node.left), ...wide(node.right), CALL, ...u32(importIndex('mod', 2, scratchMod)), ...OF_F64[type]];
            }
            case 'bits': return [
                ...expression(node.left), ...expression(node.right),
                node.name === 'right' ? (node.type === 'i32' ? 0x75 : 0x76) : BITS[node.name]
            ];
            case 'math': {
                const type = typeOf(node);
                // Of an integer, `abs` is the only one.
                if (isInteger(type)) {
                    return [I32_CONST, 0, ...expression(node.value), TEE, ...u32(n), I32_SUB, GET, ...u32(n), GET, ...u32(n), I32_CONST, 0, I32_LT, SELECT];
                }
                const native = (type === 'f32' ? NATIVE32 : NATIVE)[node.name];
                if (native !== undefined)
                    return [...usable(node.value), native];
                if (node.name === 'round') {
                    // floor(x) or the number after it, with the sign of x so that -0 stays -0.
                    return [
                        ...wide(node.value), TEE, ...u32(y), NATIVE.floor, TEE, ...u32(z), ...f64(1), F64_ADD,
                        GET, ...u32(z),
                        GET, ...u32(y), GET, ...u32(z), F64_SUB, ...f64(0.5), F64_GE, SELECT,
                        GET, ...u32(y), F64_COPYSIGN, ...OF_F64[type]
                    ];
                }
                return [...wide(node.value), CALL, ...u32(importIndex(node.name, 1, scratchMath[node.name])), ...OF_F64[type]];
            }
            case 'lt':
            case 'gt':
            case 'equals': {
                const type = typeOf(node.left);
                if (isInteger(type))
                    return [...expression(node.left), ...expression(node.right), INTEGER_COMPARISON[type][node.op]];
                const code = [...expression(node.left), ...TO_F64[type], ...expression(node.right), ...TO_F64[type]];
                if (alwaysNumber(node.left) && alwaysNumber(node.right))
                    return [...code, COMPARISON[node.op]];
                return [
                    ...code, SET, ...u32(y), SET, ...u32(x),
                    GET, ...u32(x), GET, ...u32(x), F64_NE, GET, ...u32(y), GET, ...u32(y), F64_NE, I32_OR,
                    IF, VOID, UNREACHABLE, END,
                    GET, ...u32(x), GET, ...u32(y), COMPARISON[node.op]
                ];
            }
        }
    }
    function convert(value, type) {
        const from = typeOf(value);
        if (isInteger(type)) {
            if (isInteger(from))
                return expression(value);
            // Most values are small. The rest wrap around, which WebAssembly has no instruction for.
            return [
                ...expression(value), ...TO_F64[from], TEE, ...u32(x), F64_ABS, ...f64(2 ** 31), F64_LT, IF, I32, GET, ...u32(x), I32_OF_F64,
                ELSE, GET, ...u32(x), CALL, ...u32(importIndex('i32', 1, fit.i32)), I32_OF_F64, END
            ];
        }
        return from === type ? expression(value) : [...expression(value), ...TO_F64[from], ...OF_F64[type]];
    }
    const stack = (statements) => statements.flatMap(statement);
    function statement(node) {
        switch (node.op) {
            case 'set': return [...expression(node.value), SET, ...u32(firstLocal + node.index)];
            case 'if': return [
                ...expression(node.condition), IF, VOID, ...stack(node.then),
                ...(node.otherwise.length ? [ELSE, ...stack(node.otherwise)] : []), END
            ];
            case 'until': return [
                BLOCK, VOID, LOOP, VOID, ...expression(node.condition), BR_IF, 1, ...stack(node.body), BR, 0, END, END
            ];
            case 'repeat': {
                const left = n + 1 + counters++;
                return [
                    ...usable(node.times), SET, ...u32(left),
                    BLOCK, VOID, LOOP, VOID, GET, ...u32(left), ...f64(0.5), F64_GE, I32_EQZ, BR_IF, 1,
                    ...stack(node.body), GET, ...u32(left), ...f64(1), F64_SUB, SET, ...u32(left), BR, 0, END, END
                ];
            }
            case 'return': return [...finite(node.value), RETURN];
        }
    }
    const code = stack(body);
    return functionBody([...locals.map(wasmType), F64, F64, F64, F32, I32, I32, ...Array(counters).fill(F64)], [...code, UNREACHABLE]);
}
/** Compiles now, so a page that forbids WebAssembly fails here and not in the middle of a task. */
export function createWasmEngine(kernel) {
    const { memory, reserve, prepare, call } = instantiate(kernel);
    return ({ start, count, items, args, outer, arrays }) => {
        const first = prepare(arrays);
        // An item without a value is its own number, so it is written out for the module.
        const size = count * 8;
        reserve(first + size * 2);
        if (kernel.bindings.includes('item')) {
            const input = new Float64Array(memory.buffer, first, count);
            if (items)
                input.set(items);
            else
                for (let index = 0; index < count; index++)
                    input[index] = start + index;
        }
        return call(count, start, first, first + size, args, outer) ?? { values: new Float64Array(memory.buffer, first + size, count).slice() };
    };
}
export function createWasmGridEngine(kernel) {
    const { memory, reserve, prepare, call, global } = instantiate(kernel);
    const rule = kernel.grid;
    return (task, progress) => {
        const first = prepare(task.arrays);
        const { columns, args, outer } = task;
        const length = paddedLength(task, rule);
        reserve(first + length * 16);
        const tables = [0, 1].map((table) => new Float64Array(memory.buffer, first + table * length * 8, length).fill(0));
        global('stride').value = (columns + 2 * rule.around) * 8;
        return stepThrough(task, rule, kernel.program.result === 'f32', tables, progress, (row, place, from) => call(columns, row * columns, tables[from].byteOffset + place * 8, tables[1 - from].byteOffset + place * 8, args, outer));
    };
}
function instantiate(kernel) {
    const { bytes, imports } = compileWasm(kernel);
    const { exports } = new WebAssembly.Instance(new WebAssembly.Module(bytes), { m: imports });
    const memory = exports.memory;
    const at = exports.at;
    const map = exports.map;
    const global = (name) => exports[name];
    let kept;
    /** Where the arrays end and the items begin. */
    let first = 0;
    const reserve = (bytes) => {
        const missing = Math.ceil((bytes - memory.buffer.byteLength) / PAGE);
        if (missing > 0)
            memory.grow(missing);
    };
    const keep = (arrays) => {
        const { addresses, size } = layOut(arrays, ({ numbers }) => Math.ceil(numbers.byteLength / 8) * 8);
        first = size;
        reserve(first);
        arrays.forEach(({ numbers, rows, columns }, array) => {
            new Uint8Array(memory.buffer).set(new Uint8Array(numbers.buffer, numbers.byteOffset, numbers.byteLength), addresses[array]);
            [addresses[array], numbers.length, rows, columns].forEach((value, index) => { global(`${ARRAY_GLOBALS[index]}${array}`).value = value; });
        });
        kept = arrays;
    };
    return {
        memory, reserve, global,
        /** Gives the place after the arrays. */
        prepare(arrays) {
            if (arrays && arrays !== kept)
                keep(arrays);
            return first;
        },
        /** Undefined when all went well. */
        call(count, start, input, output, args, outer) {
            try {
                map(count, start, input, output, ...args, ...outer);
                return undefined;
            }
            catch (error) {
                if (!(error instanceof WebAssembly.RuntimeError))
                    throw error;
                const outside = global('outside').value === 1;
                global('outside').value = 0;
                return { fault: start + at.value, ...(outside ? { outside } : {}) };
            }
        }
    };
}
/** Whether a value is a number for sure, so that no check is needed. Input is checked before a task starts. */
function alwaysNumber(value) {
    if (['const', 'param', 'number', 'outer', 'checked', 'call', 'read', 'size', 'neighbor'].includes(value.op))
        return true;
    if (value.op === 'convert')
        return alwaysNumber(value.value) || isInteger(value.type);
    if (isInteger(typeOf(value)))
        return true;
    return value.op === 'math' && ['abs', 'floor', 'ceiling', 'round'].includes(value.name);
}
function u32(value) {
    const bytes = [];
    do {
        const low = value & 127;
        value >>>= 7;
        bytes.push(value ? low | 128 : low);
    } while (value);
    return bytes;
}
const f64 = (value) => [0x44, ...new Uint8Array(new Float64Array([value]).buffer)];
const f32 = (value) => [0x43, ...new Uint8Array(new Float32Array([value]).buffer)];
function i32(value) {
    const bytes = [I32_CONST];
    value |= 0;
    for (;;) {
        const low = value & 127;
        value >>= 7;
        // The highest bit of the last byte is the sign.
        if (value === (low & 64 ? -1 : 0))
            return [...bytes, low];
        bytes.push(low | 128);
    }
}
const text = (value) => {
    const bytes = [...value].map((character) => character.charCodeAt(0));
    return [...u32(bytes.length), ...bytes];
};
const functionType = (params, results) => [0x60, ...u32(params.length), ...params, ...u32(results.length), ...results];
function functionBody(locals, code) {
    const content = [...u32(locals.length), ...locals.flatMap((type) => [1, type]), ...code, END];
    return [...u32(content.length), ...content];
}
function section(id, entries) {
    if (entries.length === 0)
        return [];
    const content = [...u32(entries.length), ...entries.flat()];
    return [id, ...u32(content.length), ...content];
}
