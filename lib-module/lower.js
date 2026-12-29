import { ComputeError } from './errors.js';
import { MATH_FUNCTIONS, typeOf } from './ir.js';
const ARITHMETIC = {
    operator_add: 'add', operator_subtract: 'subtract', operator_multiply: 'multiply', operator_divide: 'divide', operator_mod: 'mod'
};
const COMPARISON = { operator_lt: 'lt', operator_gt: 'gt', operator_equals: 'equals' };
const LITERALS = new Set(['math_number', 'math_integer', 'math_whole_number', 'math_positive_number', 'math_angle', 'text']);
/** The blocks of the Temporary Variables extension that belong to one running script. */
const LOCAL = {
    set: 'lmsTempVars2_setThreadVariable', change: 'lmsTempVars2_changeThreadVariable', get: 'lmsTempVars2_getThreadVariable'
};
const MAX_BLOCKS = 5000;
const MAX_DEPTH = 200;
// Text such as `0x10` or ` 5 ` is also a number to Scratch, but is more likely a mistake.
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/iu;
/** The arguments of a function in the order of its definition, as this extension can pass them. */
export function parametersOf(source) {
    const properties = (source.parameters.properties ?? {});
    return Object.entries(properties).map(([name, rule]) => {
        const type = rule?.type;
        if (type === 'boolean')
            return { name, type: 'bool' };
        if (type === 'number' || type === 'integer')
            return { name, type: 'num' };
        throw new ComputeError('NOT_CONVERTIBLE', `Argument ${name} of ${source.name} must be a number or a boolean.`);
    });
}
/** The JSON Schema type of an argument. */
export function ruleOf(source, name) {
    return String(source.parameters.properties[name]?.type);
}
/** Turns the script of a function into a program, or throws a ComputeError that names the block in the way. */
export function lowerFunction(source, project) {
    const shared = { project, functions: [], known: new Map(), outer: [], count: 0 };
    const body = new Lowering(source, shared).run();
    return { program: { version: 2, ...body, functions: shared.functions, outer: shared.outer.length }, outer: shared.outer };
}
class Lowering {
    constructor(source, shared) {
        this.source = source;
        this.shared = shared;
        this.locals = new Map();
        this.params = parametersOf(source);
        this.blocks = shared.project.blocksOf(source.targetId);
        this.port = shared.project.port;
    }
    run() {
        const key = keyOf(this.source);
        this.shared.known.set(key, 'converting');
        const hat = this.blocks[this.source.blockId];
        if (!hat)
            throw new ComputeError('NOT_CONVERTIBLE', `The script of ${this.source.name} is gone.`);
        const { statements, returns } = this.stack(hat.next, new Set(), 0);
        if (!returns || this.result === undefined) {
            this.fail(hat, 'Not every way through the function ends in a return block');
        }
        const returned = this.source.returns?.type;
        if (returned !== undefined && (this.result === 'bool' ? returned !== 'boolean' : returned !== 'number' && returned !== 'integer')) {
            throw new ComputeError('NOT_CONVERTIBLE', `${this.source.name} is defined to return ${JSON.stringify(returned)}, `
                + `but its blocks return a ${this.result === 'bool' ? 'boolean' : 'number'}.`);
        }
        return {
            params: this.params,
            locals: [...this.locals.values()].map(({ type }) => type),
            result: this.result,
            body: statements
        };
    }
    fail(block, reason) {
        throw new ComputeError('NOT_CONVERTIBLE', `${reason} (block ${block.id}, ${block.opcode}).`, { blockId: block.id });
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
                const { index, type } = this.local(block, name, change ? 'num' : typeOf(added));
                // A variable that was never set counts as 0 here, and that is what a local starts with.
                const value = change
                    ? { op: 'add', left: { op: 'local', index, type }, right: asNumber(added) }
                    : added;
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
                const times = asNumber(this.input(block, 'TIMES', assigned, depth));
                statements.push({ op: 'repeat', times, body: this.stack(block.inputs?.SUBSTACK?.block, assigned, depth + 1).statements });
            }
            else if (block.opcode === this.port.returnOpcode) {
                const value = this.input(block, 'VALUE', assigned, depth);
                const type = typeOf(value);
                if (this.result !== undefined && this.result !== type) {
                    this.fail(block, 'The function returns a number in one place and a boolean in another');
                }
                this.result = type;
                statements.push({ op: 'return', value });
                return { statements, assigned, returns: true };
            }
            else {
                this.fail(block, 'This block cannot be converted');
            }
            id = block.next;
        }
        return { statements, assigned, returns: false };
    }
    expression(id, assigned, depth) {
        const block = this.enter(id, depth);
        const { opcode } = block;
        const number = (input) => asNumber(this.input(block, input, assigned, depth + 1));
        const argument = this.port.argumentName(block, this.blocks);
        if (argument !== undefined) {
            const index = this.params.findIndex(({ name }) => name === argument);
            const param = this.params[index];
            if (!param)
                this.fail(block, `The function has no argument ${argument}`);
            return { op: 'param', index, type: param.type };
        }
        if (LITERALS.has(opcode)) {
            const text = String(Object.values(block.fields ?? {})[0]?.value ?? '').trim();
            if (text === '' && opcode !== 'text')
                return { op: 'const', value: 0 };
            if (!NUMBER.test(text) || !Number.isFinite(Number(text)))
                this.fail(block, `${JSON.stringify(text)} is not a number`);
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
                this.fail(block, `The thread variable ${name} may be read before it is set`);
            return { op: 'local', ...local };
        }
        if (Object.hasOwn(ARITHMETIC, opcode)) {
            return { op: ARITHMETIC[opcode], left: number('NUM1'), right: number('NUM2') };
        }
        if (Object.hasOwn(COMPARISON, opcode)) {
            return { op: COMPARISON[opcode], left: number('OPERAND1'), right: number('OPERAND2') };
        }
        const bool = (input) => this.condition(block, input, assigned, depth + 1);
        switch (opcode) {
            case 'operator_round': return { op: 'math', name: 'round', value: number('NUM') };
            case 'operator_mathop': {
                const name = String(block.fields?.OPERATOR?.value);
                if (!MATH_FUNCTIONS.includes(name))
                    this.fail(block, `Unknown operation ${name}`);
                return { op: 'math', name, value: number('NUM') };
            }
            case 'operator_and': return { op: 'and', left: bool('OPERAND1'), right: bool('OPERAND2') };
            case 'operator_or': return { op: 'or', left: bool('OPERAND1'), right: bool('OPERAND2') };
            case 'operator_not': return { op: 'not', value: bool('OPERAND') };
            default: return this.fail(block, 'This block cannot be converted');
        }
    }
    input(block, name, assigned, depth) {
        const id = block.inputs?.[name]?.block;
        if (!id)
            this.fail(block, `${name} is empty`);
        return this.expression(id, assigned, depth + 1);
    }
    variable(block) {
        const { id, value } = block.fields?.VARIABLE ?? {};
        if (typeof id !== 'string')
            this.fail(block, 'The variable is missing');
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
            this.fail(block, 'The function to call is missing');
        const source = this.port.resolve(saved.name, this.source.targetId);
        if (!source)
            this.fail(block, `There is no function ${saved.name} here`);
        const inputs = new Map(saved.parameters.map(({ input, name }) => [name, input]));
        const { shared } = this;
        const key = keyOf(source);
        if (shared.known.get(key) === 'converting')
            this.fail(block, `${source.name} calls itself`);
        let index = shared.known.get(key);
        if (index === undefined) {
            const body = new Lowering(source, shared).run();
            index = shared.functions.push(body) - 1;
            shared.known.set(key, index);
        }
        const { params, result } = shared.functions[index];
        if (inputs.size !== params.length || params.some(({ name }) => !inputs.has(name))) {
            this.fail(block, `The arguments of ${source.name} have changed since this block was made`);
        }
        const args = params.map(({ name, type }) => {
            const input = inputs.get(name);
            if (type === 'bool')
                return this.condition(block, input, assigned, depth);
            const value = this.input(block, input, assigned, depth);
            if (typeOf(value) === 'bool')
                this.fail(block, `Argument ${name} of ${source.name} must be a number`);
            return { op: 'checked', whole: ruleOf(source, name) === 'integer', value };
        });
        const called = { op: 'call', index, type: result, args };
        return source.returns?.type === 'integer' ? { op: 'checked', whole: true, value: called } : called;
    }
    /** An empty slot for a condition counts as false. */
    condition(block, name, assigned, depth) {
        if (!block.inputs?.[name]?.block)
            return { op: 'false' };
        const value = this.input(block, name, assigned, depth);
        if (typeOf(value) !== 'bool')
            this.fail(block, `${name} must be a boolean`);
        return value;
    }
    literal(block, name) {
        const text = this.blocks[block.inputs?.[name]?.block ?? ''];
        if (text?.opcode !== 'text')
            this.fail(block, `${name} must be typed text`);
        return String(text.fields?.TEXT?.value ?? '');
    }
    local(block, name, type) {
        const known = this.locals.get(name);
        if (known && known.type !== type)
            this.fail(block, `The thread variable ${name} holds both numbers and booleans`);
        const local = known ?? { index: this.locals.size, type };
        this.locals.set(name, local);
        return local;
    }
    enter(id, depth) {
        const block = this.blocks[id];
        if (!block)
            throw new ComputeError('NOT_CONVERTIBLE', `Block ${id} is missing.`, { blockId: id });
        if (++this.shared.count > MAX_BLOCKS || depth > MAX_DEPTH)
            this.fail(block, 'The function is too large');
        return block;
    }
}
const keyOf = ({ targetId, blockId }) => JSON.stringify([targetId, blockId]);
function asNumber(value) {
    return typeOf(value) === 'bool' ? { op: 'number', value } : value;
}
