import {ComputeError} from './errors.js';
import type {ValueType} from './ir.js';

/**
 * Assembles handwritten functions in the WebAssembly text format. Only functions of numbers are taken: no
 * import, memory, table or global, so what they give depends on their arguments alone.
 */
export const TYPE_CODES = {i32: 0x7f, i64: 0x7e, f32: 0x7d, f64: 0x7c} as const;
export type WatType = keyof typeof TYPE_CODES;
/** A number without a type has 64 bits. */
export const WAT_TYPES: Readonly<Record<ValueType, WatType>> = {num: 'f64', f32: 'f32', i32: 'i32', u32: 'i32', bool: 'i32'};
export const signatureText = (params: readonly string[], result: string): string => `(${params.join(', ')}) -> ${result || 'nothing'}`;

export interface WatFunction {
  name: string | undefined;
  line: number;
  params: WatType[];
  results: WatType[];
  locals: WatType[];
  /** Without the last `end`. */
  code: number[];
  /** The line that each piece of the code comes from, by its position there. */
  lines: {at: number; line: number}[];
}

interface Atom {text: string; line: number}
interface List {items: Item[]; line: number}
type Item = Atom | List;
const isList = (item: Item | undefined): item is List => item !== undefined && 'items' in item;

export function compileError(message: string, line?: number): ComputeError {
  return new ComputeError('COMPILE', line === undefined ? message : `Line ${line}: ${message}`, line === undefined ? {} : {line});
}

/** Opcodes in the order of their numbers. */
const OPCODES = new Map<string, readonly number[]>();
function number(first: number, prefix: string, names: string): void {
  names.split(' ').forEach((name, index) => OPCODES.set(prefix + name, [first + index]));
}
for (const [type, tests, work] of [['i32', 0x45, 0x67], ['i64', 0x50, 0x79]] as const) {
  number(tests, `${type}.`, 'eqz eq ne lt_s lt_u gt_s gt_u le_s le_u ge_s ge_u');
  number(work, `${type}.`, 'clz ctz popcnt add sub mul div_s div_u rem_s rem_u and or xor shl shr_s shr_u rotl rotr');
}
for (const [type, tests, work] of [['f32', 0x5b, 0x8b], ['f64', 0x61, 0x99]] as const) {
  number(tests, `${type}.`, 'eq ne lt gt le ge');
  number(work, `${type}.`, 'abs neg ceil floor trunc nearest sqrt add sub mul div min max copysign');
}
number(0xa7, '', 'i32.wrap_i64 i32.trunc_f32_s i32.trunc_f32_u i32.trunc_f64_s i32.trunc_f64_u i64.extend_i32_s i64.extend_i32_u '
  + 'i64.trunc_f32_s i64.trunc_f32_u i64.trunc_f64_s i64.trunc_f64_u f32.convert_i32_s f32.convert_i32_u f32.convert_i64_s f32.convert_i64_u '
  + 'f32.demote_f64 f64.convert_i32_s f64.convert_i32_u f64.convert_i64_s f64.convert_i64_u f64.promote_f32 '
  + 'i32.reinterpret_f32 i64.reinterpret_f64 f32.reinterpret_i32 f64.reinterpret_i64 '
  + 'i32.extend8_s i32.extend16_s i64.extend8_s i64.extend16_s i64.extend32_s');
['i32', 'i64'].forEach((to, high) => ['f32_s', 'f32_u', 'f64_s', 'f64_u'].forEach((from, low) =>
  OPCODES.set(`${to}.trunc_sat_${from}`, [0xfc, high * 4 + low])));
for (const [name, code] of [['unreachable', 0x00], ['nop', 0x01], ['return', 0x0f], ['drop', 0x1a], ['select', 0x1b]] as const) OPCODES.set(name, [code]);
const WITH_INDEX: Readonly<Record<string, number>> = {
  br: 0x0c, br_if: 0x0d, call: 0x10, 'local.get': 0x20, 'local.set': 0x21, 'local.tee': 0x22
};
const BLOCKS: Readonly<Record<string, number>> = {block: 0x02, loop: 0x03, if: 0x04};
const ELSE = 0x05, END = 0x0b, VOID = 0x40, BR_TABLE = 0x0e;
const MAX_DEPTH = 500;

