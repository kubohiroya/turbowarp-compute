import { typeOf } from './ir.js';
import { scratchMath, scratchMod } from './scratch-math.js';
/**
 * Turns a program into a WebAssembly module.
 *
 *   kernel(params...) -> f64 | i32      one item; the functions it calls have the same form
 *   map(count, start, input, output, args..., outer...)   every item of a range; `input` and `output` are addresses
 *
 * A number that cannot be used stops the module with a trap; the global `at` then tells how far it got.
 * The values from outside are kept in the globals after it.
 * Only the functions of `scratch-math.ts` are imported.
 */
const F64 = 0x7c, I32 = 0x7f, VOID = 0x40;
const GET = 0x20, SET = 0x21, TEE = 0x22, CALL = 0x10, END = 0x0b, RETURN = 0x0f, UNREACHABLE = 0x00;
const BLOCK = 0x02, LOOP = 0x03, IF = 0x04, ELSE = 0x05, BR = 0x0c, BR_IF = 0x0d, SELECT = 0x1b;
const I32_CONST = 0x41, I32_EQZ = 0x45, I32_GE = 0x4e, I32_ADD = 0x6a, I32_AND = 0x71, I32_OR = 0x72;
const F64_EQ = 0x61, F64_NE = 0x62, F64_LT = 0x63, F64_GT = 0x64, F64_GE = 0x66;
const F64_ADD = 0xa0, F64_SUB = 0xa1, F64_COPYSIGN = 0xa6, F64_OF_I32 = 0xb7;
const NATIVE = { abs: 0x99, ceiling: 0x9b, floor: 0x9c, sqrt: 0x9f };
const ARITHMETIC = { add: F64_ADD, subtract: F64_SUB, multiply: 0xa2, divide: 0xa3 };
const COMPARISON = { lt: F64_LT, gt: F64_GT, equals: F64_EQ };
const PAGE = 65536;
export function compileWasm({ program, bindings }) {
    const imported = [];
    const wasmType = (type) => (type === 'bool' ? I32 : F64);
    const importIndex = (name, arity, apply) => {
        const found = imported.findIndex((entry) => entry.name === name);
        return found >= 0 ? found : imported.push({ name, arity, apply }) - 1;
    };
    const functions = [...program.functions, program];
    // Imports come first in the numbering of functions. The first round finds them all, the second uses them.
    const compileAll = () => functions.map((body) => compileFunction(body, wasmType, importIndex, (index) => imported.length + index));
    compileAll();
    const bodies = compileAll();
    const kernelIndex = imported.length + functions.length - 1;
    // map's own parameters: 0 count, 1 start, 2 input, 3 output, 4... arguments. Its local is the position.
    const argCount = bindings.reduce((most, binding) => (typeof binding === 'object' ? Math.max(most, binding.arg + 1) : most), 0);
    const at = 4 + argCount + program.outer;
    const outer = Array.from({ length: program.outer }, (_, index) => index);
    const position = [GET, 1, GET, ...u32(at), F64_OF_I32, F64_ADD];
    const pass = bindings.flatMap((binding, index) => {
        const value = binding === 'index' ? position
            : binding === 'item' ? [GET, 2, 0x2b, 3, 0] : [GET, ...u32(4 + binding.arg)];
        return [...value, ...(program.params[index].type === 'bool' ? [...f64(0), F64_NE] : [])];
    });
    const advance = (local, by) => [GET, ...u32(local), I32_CONST, by, I32_ADD, SET, ...u32(local)];
    const mapBody = functionBody([I32], [
        ...outer.flatMap((index) => [GET, ...u32(4 + argCount + index), 0x24, ...u32(1 + index)]),
        BLOCK, VOID, LOOP, VOID, GET, ...u32(at), GET, 0, I32_GE, BR_IF, 1,
        GET, ...u32(at), 0x24, 0,
        GET, 3, ...pass, CALL, ...u32(kernelIndex), ...(program.result === 'bool' ? [F64_OF_I32] : []), 0x39, 3, 0,
        ...advance(2, 8), ...advance(3, 8), ...advance(at, 1), BR, 0, END, END
    ]);
    const types = [
        functionType([F64], [F64]),
        functionType([F64, F64], [F64]),
        ...functions.map(({ params, result }) => functionType(params.map(({ type }) => wasmType(type)), [wasmType(result)])),
        functionType([I32, F64, I32, I32, ...Array(argCount + program.outer).fill(F64)], [])
    ];
    const bytes = new Uint8Array([
        0x00, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
        ...section(1, types),
        ...section(2, imported.map(({ name, arity }) => [...text('m'), ...text(name), 0, arity - 1])),
        ...section(3, [...functions, 'map'].map((_, index) => u32(2 + index))),
        ...section(5, [[0, 1]]),
        ...section(6, [[I32, 1, I32_CONST, 0, END], ...outer.map(() => [F64, 1, ...f64(0), END])]),
        ...section(7, [
            [...text('map'), 0, ...u32(kernelIndex + 1)], [...text('memory'), 2, 0], [...text('at'), 3, 0]
        ]),
        ...section(10, [...bodies, mapBody])
    ]);
    return { bytes, imports: Object.fromEntries(imported.map(({ name, apply }) => [name, apply])) };
}
function compileFunction({ params, locals, body }, wasmType, importIndex, functionIndex) {
    // Repeat loops keep their counters in locals after these three.
    const firstLocal = params.length;
    const x = firstLocal + locals.length, y = x + 1, z = x + 2;
    let counters = 0;
    /** Leaves a value in x, or stops. x - x is 0 for every finite number and nothing else. */
    const finite = (value) => [...value, TEE, ...u32(x), GET, ...u32(x), F64_SUB, ...f64(0), F64_NE, IF, VOID, UNREACHABLE, END];
    const usable = (value) => [
        ...expression(value),
        ...(alwaysNumber(value) ? [] : [SET, ...u32(x), GET, ...u32(x), ...f64(0), GET, ...u32(x), GET, ...u32(x), F64_EQ, SELECT])
    ];
    function expression(node) {
        switch (node.op) {
            case 'const': return f64(node.value);
            case 'true': return [I32_CONST, 1];
            case 'false': return [I32_CONST, 0];
            case 'param': return [GET, ...u32(node.index)];
            case 'local': return [GET, ...u32(firstLocal + node.index)];
            case 'number': return [...expression(node.value), F64_OF_I32];
            case 'outer': return [0x23, ...u32(1 + node.index)];
            case 'checked': return [
                ...finite(expression(node.value)), ...(node.whole
                    ? [GET, ...u32(x), NATIVE.floor, GET, ...u32(x), F64_NE, IF, VOID, UNREACHABLE, END] : []),
                GET, ...u32(x)
            ];
            case 'call': return [...node.args.flatMap(expression), CALL, ...u32(functionIndex(node.index))];
            case 'not': return [...expression(node.value), I32_EQZ];
            case 'and': return [...expression(node.left), ...expression(node.right), I32_AND];
            case 'or': return [...expression(node.left), ...expression(node.right), I32_OR];
            case 'add':
            case 'subtract':
            case 'multiply':
            case 'divide':
                return [...usable(node.left), ...usable(node.right), ARITHMETIC[node.op]];
            case 'mod':
                return [...usable(node.left), ...usable(node.right), CALL, ...u32(importIndex('mod', 2, scratchMod))];
            case 'math': {
                const native = NATIVE[node.name];
                if (native !== undefined)
                    return [...usable(node.value), native];
                if (node.name === 'round') {
                    // floor(x) or the number after it, with the sign of x so that -0 stays -0.
                    return [
                        ...usable(node.value), TEE, ...u32(y), NATIVE.floor, TEE, ...u32(z), ...f64(1), F64_ADD,
                        GET, ...u32(z),
                        GET, ...u32(y), GET, ...u32(z), F64_SUB, ...f64(0.5), F64_GE, SELECT,
                        GET, ...u32(y), F64_COPYSIGN
                    ];
                }
                return [...usable(node.value), CALL, ...u32(importIndex(node.name, 1, scratchMath[node.name]))];
            }
            case 'lt':
            case 'gt':
            case 'equals': {
                const code = [...expression(node.left), ...expression(node.right)];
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
                const left = z + 1 + counters++;
                return [
                    ...usable(node.times), SET, ...u32(left),
                    BLOCK, VOID, LOOP, VOID, GET, ...u32(left), ...f64(0.5), F64_GE, I32_EQZ, BR_IF, 1,
                    ...stack(node.body), GET, ...u32(left), ...f64(1), F64_SUB, SET, ...u32(left), BR, 0, END, END
                ];
            }
            case 'return': {
                const value = expression(node.value);
                if (typeOf(node.value) === 'bool')
                    return [...value, RETURN];
                return [...finite(value), GET, ...u32(x), RETURN];
            }
        }
    }
    const code = stack(body);
    return functionBody([...locals.map(wasmType), F64, F64, F64, ...Array(counters).fill(F64)], [...code, UNREACHABLE]);
}
/** Compiles now, so a page that forbids WebAssembly fails here and not in the middle of a task. */
export function createWasmEngine(kernel) {
    const { bytes, imports } = compileWasm(kernel);
    const { exports } = new WebAssembly.Instance(new WebAssembly.Module(bytes), { m: imports });
    const memory = exports.memory;
    const at = exports.at;
    const map = exports.map;
    return ({ start, count, items, args, outer }) => {
        // An item without a value is its own number, so it is written out for the module.
        const size = count * 8;
        const missing = Math.ceil((size * 2 - memory.buffer.byteLength) / PAGE);
        if (missing > 0)
            memory.grow(missing);
        if (kernel.bindings.includes('item')) {
            const input = new Float64Array(memory.buffer, 0, count);
            if (items)
                input.set(items);
            else
                for (let index = 0; index < count; index++)
                    input[index] = start + index;
        }
        try {
            map(count, start, 0, size, ...args, ...outer);
        }
        catch (error) {
            if (error instanceof WebAssembly.RuntimeError)
                return { fault: start + at.value, why: 'number' };
            throw error;
        }
        return { values: new Float64Array(memory.buffer, size, count).slice() };
    };
}
/** Whether a value is a number for sure, so that no check is needed. Input is checked before a task starts. */
function alwaysNumber(value) {
    if (['const', 'param', 'number', 'outer', 'checked', 'call'].includes(value.op))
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
