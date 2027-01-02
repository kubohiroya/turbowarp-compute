/**
 * How many values one call of a fold combines, in order. It is the same for every engine and any number of Workers, so
 * that fractions are added in the same order everywhere. A GPU works out this many items one after another.
 */
export const FOLD = 256;
/** How the values of a type are stored where a fold reads them. */
export const FOLD_KINDS = { num: 'f64', f32: 'f32', i32: 'i32', u32: 'u32', bool: 'u8' };
/**
 * A program that works out the values of up to `FOLD` items and combines them. Each call is an item for the engines, which
 * know nothing about folds. Its arguments are those of `make`, the initial value, the number of all items and the number of
 * the first item that the Worker has; the items are one more array.
 */
export function foldKernel({ make, combine, items, last }) {
    const given = make?.bindings.flatMap((binding, index) => (typeof binding === 'object' ? [{ at: binding.arg, type: make.program.params[index].type }] : []))
        .sort((a, b) => a.at - b.at).map(({ type }) => type) ?? [];
    const types = ['u32', ...given, combine.program.result, 'u32', 'u32'];
    const initial = 1 + given.length, count = initial + 1, base = initial + 2;
    const arrays = [...(make?.kinds ?? []), ...combine.kinds];
    const functions = [];
    const include = ({ functions: called, params, locals, body, result }, outer, array) => {
        const shift = { function: functions.length, outer, array };
        for (const made of [...called, { params, locals, body, result }])
            functions.push({ ...made, body: moved(made.body, shift) });
        return functions.length - 1;
    };
    const made = make && include(make.program, 0, 0);
    const combined = include(combine.program, make?.program.outer ?? 0, make?.kinds.length ?? 0);
    const param = (index) => ({ op: 'param', index, type: types[index] });
    const local = (index, type) => ({ op: 'local', index, type });
    const whole = (value) => ({ op: 'const', value, type: 'u32' });
    const at = local(0, 'u32'), left = local(1, 'u32'), value = local(2, combine.program.result);
    const call = (index, { program: { result }, whole: checked }, args) => {
        const called = { op: 'call', index, type: result, args };
        return checked && (result === 'num' || result === 'f32') ? { op: 'checked', whole: true, value: called } : called;
    };
    const number = (type) => ({ op: 'convert', type: type, value: at });
    const read = (type) => {
        const place = { op: 'convert', type: 'num', value: { op: 'subtract', type: 'u32', left: at, right: param(base) } };
        const found = { op: 'read', array: arrays.length, at: [place], ...(type === 'num' || type === 'bool' ? {} : { type }) };
        return type === 'bool' ? { op: 'gt', left: found, right: { op: 'const', value: 0 } } : found;
    };
    const next = () => (!make ? read(items) : call(made, make, make.bindings.map((binding, index) => {
        const { type } = make.program.params[index];
        if (typeof binding === 'object')
            return param(1 + binding.arg);
        return binding === 'item' && items ? read(items) : number(type);
    })));
    const body = [
        { op: 'set', index: 0, value: { op: 'multiply', type: 'u32', left: param(0), right: whole(FOLD) } },
        { op: 'set', index: 1, value: { op: 'subtract', type: 'u32', left: param(count), right: at } },
        { op: 'if', condition: { op: 'gt', left, right: whole(FOLD) }, then: [{ op: 'set', index: 1, value: whole(FOLD) }], otherwise: [] },
        { op: 'set', index: 2, value: next() },
        { op: 'until', condition: { op: 'equals', left, right: whole(1) }, body: [
                { op: 'set', index: 1, value: { op: 'subtract', type: 'u32', left, right: whole(1) } },
                { op: 'set', index: 0, value: { op: 'add', type: 'u32', left: at, right: whole(1) } },
                { op: 'set', index: 2, value: call(combined, combine, [value, next()]) }
            ] },
        { op: 'return', value: last ? call(combined, combine, [param(initial), value]) : value }
    ];
    const kinds = [...arrays, ...(items ? [FOLD_KINDS[items]] : [])];
    return {
        program: {
            version: 2, params: types.map((type, index) => ({ name: `p${index}`, type })), locals: ['u32', 'u32', combine.program.result], result: combine.program.result, body,
            functions, outer: (make?.program.outer ?? 0) + combine.program.outer
        },
        bindings: types.map((_, index) => (index === 0 ? 'item' : { arg: index - 1 })),
        fold: items ? { items: FOLD_KINDS[items] } : {},
        ...(kinds.length ? { arrays: kinds } : {})
    };
}
/** The same statements in a program where other functions, values from outside and arrays come first. */
function moved(node, by) {
    if (Array.isArray(node))
        return node.map((each) => moved(each, by));
    if (typeof node !== 'object' || node === null)
        return node;
    const copy = Object.fromEntries(Object.entries(node).map(([name, value]) => [name, moved(value, by)]));
    if (copy.op === 'call')
        copy.index = copy.index + by.function;
    if (copy.op === 'outer')
        copy.index = copy.index + by.outer;
    if (copy.op === 'read' || copy.op === 'size')
        copy.array = copy.array + by.array;
    return copy;
}
/** The items of a range as the array that the program reads them from. */
export function foldItems(kind, items) {
    const numbers = kind === 'f64' ? items : kind === 'f32' ? new Float32Array(items) : kind === 'i32' ? new Int32Array(items)
        : kind === 'u32' ? new Uint32Array(items) : new Uint8Array(items);
    return { kind, numbers, rows: items.length, columns: 1 };
}
