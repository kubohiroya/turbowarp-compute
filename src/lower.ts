import {ComputeError} from './errors.js';
import type {FunctionCallsPort, FunctionSource, SavedBlock, SavedBlocks} from './function-port.js';
import {
  MATH_FUNCTIONS, typeOf, type Expression, type FunctionBody, type MathFunction, type Program, type Statement, type ValueType
} from './ir.js';

const ARITHMETIC = {
  operator_add: 'add', operator_subtract: 'subtract', operator_multiply: 'multiply', operator_divide: 'divide', operator_mod: 'mod'
} as const;
const COMPARISON = {operator_lt: 'lt', operator_gt: 'gt', operator_equals: 'equals'} as const;
const LITERALS = new Set(['math_number', 'math_integer', 'math_whole_number', 'math_positive_number', 'math_angle', 'text']);
/** The blocks of the Temporary Variables extension that belong to one running script. */
const LOCAL = {
  set: 'lmsTempVars2_setThreadVariable', change: 'lmsTempVars2_changeThreadVariable', get: 'lmsTempVars2_getThreadVariable'
} as const;
const MAX_BLOCKS = 5000;
const MAX_DEPTH = 200;
// Text such as `0x10` or ` 5 ` is also a number to Scratch, but is more likely a mistake.
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/iu;

/** Where the scripts are found. */
export interface Project {
  port: Pick<FunctionCallsPort, 'returnOpcode' | 'argumentName' | 'resolve'>;
  /** Opcode of the `call` blocks with one input for each argument, as saved. */
  callOpcode: string | undefined;
  blocksOf(targetId: string): SavedBlocks;
}

/** A variable of the project whose value is read when a task starts. */
export interface OuterVariable {
  targetId: string;
  id: string;
  name: string;
}

export interface Lowered {
  program: Program;
  /** The variables behind `outer`, in that order. */
  outer: readonly OuterVariable[];
}

interface Stack {
  statements: Statement[];
  /** Local variables that are set on every way through the stack. */
  assigned: Set<string>;
  /** Every way through the stack ends in `return`. */
  returns: boolean;
}

/** The arguments of a function in the order of its definition, as this extension can pass them. */
export function parametersOf(source: Pick<FunctionSource, 'name' | 'parameters'>): Program['params'] {
  const properties = (source.parameters.properties ?? {}) as Record<string, {type?: unknown}>;
  return Object.entries(properties).map(([name, rule]) => {
    const type = rule?.type;
    if (type === 'boolean') return {name, type: 'bool'};
    if (type === 'number' || type === 'integer') return {name, type: 'num'};
    throw new ComputeError('NOT_CONVERTIBLE', `Argument ${name} of ${source.name} must be a number or a boolean.`);
  });
}

/** The JSON Schema type of an argument. */
export function ruleOf(source: Pick<FunctionSource, 'parameters'>, name: string): string {
  return String((source.parameters.properties as Record<string, {type?: unknown}>)[name]?.type);
}

/** Turns the script of a function into a program, or throws a ComputeError that names the block in the way. */
export function lowerFunction(source: FunctionSource, project: Project): Lowered {
  const shared: Shared = {project, functions: [], known: new Map(), outer: [], count: 0};
  const body = new Lowering(source, shared).run();
  return {program: {version: 2, ...body, functions: shared.functions, outer: shared.outer.length}, outer: shared.outer};
}

/** What the function and those it calls have in common. */
interface Shared {
  readonly project: Project;
  readonly functions: FunctionBody[];
  /** Functions by their hat; `converting` while their own blocks are being read. */
  readonly known: Map<string, number | 'converting'>;
  readonly outer: OuterVariable[];
  count: number;
}

class Lowering {
  private readonly params: Program['params'];
  private readonly locals = new Map<string, {index: number; type: ValueType}>();
  private result: ValueType | undefined;
  private readonly blocks: SavedBlocks;
  private readonly port: Project['port'];

  public constructor(private readonly source: FunctionSource, private readonly shared: Shared) {
    this.params = parametersOf(source);
    this.blocks = shared.project.blocksOf(source.targetId);
    this.port = shared.project.port;
  }