export function assembleWat(source: string): WatFunction[] {
  let items = parse(source);
  const [first] = items;
  if (items.length === 1 && isList(first) && textOf(first.items[0]) === 'module') items = first.items.slice(1);
  const functions = items.map((item) => {
    if (!isList(item) || textOf(item.items[0]) !== 'func') {
      const what = isList(item) ? textOf(item.items[0]) ?? '(' : item.text;
      throw compileError(`Only (func …) can stand here, not ${what}.`, item.line);
    }
    return declare(item);
  });
  const names = nameIndex(functions.map(({made}) => made), 'function');
  for (const {made, body, locals} of functions) new Assembler(made, locals, names).run(body);
  return functions.map(({made}) => made);
}

function parse(source: string): Item[] {
  const top: Item[] = [];
  const open: List[] = [];
  let line = 1;
  // Comments, brackets, texts, and anything else up to the next of them.
  const token = /\(;|;;[^\n]*|[()]|"(?:[^"\\\n]|\\.)*"|\n|[^\S\n]+|[^\s()";]+|./gu;
  for (let match = token.exec(source); match; match = token.exec(source)) {
    const [text] = match;
    if (text === '\n') line++;
    else if (text === '(;') {
      const start = line;
      let depth = 1;
      while (depth > 0) {
        const next = /\(;|;\)|\n/gu;
        next.lastIndex = token.lastIndex;
        const found = next.exec(source);
        if (!found) throw compileError('This comment has no end.', start);
        if (found[0] === '\n') line++;
        else depth += found[0] === '(;' ? 1 : -1;
        token.lastIndex = next.lastIndex;
      }
    } else if (text === '(') {
      const list = {items: [], line};
      (open.at(-1)?.items ?? top).push(list);
      open.push(list);
      if (open.length > MAX_DEPTH) throw compileError('The brackets are nested too deeply.', line);
    } else if (text === ')') {
      if (!open.pop()) throw compileError('This ) has no (.', line);
    } else if (!/^(?:\s|;;)/u.test(text)) (open.at(-1)?.items ?? top).push({text, line});
  }
  const left = open.at(-1);
  if (left) throw compileError('This ( has no ).', left.line);
  return top;
}

const textOf = (item: Item | undefined): string | undefined => (item && 'text' in item ? item.text : undefined);

function typeOf(item: Item): WatType {
  const text = textOf(item);
  if (text !== undefined && Object.hasOwn(TYPE_CODES, text)) return text as WatType;
  throw compileError(`A type must be i32, i64, f32 or f64, not ${text ?? '('}.`, item.line);
}

interface Named {name: string | undefined; line: number}

function nameIndex(all: readonly Named[], what: string): Map<string, number> {
  const names = new Map<string, number>();
  all.forEach(({name, line}, index) => {
    if (name === undefined) return;
    if (names.has(name)) throw compileError(`There are two of the ${what} ${name}.`, line);
    names.set(name, index);
  });
  return names;
}

function declare({items, line}: List): {made: WatFunction; body: Item[]; locals: Map<string, number>} {
  const rest = items.slice(1);
  const made: WatFunction = {name: undefined, line, params: [], results: [], locals: [], code: [], lines: []};
  if (textOf(rest[0])?.startsWith('$')) made.name = textOf(rest.shift());
  const names: Named[] = [];
  const order = ['export', 'param', 'result', 'local'];
  let reached = 0;
  for (; isList(rest[0]); rest.shift()) {
    const [head, ...parts] = rest[0].items;
    const at = order.indexOf(textOf(head) ?? '');
    if (at < 0) break;
    if (at < reached) throw compileError(`(${order[at]} …) must come before (${order[reached]} …).`, rest[0].line);
    reached = at;
    if (at === 0) continue;
    const name = at !== 2 && textOf(parts[0])?.startsWith('$') ? textOf(parts.shift()) : undefined;
    if (name !== undefined && parts.length !== 1) throw compileError(`${name} needs one type.`, rest[0].line);
    const types = parts.map(typeOf);
    (at === 1 ? made.params : at === 2 ? made.results : made.locals).push(...types);
    if (at !== 2) names.push(...types.map(() => ({name, line: rest[0]!.line})));
  }
  return {made, body: rest, locals: nameIndex(names, 'local variable')};
}

