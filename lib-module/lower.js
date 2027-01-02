import { extensionConfig } from './config.js';
import { ComputeError } from './errors.js';
import { isInteger, MATH_FUNCTIONS, typeOf } from './ir.js';
import { fit } from './scratch-math.js';
const ARITHMETIC = {
    operator_add: 'add', operator_subtract: 'subtract', operator_multiply: 'multiply', operator_divide: 'divide', operator_mod: 'mod'
};
const COMPARISON = { operator_lt: 'lt', operator_gt: 'gt', operator_equals: 'equals' };
const LITERALS = new Set(['math_number', 'math_integer', 'math_whole_number', 'math_positive_number', 'math_angle', 'text']);
/** The blocks of the Temporary Variables extension that belong to one running script. */
const LOCAL = {
    set: 'lmsTempVars2_setThreadVariable', change: 'lmsTempVars2_changeThreadVariable', get: 'lmsTempVars2_getThreadVariable'
};
const CONVERT = `${extensionConfig.id}_convertNumber`;
const NEIGHBOR = `${extensionConfig.id}_neighbor`;
const BITS = `${extensionConfig.id}_bitwise`;
export const BIT_OPERATIONS = { AND: 'and', OR: 'or', XOR: 'xor', '<<': 'left', '>>': 'right' };
/** The types by their names in the blocks. `f64` is a number without a type that asks for its 64 bits. */
export const NUMBER_TYPES = { i32: 'i32', u32: 'u32', f32: 'f32', f64: 'num' };
/** Types of a JSON Schema with their formats, which are those of OpenAPI. */
const FORMATS = {
    integer: { int32: 'i32', uint32: 'u32' }, number: { float: 'f32', double: 'f64' }
};
const BUFFER = { item: `${extensionConfig.id}_bufferItem`, length: `${extensionConfig.id}_bufferLength` };
/** The blocks of TurboWarp-Arrays that read. */
const ARRAY = { item: 'kubohiroyaarrays_item', at: 'kubohiroyaarrays_at', pixel: 'kubohiroyaarrays_pixel', info: 'kubohiroyaarrays_info' };
const SIZES = { length: 0, rows: 0, columns: 0 };
const CHANNELS = { red: 0, green: 1, blue: 2, opacity: 3 };
const MAX_BLOCKS = 5000;
const MAX_DEPTH = 200;
// Text such as `0x10` or ` 5 ` is also a number to Scratch, but is more likely a mistake.
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/iu;
/** The declared type of a number, if there is one. */
function formatOf(rule, what, japanese) {
    if (rule?.format === undefined)
        return undefined;
    const formats = FORMATS[String(rule.type)] ?? {};
    const found = Object.hasOwn(formats, String(rule.format)) ? formats[String(rule.format)] : undefined;
    if (found)
        return found;
    const format = JSON.stringify(rule.format);
    throw new ComputeError('NOT_CONVERTIBLE', `${what} has the format ${format}, but an integer can only be int32 or uint32, and a number float or double.`, {
        japanese: `${japanese}の format は ${format} ですが、使えるのは integer なら int32・uint32、number なら float・double だけです`
    });
}
/** The arguments of a function in the order of its definition, as this extension can pass them. */
export function parametersOf(source) {
    const properties = (source.parameters.properties ?? {});
    return Object.entries(properties).map(([name, rule]) => {
        const type = rule?.type;
        if (type === 'boolean')
            return { name, type: 'bool' };
        if (type === 'number' || type === 'integer')
            return { name, type: NUMBER_TYPES[formatOf(rule, `Argument ${name} of ${source.name}`, `${source.name} の引数 ${name}`) ?? 'f64'] };
        throw new ComputeError('NOT_CONVERTIBLE', `Argument ${name} of ${source.name} must be a number or a boolean.`, {
            japanese: `${source.name} の引数 ${name} は、数か真偽値でなければなりません`
        });
    });
}
/** The type of the number that a definition promises, if it names one. */
export function returnTypeOf(source) {
    const returned = formatOf(source.returns, `The result of ${source.name}`, `${source.name} の戻り値`);
    return returned && NUMBER_TYPES[returned];
}
/** Whether the definition asks for 64 bits somewhere. */
export function wantsDouble({ parameters, returns }) {
    const rules = Object.values((parameters.properties ?? {}));
    return [...rules, returns].some((rule) => rule?.format === 'double');
}
/** The JSON Schema type of an argument. */
export function ruleOf(source, name) {
    return String(source.parameters.properties[name]?.type);
}
/** Turns the script of a function into a program, or throws a ComputeError that names the block in the way. */
export function lowerFunction(source, project) {
    const shared = { project, functions: [], known: new Map(), outer: [], arrays: [], double: false, count: 0 };
    const body = new Lowering(source, shared).run();
    return { program: { version: 2, ...body, functions: shared.functions, outer: shared.outer.length, ...(shared.double ? { double: true } : {}) }, outer: shared.outer, arrays: shared.arrays, ...(shared.neighbor ? { neighbor: shared.neighbor } : {}) };
}
class Lowering {
    constructor(source, shared) {
        this.source = source;
        this.shared = shared;
        this.locals = new Map();
        this.params = parametersOf(source);
        this.promised = returnTypeOf(source);
        if (wantsDouble(source))
            shared.double = true;
        this.blocks = shared.project.blocksOf(source.targetId);
        this.port = shared.project.port;
    }
    run() {
        const key = keyOf(this.source);
        this.shared.known.set(key, 'converting');
        const hat = this.blocks[this.source.blockId];
        if (!hat)
            throw new ComputeError('NOT_CONVERTIBLE', `The script of ${this.source.name} is gone.`, { japanese: `${this.source.name} のスクリプトがありません` });
        const { statements, returns } = this.stack(hat.next, new Set(), 0);
        if (!returns || this.result === undefined) {
            this.fail(hat, 'Not every way through the function ends in a return block', '「返す」に着かずに終わる道筋があります');
        }
        const returned = this.source.returns?.type;
        if (returned !== undefined && (this.result === 'bool' ? returned !== 'boolean' : returned !== 'number' && returned !== 'integer')) {
            throw new ComputeError('NOT_CONVERTIBLE', `${this.source.name} is defined to return ${JSON.stringify(returned)}, `
                + `but its blocks return a ${this.result === 'bool' ? 'boolean' : 'number'}.`, {
                japanese: `${this.source.name} の戻り値の型は ${JSON.stringify(returned)} ですが、ブロックは${this.result === 'bool' ? '真偽値' : '数'}を返しています`
            });
        }
        return {
            params: this.params,
            locals: [...this.locals.values()].map(({ type }) => type),
            result: this.result,
            body: statements
        };
    }
    fail(block, reason, japanese) {
        throw new ComputeError('NOT_CONVERTIBLE', `${reason} (block ${block.id}, ${block.opcode}).`, {
            targetId: this.source.targetId, blockId: block.id, reason, japanese
        });
    }
    stack(first, before, depth) {
        const statements = [];
        let assigned = new Set(before);
        for (let id = first; id;) {
            const block = this.enter(id, depth);
            const bool = (input) => this.condition(block, input, assigned, depth);
            if (block.opcode === LOCAL.set || block.opcode === LOCAL.change) {
                const name = this.literal(block, 'VAR');
                const change = block.opcode === LOCAL.change;
                const added = this.input(block, change ? 'NUM' : 'STRING', assigned, depth);
                const known = this.locals.get(name)?.type;
                let value = change ? asNumber(added) : added;
                if (known && known !== 'bool' && typeOf(value) !== 'bool')
                    value = this.bring(block, value, known, [`The thread variable ${name}`, `スレッド変数 ${name} `]);
                const { index, type } = this.local(block, name, typeOf(value));
                // A variable that was never set counts as 0 here, and that is what a local starts with.
                if (change)
                    value = { op: 'add', ...typed(type), left: { op: 'local', index, type }, right: value };
                statements.push({ op: 'set', index, value });
                assigned.add(name);
            }
            else if (block.opcode === 'control_if' || block.opcode === 'control_if_else') {
                const condition = bool('CONDITION');
                const then = this.stack(block.inputs?.SUBSTACK?.block, assigned, depth + 1);
                const otherwise = this.stack(block.opcode === 'control_if' ? null : block.inputs?.SUBSTACK2?.block, assigned, depth + 1);
                statements.push({ op: 'if', condition, then: then.statements, otherwise: otherwise.statements });
                if (then.returns && otherwise.returns)
                    return { statements, assigned, returns: true };
                if (then.returns)
                    assigned = otherwise.assigned;
                else if (otherwise.returns)
                    assigned = then.assigned;
                else
                    assigned = new Set([...then.assigned].filter((name) => otherwise.assigned.has(name)));
            }
            else if (block.opcode === 'control_repeat_until') {
                const condition = bool('CONDITION');
                statements.push({ op: 'until', condition, body: this.stack(block.inputs?.SUBSTACK?.block, assigned, depth + 1).statements });
            }
            else if (block.opcode === 'control_repeat') {
                const counted = asNumber(this.input(block, 'TIMES', assigned, depth));
                const times = typeOf(counted) === 'num' ? counted : { op: 'convert', type: 'num', value: counted };
                statements.push({ op: 'repeat', times, body: this.stack(block.inputs?.SUBSTACK?.block, assigned, depth + 1).statements });
            }
            else if (block.opcode === this.port.returnOpcode) {
                let value = this.input(block, 'VALUE', assigned, depth);
                const wanted = this.promised ?? this.result;
                if (wanted && wanted !== 'bool' && typeOf(value) !== 'bool')
                    value = this.bring(block, value, wanted, [`The result of ${this.source.name}`, `${this.source.name} の戻り値`]);
                const type = typeOf(value);
                if (this.result !== undefined && this.result !== type) {
                    this.fail(block, 'The function returns a number in one place and a boolean in another', '数を返す所と真偽値を返す所があります');
                }
                this.result = type;
                statements.push({ op: 'return', value });
                return { statements, assigned, returns: true };
            }
            else {
                this.fail(block, 'This block cannot be converted', 'このブロックは変換できません');
            }
            id = block.next;
        }
        return { statements, assigned, returns: false };
    }
    expression(id, assigned, depth) {
        var _a;
        const block = this.enter(id, depth);
        const { opcode } = block;
        const number = (input) => asNumber(this.input(block, input, assigned, depth + 1));
        const argument = this.port.argumentName(block, this.blocks);
        if (argument !== undefined) {
            const index = this.params.findIndex(({ name }) => name === argument);
            const param = this.params[index];
            if (!param)
                this.fail(block, `The function has no argument ${argument}`, `関数に引数 ${argument} がありません`);
            return { op: 'param', index, type: param.type };
        }
        if (LITERALS.has(opcode)) {
            const text = String(Object.values(block.fields ?? {})[0]?.value ?? '').trim();
            if (text === '' && opcode !== 'text')
                return { op: 'const', value: 0 };
            if (!NUMBER.test(text) || !Number.isFinite(Number(text)))
                this.fail(block, `${JSON.stringify(text)} is not a number`, `${JSON.stringify(text)} は数ではありません`);
            return { op: 'const', value: Number(text) };
        }
        if (opcode === 'data_variable')
            return this.variable(block);
        if (opcode === this.shared.project.callOpcode)
            return this.call(block, assigned, depth);
        if (opcode === LOCAL.get) {
            const name = this.literal(block, 'VAR');
            const local = this.locals.get(name);
            if (!local || !assigned.has(name))
                this.fail(block, `The thread variable ${name} may be read before it is set`, `スレッド変数 ${name} を、値を入れる前に読むことがあります`);
            return { op: 'local', ...local };
        }
        if (Object.hasOwn(ARITHMETIC, opcode)) {
            const op = ARITHMETIC[opcode];
            const { type, left, right } = this.pair(block, number('NUM1'), number('NUM2'));
            // Like the block, the quotient of two integers has a fraction.
            if (op === 'divide' && isInteger(type))
                return { op, left: into(left, 'num'), right: into(right, 'num') };
            return { op, ...typed(type), left, right };
        }
        if (Object.hasOwn(COMPARISON, opcode)) {
            const { left, right } = this.pair(block, number('OPERAND1'), number('OPERAND2'));
            return { op: COMPARISON[opcode], left, right };
        }
        const bool = (input) => this.condition(block, input, assigned, depth + 1);
        switch (opcode) {
            case 'operator_round': return this.math(block, 'round', number('NUM'));
            case 'operator_mathop': {
                const name = String(block.fields?.OPERATOR?.value);
                if (!MATH_FUNCTIONS.includes(name))
                    this.fail(block, `Unknown operation ${name}`, `${name} という計算はありません`);
                return this.math(block, name, number('NUM'));
            }
            case 'operator_and': return { op: 'and', left: bool('OPERAND1'), right: bool('OPERAND2') };
            case 'operator_or': return { op: 'or', left: bool('OPERAND1'), right: bool('OPERAND2') };
            case 'operator_not': return { op: 'not', value: bool('OPERAND') };
            case ARRAY.item: return { op: 'read', array: this.array(block, 'ARRAY'), at: [into(number('INDEX'), 'num')] };
            case ARRAY.at: return { op: 'read', array: this.array(block, 'ARRAY', 'table'), at: [into(number('ROW'), 'num'), into(number('COLUMN'), 'num')] };
            case ARRAY.pixel: return {
                op: 'read', array: this.array(block, 'PICTURE', 'picture'), at: [into(number('Y'), 'num'), into(number('X'), 'num')],
                channel: CHANNELS[this.choice(block, 'CHANNEL', CHANNELS)]
            };
            case ARRAY.info: {
                const info = String(block.fields?.INFO?.value);
                if (!Object.hasOwn(SIZES, info))
                    this.fail(block, `Only the length, rows and columns can be computed with, not ${info}`, '計算に使えるのは、長さ・行数・列数だけです');
                return { op: 'size', array: this.array(block, 'ARRAY'), what: info };
            }
            case BUFFER.item: return { op: 'read', array: this.buffer(block), at: [into(number('INDEX'), 'num')] };
            case BUFFER.length: return { op: 'size', array: this.buffer(block), what: 'length' };
            case NEIGHBOR:
                (_a = this.shared).neighbor ?? (_a.neighbor = { targetId: this.source.targetId, blockId: block.id });
                return { op: 'neighbor', right: into(number('RIGHT'), 'num'), down: into(number('DOWN'), 'num') };
            case CONVERT: {
                const name = this.choice(block, 'TYPE', NUMBER_TYPES);
                if (name === 'f64')
                    this.shared.double = true;
                return into(number('VALUE'), NUMBER_TYPES[name]);
            }
            case BITS: {
                const type = this.choice(block, 'TYPE', { i32: 0, u32: 0 });
                return {
                    op: 'bits', name: BIT_OPERATIONS[this.choice(block, 'OPERATION', BIT_OPERATIONS)], type,
                    left: into(number('A'), type), right: into(number('B'), type)
                };
            }
            default: return this.fail(block, 'This block cannot be converted', 'このブロックは変換できません');
        }
    }
    input(block, name, assigned, depth) {
        const id = block.inputs?.[name]?.block;
        if (!id)
            this.fail(block, `${name} is empty`, `${name} が空です`);
        return this.expression(id, assigned, depth + 1);
    }
    choice(block, name, choices) {
        const value = String(block.fields?.[name]?.value);
        if (!Object.hasOwn(choices, value))
            this.fail(block, `Unknown choice ${value}`, `${value} という選択肢はありません`);
        return value;
    }
    /** Rounding leaves an integer as it is; the other functions give fractions. */
    math(block, name, value) {
        const type = typeOf(value);
        if (isInteger(type)) {
            if (['floor', 'ceiling', 'round'].includes(name) || (name === 'abs' && type === 'u32'))
                return value;
            if (name !== 'abs')
                this.fail(block, `${name} does not take ${NAMES[type]}; convert it to f32 or f64 first`, `${name} は ${NAMES[type]} を受け取れません。先に f32 か f64 に変換してください`);
        }
        return { op: 'math', name, ...typed(type), value };
    }
    /** Gives both sides one type. Only typed numbers and booleans follow the other side. */
    pair(block, left, right) {
        const types = [typeOf(left), typeOf(right)];
        if (types[0] === types[1])
            return { type: types[0], left, right };
        if (follows(left))
            return { type: types[1], left: this.bring(block, left, types[1], OTHER_SIDE), right };
        if (follows(right))
            return { type: types[0], left, right: this.bring(block, right, types[0], OTHER_SIDE) };
        return this.fail(block, `${NAMES[types[0]]} and ${NAMES[types[1]]} cannot be mixed; convert one of them first`, `${JAPANESE_NAMES[types[0]]}と${JAPANESE_NAMES[types[1]]}は混ぜられません。先に片方を変換してください`);
    }
    bring(block, value, type, whats) {
        if (typeOf(value) === type)
            return value;
        const [what, japanese] = whats;
        if (!follows(value)) {
            this.fail(block, `${what} is ${NAMES[type]}, but the value is ${NAMES[typeOf(value)]}; convert it first`, `${japanese}は${JAPANESE_NAMES[type]}ですが、値は${JAPANESE_NAMES[typeOf(value)]}です。先に変換してください`);
        }
        if (value.op === 'const' && (isInteger(type) ? fit[type](value.value) !== value.value : !Number.isFinite(fit[type](value.value)))) {
            this.fail(block, `${what} is ${NAMES[type]}, which cannot hold ${value.value}`, `${japanese}は${JAPANESE_NAMES[type]}なので、${value.value} を入れられません`);
        }
        return into(value, type);
    }
    /** The array has to be in a variable, as its value at the start can be read before the task. */
    array(block, input, shape) {
        const inside = this.blocks[block.inputs?.[input]?.block ?? ''];
        const { id, value } = inside?.opcode === 'data_variable' ? inside.fields?.VARIABLE ?? {} : {};
        if (typeof id !== 'string')
            this.fail(block, 'The array must be given as a variable', '配列データは、変数に入れてから、その変数をここに入れてください');
        const { targetId } = this.source;
        return this.reading({ name: String(value), variable: { targetId, id, name: String(value) } }, shape);
    }
    buffer(block) {
        return this.reading({ name: this.literal(block, 'BUFFER', 'The buffer', 'バッファーの名前') });
    }
    reading(wanted, shape) {
        const { arrays } = this.shared;
        const found = arrays.findIndex(({ name, variable }) => (wanted.variable
            ? variable?.id === wanted.variable.id && variable.targetId === wanted.variable.targetId : !variable && name === wanted.name));
        const index = found >= 0 ? found : arrays.push({ ...wanted, table: false, picture: false }) - 1;
        if (shape)
            arrays[index][shape] = true;
        return index;
    }
    variable(block) {
        const { id, value } = block.fields?.VARIABLE ?? {};
        if (typeof id !== 'string')
            this.fail(block, 'The variable is missing', '変数がありません');
        const { targetId } = this.source;
        const { outer } = this.shared;
        const found = outer.findIndex((other) => other.id === id && other.targetId === targetId);
        return { op: 'outer', index: found >= 0 ? found : outer.push({ targetId, id, name: String(value) }) - 1 };
    }
    /** The block carries the name of the function and which input holds which argument. */
    call(block, assigned, depth) {
        const saved = block.mutation
            ?.blockInfo?.namedFunction;
        if (typeof saved?.name !== 'string' || !Array.isArray(saved.parameters))
            this.fail(block, 'The function to call is missing', '呼び出す関数がありません');
        const source = this.port.resolve(saved.name, this.source.targetId);
        if (!source)
            this.fail(block, `There is no function ${saved.name} here`, `ここから呼べる関数 ${saved.name} がありません`);
        const inputs = new Map(saved.parameters.map(({ input, name }) => [name, input]));
        const { shared } = this;
        const key = keyOf(source);
        if (shared.known.get(key) === 'converting')
            this.fail(block, `${source.name} calls itself`, `${source.name} が自分自身を呼んでいます`);
        let index = shared.known.get(key);
        if (index === undefined) {
            const body = new Lowering(source, shared).run();
            index = shared.functions.push(body) - 1;
            shared.known.set(key, index);
        }
        const { params, result } = shared.functions[index];
        if (inputs.size !== params.length || params.some(({ name }) => !inputs.has(name))) {
            this.fail(block, `The arguments of ${source.name} have changed since this block was made`, `このブロックを作った後に、${source.name} の引数が変わっています`);
        }
        const args = params.map(({ name, type }) => {
            const input = inputs.get(name);
            if (type === 'bool')
                return this.condition(block, input, assigned, depth);
            const given = this.input(block, input, assigned, depth);
            if (typeOf(given) === 'bool')
                this.fail(block, `Argument ${name} of ${source.name} must be a number`, `${source.name} の引数 ${name} は数でなければなりません`);
            const value = this.bring(block, given, type, [`Argument ${name} of ${source.name}`, `${source.name} の引数 ${name} `]);
            if (isInteger(type))
                return value;
            return { op: 'checked', whole: ruleOf(source, name) === 'integer', value };
        });
        const called = { op: 'call', index, type: result, args };
        return source.returns?.type === 'integer' && !isInteger(result) ? { op: 'checked', whole: true, value: called } : called;
    }
    /** An empty slot for a condition counts as false. */
    condition(block, name, assigned, depth) {
        if (!block.inputs?.[name]?.block)
            return { op: 'false' };
        const value = this.input(block, name, assigned, depth);
        if (typeOf(value) !== 'bool')
            this.fail(block, `${name} must be a boolean`, `${name} は真偽値でなければなりません`);
        return value;
    }
    literal(block, name, what = name, japanese = `${name} `) {
        const text = this.blocks[block.inputs?.[name]?.block ?? ''];
        if (text?.opcode !== 'text')
            this.fail(block, `${what} must be typed text`, `${japanese}には、ブロックではなく文字を直接入れてください`);
        return String(text.fields?.TEXT?.value ?? '');
    }
    local(block, name, type) {
        const known = this.locals.get(name);
        if (known && known.type !== type) {
            const [both, japanese] = known.type === 'bool' || type === 'bool' ? ['numbers and booleans', '数と真偽値']
                : [`${NAMES[known.type]} and ${NAMES[type]}`, `${JAPANESE_NAMES[known.type]}と${JAPANESE_NAMES[type]}`];
            this.fail(block, `The thread variable ${name} holds both ${both}`, `スレッド変数 ${name} に${japanese}の両方を入れています`);
        }
        const local = known ?? { index: this.locals.size, type };
        this.locals.set(name, local);
        return local;
    }
    enter(id, depth) {
        const block = this.blocks[id];
        if (!block)
            throw new ComputeError('NOT_CONVERTIBLE', `Block ${id} is missing.`, { japanese: '続きのブロックが見つかりません' });
        if (++this.shared.count > MAX_BLOCKS || depth > MAX_DEPTH)
            this.fail(block, 'The function is too large', '関数が大きすぎます');
        return block;
    }
}
const keyOf = ({ targetId, blockId }) => JSON.stringify([targetId, blockId]);
const NAMES = { num: 'a number without a type', f32: 'f32', i32: 'i32', u32: 'u32' };
const JAPANESE_NAMES = { num: '型を指定しない数', f32: ' f32 ', i32: ' i32 ', u32: ' u32 ' };
const OTHER_SIDE = ['The other side', 'もう一方'];
const typed = (type) => (type === 'num' ? {} : { type });
/** Numbers typed into a block, and booleans, have no type of their own. */
const follows = (value) => (value.op === 'const' || value.op === 'number') && value.type === undefined;
function into(value, type) {
    if (typeOf(value) === type)
        return value;
    if (value.op === 'const')
        return { op: 'const', value: fit[type](value.value), ...typed(type) };
    if (value.op === 'number')
        return { op: 'number', value: value.value, ...typed(type) };
    return { op: 'convert', type, value };
}
function asNumber(value) {
    return typeOf(value) === 'bool' ? { op: 'number', value } : value;
}