  public run(): FunctionBody {
    const key = keyOf(this.source);
    this.shared.known.set(key, 'converting');
    const hat = this.blocks[this.source.blockId];
    if (!hat) throw new ComputeError('NOT_CONVERTIBLE', `The script of ${this.source.name} is gone.`);
    const {statements, returns} = this.stack(hat.next, new Set(), 0);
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
      locals: [...this.locals.values()].map(({type}) => type),
      result: this.result,
      body: statements
    };
  }

  private fail(block: SavedBlock, reason: string): never {
    throw new ComputeError('NOT_CONVERTIBLE', `${reason} (block ${block.id}, ${block.opcode}).`, {blockId: block.id});
  }

  private stack(first: string | null | undefined, before: ReadonlySet<string>, depth: number): Stack {
    const statements: Statement[] = [];
    let assigned = new Set(before);
    for (let id = first; id;) {
      const block = this.enter(id, depth);
      const bool = (input: string) => this.condition(block, input, assigned, depth);
      if (block.opcode === LOCAL.set || block.opcode === LOCAL.change) {
        const name = this.literal(block, 'VAR');
        const change = block.opcode === LOCAL.change;
        const added = this.input(block, change ? 'NUM' : 'STRING', assigned, depth);
        const {index, type} = this.local(block, name, change ? 'num' : typeOf(added));
        // A variable that was never set counts as 0 here, and that is what a local starts with.
        const value: Expression = change
          ? {op: 'add', left: {op: 'local', index, type}, right: asNumber(added)}
          : added;
        statements.push({op: 'set', index, value});
        assigned.add(name);
      } else if (block.opcode === 'control_if' || block.opcode === 'control_if_else') {
        const condition = bool('CONDITION');
        const then = this.stack(block.inputs?.SUBSTACK?.block, assigned, depth + 1);
        const otherwise = this.stack(
          block.opcode === 'control_if' ? null : block.inputs?.SUBSTACK2?.block, assigned, depth + 1);
        statements.push({op: 'if', condition, then: then.statements, otherwise: otherwise.statements});
        if (then.returns && otherwise.returns) return {statements, assigned, returns: true};
        if (then.returns) assigned = otherwise.assigned;
        else if (otherwise.returns) assigned = then.assigned;
        else assigned = new Set([...then.assigned].filter((name) => otherwise.assigned.has(name)));
      } else if (block.opcode === 'control_repeat_until') {
        const condition = bool('CONDITION');
        statements.push({op: 'until', condition, body: this.stack(block.inputs?.SUBSTACK?.block, assigned, depth + 1).statements});
      } else if (block.opcode === 'control_repeat') {
        const times = asNumber(this.input(block, 'TIMES', assigned, depth));
        statements.push({op: 'repeat', times, body: this.stack(block.inputs?.SUBSTACK?.block, assigned, depth + 1).statements});
      } else if (block.opcode === this.port.returnOpcode) {
        const value = this.input(block, 'VALUE', assigned, depth);
        const type = typeOf(value);
        if (this.result !== undefined && this.result !== type) {
          this.fail(block, 'The function returns a number in one place and a boolean in another');
        }
        this.result = type;
        statements.push({op: 'return', value});
        return {statements, assigned, returns: true};
      } else {
        this.fail(block, 'This block cannot be converted');
      }
      id = block.next;
    }
    return {statements, assigned, returns: false};
  }

  private expression(id: string, assigned: ReadonlySet<string>, depth: number): Expression {
    const block = this.enter(id, depth);
    const {opcode} = block;
    const number = (input: string) => asNumber(this.input(block, input, assigned, depth + 1));
    const argument = this.port.argumentName(block, this.blocks);
    if (argument !== undefined) {
      const index = this.params.findIndex(({name}) => name === argument);
      const param = this.params[index];
      if (!param) this.fail(block, `The function has no argument ${argument}`);
      return {op: 'param', index, type: param.type};
    }
    if (LITERALS.has(opcode)) {
      const text = String(Object.values(block.fields ?? {})[0]?.value ?? '').trim();
      if (text === '' && opcode !== 'text') return {op: 'const', value: 0};
      if (!NUMBER.test(text) || !Number.isFinite(Number(text))) this.fail(block, `${JSON.stringify(text)} is not a number`);
      return {op: 'const', value: Number(text)};
    }
    if (opcode === 'data_variable') return this.variable(block);
    if (opcode === this.shared.project.callOpcode) return this.call(block, assigned, depth);
    if (opcode === LOCAL.get) {
      const name = this.literal(block, 'VAR');
      const local = this.locals.get(name);
      if (!local || !assigned.has(name)) this.fail(block, `The thread variable ${name} may be read before it is set`);
      return {op: 'local', ...local};
    }
    if (Object.hasOwn(ARITHMETIC, opcode)) {
      return {op: ARITHMETIC[opcode as keyof typeof ARITHMETIC], left: number('NUM1'), right: number('NUM2')};
    }
    if (Object.hasOwn(COMPARISON, opcode)) {
      return {op: COMPARISON[opcode as keyof typeof COMPARISON], left: number('OPERAND1'), right: number('OPERAND2')};
    }
    const bool = (input: string) => this.condition(block, input, assigned, depth + 1);
    switch (opcode) {
      case 'operator_round': return {op: 'math', name: 'round', value: number('NUM')};
      case 'operator_mathop': {
        const name = String(block.fields?.OPERATOR?.value) as MathFunction;
        if (!MATH_FUNCTIONS.includes(name)) this.fail(block, `Unknown operation ${name}`);
        return {op: 'math', name, value: number('NUM')};
      }
      case 'operator_and': return {op: 'and', left: bool('OPERAND1'), right: bool('OPERAND2')};
      case 'operator_or': return {op: 'or', left: bool('OPERAND1'), right: bool('OPERAND2')};
      case 'operator_not': return {op: 'not', value: bool('OPERAND')};
      default: return this.fail(block, 'This block cannot be converted');
    }
  }

  private input(block: SavedBlock, name: string, assigned: ReadonlySet<string>, depth: number): Expression {
    const id = block.inputs?.[name]?.block;
    if (!id) this.fail(block, `${name} is empty`);
    return this.expression(id, assigned, depth + 1);
  }

  private variable(block: SavedBlock): Expression {
    const {id, value} = block.fields?.VARIABLE ?? {};
    if (typeof id !== 'string') this.fail(block, 'The variable is missing');
    const {targetId} = this.source;
    const {outer} = this.shared;
    const found = outer.findIndex((other) => other.id === id && other.targetId === targetId);
    return {op: 'outer', index: found >= 0 ? found : outer.push({targetId, id, name: String(value)}) - 1};
  }

  /** The block carries the name of the function and which input holds which argument. */
  private call(block: SavedBlock, assigned: ReadonlySet<string>, depth: number): Expression {
    const saved = (block.mutation as {blockInfo?: {namedFunction?: {name?: unknown; parameters?: unknown}}} | undefined)
      ?.blockInfo?.namedFunction;
    if (typeof saved?.name !== 'string' || !Array.isArray(saved.parameters)) this.fail(block, 'The function to call is missing');
    const source = this.port.resolve(saved.name, this.source.targetId);
    if (!source) this.fail(block, `There is no function ${saved.name} here`);
    const inputs = new Map((saved.parameters as {input: string; name: string}[]).map(({input, name}) => [name, input]));
    const {shared} = this;
    const key = keyOf(source);
    if (shared.known.get(key) === 'converting') this.fail(block, `${source.name} calls itself`);
    let index = shared.known.get(key) as number | undefined;
    if (index === undefined) {
      const body = new Lowering(source, shared).run();
      index = shared.functions.push(body) - 1;
      shared.known.set(key, index);
    }
    const {params, result} = shared.functions[index]!;
    if (inputs.size !== params.length || params.some(({name}) => !inputs.has(name))) {
      this.fail(block, `The arguments of ${source.name} have changed since this block was made`);
    }
    const args = params.map(({name, type}): Expression => {
      const input = inputs.get(name)!;
      if (type === 'bool') return this.condition(block, input, assigned, depth);
      const value = this.input(block, input, assigned, depth);
      if (typeOf(value) === 'bool') this.fail(block, `Argument ${name} of ${source.name} must be a number`);
      return {op: 'checked', whole: ruleOf(source, name) === 'integer', value};
    });
    const called: Expression = {op: 'call', index, type: result, args};
    return source.returns?.type === 'integer' ? {op: 'checked', whole: true, value: called} : called;
  }

  /** An empty slot for a condition counts as false. */
  private condition(block: SavedBlock, name: string, assigned: ReadonlySet<string>, depth: number): Expression {
    if (!block.inputs?.[name]?.block) return {op: 'false'};
    const value = this.input(block, name, assigned, depth);
    if (typeOf(value) !== 'bool') this.fail(block, `${name} must be a boolean`);
    return value;
  }

  private literal(block: SavedBlock, name: string): string {
    const text = this.blocks[block.inputs?.[name]?.block ?? ''];
    if (text?.opcode !== 'text') this.fail(block, `${name} must be typed text`);
    return String(text.fields?.TEXT?.value ?? '');
  }

  private local(block: SavedBlock, name: string, type: ValueType): {index: number; type: ValueType} {
    const known = this.locals.get(name);
    if (known && known.type !== type) this.fail(block, `The thread variable ${name} holds both numbers and booleans`);
    const local = known ?? {index: this.locals.size, type};
    this.locals.set(name, local);
    return local;
  }

  private enter(id: string, depth: number): SavedBlock {
    const block = this.blocks[id];
    if (!block) throw new ComputeError('NOT_CONVERTIBLE', `Block ${id} is missing.`, {blockId: id});
    if (++this.shared.count > MAX_BLOCKS || depth > MAX_DEPTH) this.fail(block, 'The function is too large');
    return block;
  }
}

const keyOf = ({targetId, blockId}: FunctionSource) => JSON.stringify([targetId, blockId]);

function asNumber(value: Expression): Expression {
  return typeOf(value) === 'bool' ? {op: 'number', value} : value;
}