class Assembler {
  /** Names of the blocks around, the innermost last. */
  private readonly labels: (string | undefined)[] = [];
  private items: Item[] = [];
  private at = 0;

  public constructor(
    private readonly made: WatFunction, private readonly locals: ReadonlyMap<string, number>, private readonly functions: ReadonlyMap<string, number>
  ) {}

  public run(body: Item[]): void {
    this.sequence(body, this.made.line);
  }

  private emit(line: number, ...code: number[]): void {
    this.made.lines.push({at: this.made.code.length, line});
    for (const byte of code) this.made.code.push(byte);
  }

  /** A row of instructions, folded or flat. Flat blocks have to end within the row. */
  private sequence(items: Item[], line: number): void {
    const outer = [this.items, this.at] as const;
    [this.items, this.at] = [items, 0];
    const open: {line: number; canElse: boolean}[] = [];
    while (this.at < items.length) {
      const item = items[this.at++]!;
      if (isList(item)) {
        this.folded(item);
        continue;
      }
      const {text} = item;
      if (Object.hasOwn(BLOCKS, text)) {
        this.begin(item);
        open.push({line: item.line, canElse: text === 'if'});
      } else if (text === 'else' || text === 'end') {
        const block = open.at(-1);
        if (!block || (text === 'else' && !block.canElse)) throw compileError(`This ${text} belongs to no block.`, item.line);
        if (textOf(items[this.at])?.startsWith('$') && textOf(items[this.at++]) !== this.labels.at(-1)) {
          throw compileError(`This ${text} names another block.`, item.line);
        }
        if (text === 'else') {
          block.canElse = false;
          this.emit(item.line, ELSE);
        } else {
          open.pop();
          this.finish(item.line);
        }
      } else this.plain(item, []);
    }
    const left = open.at(-1);
    if (left) throw compileError('This block has no end.', left.line ?? line);
    [this.items, this.at] = outer;
  }

  private begin(head: Atom): void {
    this.labels.push(textOf(this.items[this.at])?.startsWith('$') ? textOf(this.items[this.at++]) : undefined);
    let type: number = VOID;
    const next = this.items[this.at];
    if (isList(next) && textOf(next.items[0]) === 'result') {
      if (next.items.length !== 2) throw compileError('A block has one result at most.', next.line);
      type = TYPE_CODES[typeOf(next.items[1]!)];
      this.at++;
    }
    this.emit(head.line, BLOCKS[head.text]!, type);
  }

  private finish(line: number): void {
    this.labels.pop();
    this.emit(line, END);
  }

  private folded(list: List): void {
    const [head, ...rest] = list.items;
    if (!head || isList(head)) throw compileError('An instruction must stand after (.', list.line);
    if (!Object.hasOwn(BLOCKS, head.text)) {
      const operands = rest.filter(isList);
      const from = rest.findIndex(isList);
      if (from >= 0 && rest.slice(from).some((item) => !isList(item))) {
        throw compileError(`What ${head.text} works on must be in brackets.`, list.line);
      }
      this.plain(head, operands, rest.filter((item): item is Atom => !isList(item)));
      return;
    }
    const outer = [this.items, this.at] as const;
    [this.items, this.at] = [rest, 0];
    if (head.text !== 'if') {
      this.begin(head);
      this.sequence(rest.slice(this.at), list.line);
    } else {
      // The condition is written after the label and the result, but comes first.
      const isPart = (item: Item, name: string) => isList(item) && textOf(item.items[0]) === name;
      const then = rest.findIndex((item) => isPart(item, 'then'));
      if (then < 0) throw compileError('This if has no (then …).', list.line);
      const label = textOf(rest[0])?.startsWith('$') ? 1 : 0;
      const start = label + (rest[label] && isPart(rest[label], 'result') ? 1 : 0);
      this.sequence(rest.slice(start, then), list.line);
      this.begin(head);
      const otherwise = rest[then + 1];
      if (rest.length > then + 2 || (otherwise && !isPart(otherwise, 'else'))) {
        throw compileError('After (then …) there can only be one (else …).', list.line);
      }
      this.sequence((rest[then] as List).items.slice(1), list.line);
      if (otherwise) {
        this.emit(otherwise.line, ELSE);
        this.sequence((otherwise as List).items.slice(1), otherwise.line);
      }
    }
    this.finish(list.line);
    [this.items, this.at] = outer;
  }

