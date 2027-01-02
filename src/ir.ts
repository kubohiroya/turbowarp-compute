/**
 * The program that a function is lowered to, before any engine sees it. It works on numbers and
 * booleans only, has no side effect, and always ends in `return`.
 */
/** `num` is a number without a declared type: 64 bits on the CPU and 32 on a GPU. */
export type NumberType = 'num' | 'f32' | 'i32' | 'u32';
export type ValueType = NumberType | 'bool';
export const isInteger = (type: ValueType): type is 'i32' | 'u32' => type === 'i32' || type === 'u32';

export const MATH_FUNCTIONS = [
  'abs', 'floor', 'ceiling', 'sqrt', 'round', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'e ^', '10 ^'
] as const;
export type MathFunction = (typeof MATH_FUNCTIONS)[number];
export type Arithmetic = 'add' | 'subtract' | 'multiply' | 'divide' | 'mod';
export type BitOperation = 'and' | 'or' | 'xor' | 'left' | 'right';
export type Comparison = 'lt' | 'gt' | 'equals';

/** How the numbers of an array are stored. Whatever it is, a function reads them as `num`. */
export type ArrayKind = 'f64' | 'f32' | 'i32' | 'u32' | 'i16' | 'u16' | 'i8' | 'u8';

/** Where `type` can be left out, it is `num`. Both sides of an operation have the same type. */
export type Expression =
  | {op: 'const'; value: number; type?: NumberType}
  | {op: 'true' | 'false'}
  | {op: 'param' | 'local'; index: number; type: ValueType}
  | {op: Arithmetic; type?: NumberType; left: Expression; right: Expression}
  | {op: 'math'; name: MathFunction; type?: NumberType; value: Expression}
  | {op: Comparison; left: Expression; right: Expression}
  | {op: 'and' | 'or'; left: Expression; right: Expression}
  | {op: 'not'; value: Expression}
  /** A boolean used as a number: 1 or 0. */
  | {op: 'number'; type?: NumberType; value: Expression}
  /** A number of another type. To an integer, it loses its fraction and wraps around. */
  | {op: 'convert'; type: NumberType; value: Expression}
  | {op: 'bits'; name: BitOperation; type: 'i32' | 'u32'; left: Expression; right: Expression}
  /** A value from outside the function that was read when the task started; always a number. */
  | {op: 'outer'; index: number}
  /** One number of an array: by its place, by row and column, or also by channel for a picture. All count from 0. With a type, the array holds that type. */
  | {op: 'read'; type?: 'f32' | 'i32' | 'u32'; array: number; at: readonly [Expression] | readonly [Expression, Expression]; channel?: number}
  /** A cell of the table that the steps go through, counted from the own one. Only for a kernel with `grid`. */
  | {op: 'neighbor'; right: Expression; down: Expression}
  | {op: 'size'; array: number; what: 'length' | 'rows' | 'columns'}
  /** Stops the task unless the value (`num` or `f32`) is a finite number, and a whole one if asked. */
  | {op: 'checked'; whole: boolean; value: Expression}
  /** Calls one of `Program.functions`. */
  | {op: 'call'; index: number; type: ValueType; args: readonly Expression[]};

export type Statement =
  | {op: 'set'; index: number; value: Expression}
  | {op: 'if'; condition: Expression; then: Statement[]; otherwise: Statement[]}
  | {op: 'until'; condition: Expression; body: Statement[]}
  | {op: 'repeat'; times: Expression; body: Statement[]}
  | {op: 'return'; value: Expression};

export interface Signature {
  readonly params: readonly {readonly name: string; readonly type: ValueType}[];
  readonly result: ValueType;
}

export interface FunctionBody extends Signature {
  /** Local variables. They start at 0. */
  readonly locals: readonly ValueType[];
  readonly body: readonly Statement[];
}

export interface Program extends FunctionBody {
  readonly version: 2;
  /** Functions that are called. Each one calls only those before it, so there is no recursion. */
  readonly functions: readonly FunctionBody[];
  /** How many values from outside there are. */
  readonly outer: number;
  /** It asks for 64 bits, which a GPU does not have. */
  readonly double?: boolean;
}

/** A function written by hand in the language of an engine. It reads nothing but its arguments. */
export interface Handwritten extends Signature {
  readonly language: 'wat' | 'wgsl';
  readonly source: string;
  readonly double?: boolean;
}
export const isHandwritten = (program: Program | Handwritten): program is Handwritten => 'language' in program;

export function typeOf(expression: Expression): ValueType {
  switch (expression.op) {
    case 'param': case 'local': case 'call': case 'convert': case 'bits': return expression.type;
    case 'true': case 'false': case 'lt': case 'gt': case 'equals': case 'and': case 'or': case 'not': return 'bool';
    case 'outer': case 'size': case 'neighbor': return 'num';
    case 'checked': return typeOf(expression.value);
    default: return expression.type ?? 'num';
  }
}
