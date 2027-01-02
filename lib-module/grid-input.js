import { ComputeError } from './errors.js';
import { MAX_AROUND } from './grid.js';
import { isInteger } from './ir.js';
const BACK = { previous: 1, 'two ago': 2 };
const invalid = (message) => new ComputeError('INVALID_INPUT', message);
export function readGrid({ times, around, edge, settle }, shape) {
    if (!Number.isInteger(times) || times < 0)
        throw invalid('The number of steps must be a whole number, 0 or more.');
    if (!Number.isInteger(around) || around < 0 || around > MAX_AROUND)
        throw invalid(`The cells around must reach 0 to ${MAX_AROUND} cells far.`);
    if (edge !== 'wrap' && edge !== 'zero')
        throw invalid(`There is no edge ${edge}.`);
    const back = settle && BACK[settle.back];
    if (settle && !back)
        throw invalid(`Cells cannot be compared with ${settle.back}.`);
    if (settle && !(Number.isFinite(settle.within) && settle.within >= 0))
        throw invalid('The difference must be a number, 0 or more.');
    if (shape?.length !== 2)
        throw invalid('The cells must be a table: an array with rows and columns, or a buffer made from one.');
    return { rule: { around, edge, ...(back ? { back } : {}) }, size: { rows: shape[0], columns: shape[1], times, ...(settle ? { within: settle.within } : {}) } };
}
/** The block works in a grid only, where there are cells around the own one. */
export function checkNoNeighbor({ name }, { neighbor }) {
    if (!neighbor)
        return;
    throw new ComputeError('NOT_CONVERTIBLE', `${name} reads the cells around its own, which only a function that steps through a table can do.`, {
        ...neighbor, reason: 'The cells around are known only to a function that steps through a table',
        japanese: '「まわりのマス」を読めるのは、表のマスを進める関数だけです'
    });
}
/** Steps need results that can be the items of the next step. */
export function checkStep({ name }, program, item) {
    if ('language' in program) {
        throw new ComputeError('NOT_CONVERTIBLE', `${name} is written by hand for this engine, but stepping through a table works only with blocks.`, {
            japanese: `${name} はこの実行先向けに手で書かれていますが、表のマスを進めるにはブロックの関数が必要です`
        });
    }
    if (program.result === item.type)
        return;
    const named = (type) => (type === 'bool' ? 'a boolean' : type === 'num' ? 'a number without a type' : type);
    const japanese = (type) => (type === 'bool' ? '真偽値' : type === 'num' ? '型を指定しない数' : ` ${type} `);
    throw new ComputeError('NOT_CONVERTIBLE', `${name} takes a cell that is ${named(item.type)} but returns ${named(program.result)}, which cannot be the cell of the next step.`, {
        japanese: `${name} が受け取るマスは${japanese(item.type)}、返すのは${japanese(program.result)}です。次の回のマスになるように、型をそろえてください`
    });
}
/** An argument that is a whole number has to get one in every step, not only in the first. */
export function wholeSteps(program, { rule, type }) {
    if (rule !== 'integer' || isInteger(type))
        return program;
    const { params, locals, body, result } = program;
    const args = params.map((param, index) => ({ op: 'param', index, type: param.type }));
    return {
        ...program, functions: [...program.functions, { params, locals, body, result }], locals: [],
        body: [{ op: 'return', value: { op: 'checked', whole: true, value: { op: 'call', index: program.functions.length, type: result, args } } }]
    };
}