  /** One instruction. What follows it is given when it is folded, and otherwise read from the row. */
  private plain({text, line}: Atom, operands: readonly List[], given?: Atom[]): void {
    const next = (): Atom => {
      const item = given ? given.shift() : this.items[this.at++];
      if (!item || isList(item)) throw compileError(`Something is missing after ${text}.`, line);
      return item;
    };
    let code: readonly number[];
    const simple = OPCODES.get(text);
    if (simple) code = simple;
    else if (Object.hasOwn(WITH_INDEX, text)) code = [WITH_INDEX[text]!, ...unsigned(this.index(text, next()))];
    else if (text === 'br_table') {
      const isTarget = (item: Item | undefined) => /^(?:\$|\d)/u.test(textOf(item) ?? '');
      const targets = [this.index('br', next())];
      while (isTarget(given ? given[0] : this.items[this.at])) targets.push(this.index('br', next()));
      code = [BR_TABLE, ...unsigned(targets.length - 1), ...targets.flatMap(unsigned)];
    } else if (/^[if](?:32|64)\.const$/u.test(text)) code = constant(text.slice(0, 3) as WatType, next());
    else throw compileError(`${text} cannot be used here.`, line);
    if (given?.length) throw compileError(`${given[0]!.text} cannot stand after ${text}.`, line);
    for (const operand of operands) this.folded(operand);
    this.emit(line, ...code);
  }

  private index(instruction: string, {text, line}: Atom): number {
    if (/^\d+$/u.test(text)) return Number(text) >>> 0;
    const found = instruction === 'call' ? this.functions.get(text)
      : instruction.startsWith('local') ? this.locals.get(text)
        : this.labels.includes(text) ? this.labels.length - 1 - this.labels.lastIndexOf(text) : undefined;
    if (found === undefined) throw compileError(`There is no ${text} here.`, line);
    return found;
  }
}

function constant(type: WatType, {text, line}: Atom): number[] {
  const plain = text.replace(/(?<=[\da-f])_(?=[\da-f])/giu, '');
  const wrong = () => compileError(`${text} is not a number of the type ${type}.`, line);
  if (type === 'i32' || type === 'i64') {
    const match = /^([+-]?)(\d+|0x[\da-f]+)$/iu.exec(plain);
    if (!match) throw wrong();
    const bits = type === 'i32' ? 32 : 64;
    const value = BigInt(match[2]!) * (match[1] === '-' ? -1n : 1n);
    if (value < -(1n << BigInt(bits - 1)) || value >= 1n << BigInt(bits)) throw wrong();
    return [type === 'i32' ? 0x41 : 0x42, ...signed(BigInt.asIntN(bits, value))];
  }
  const special = /^([+-]?)(inf|nan)$/u.exec(plain);
  if (!special && !/^[+-]?(?:\d+\.?\d*(?:e[+-]?\d+)?|0x[\da-f]+)$/iu.test(plain)) throw wrong();
  const size = special ? (special[2] === 'inf' ? Infinity : NaN) : Number(plain.replace(/^[+-]/u, ''));
  const value = plain.startsWith('-') ? -size : size;
  const bytes = type === 'f32' ? new Uint8Array(Float32Array.of(value).buffer) : new Uint8Array(Float64Array.of(value).buffer);
  if (!special && !Number.isFinite(type === 'f32' ? Math.fround(value) : value)) throw wrong();
  return [type === 'f32' ? 0x43 : 0x44, ...bytes];
}

function unsigned(value: number): number[] {
  const bytes: number[] = [];
  do {
    const low = value & 127;
    value >>>= 7;
    bytes.push(value ? low | 128 : low);
  } while (value);
  return bytes;
}

function signed(value: bigint): number[] {
  const bytes: number[] = [];
  for (;;) {
    const low = Number(value & 127n);
    value >>= 7n;
    // The highest bit of the last byte is the sign.
    if (value === (low & 64 ? -1n : 0n)) return [...bytes, low];
    bytes.push(low | 128);
  }
}
