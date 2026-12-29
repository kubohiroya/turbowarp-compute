/**
 * The program that a function is lowered to, before any engine sees it. It works on numbers (f64) and
 * booleans only, has no side effect, and always ends in `return`.
 */
export type ValueType = 'num' | 'bool';

export const MATH_FUNCTIONS = [
  'abs', 'floor', 'ceiling', 'sqrt', 'round', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'e ^', '10 ^'
] as const;
export type MathFunction = (typeof MATH_FUNCTIONS)[number];
export type Arithmetic = 'add' | 'subtract' | 'multiply' | 'divide' | 'mod';
export type Comparison = 'lt' | 'gt' | 'equals';

export type Expression =
  | {op: 'const'; value: number}
  | {op: 'true' | 'false'}
  | {op: 'param' | 'local'; index: number; type: ValueType}
  | {op: Arithmetic; left: Expression; right: Expression}
  | {op: 'math'; name: MathFunction; value: Expression}
  | {op: Comparison; left: Expression; right: Expression}
  | {op: 'and' | 'or'; left: Expression; right: Expression}
  | {op: 'not'; value: Expression}
  /** A boolean used as a number: 1 or 0. */
  | {op: 'number'; value: Expression}
  /** A value from outside the function that was read when the task started; always a number. */
  | {op: 'outer'; index: number}
  /** Stops the task unless the value is a finite number, and a whole one if asked. */
  | {op: 'checked'; whole: boolean; value: Expression}
  /** Calls one of `Program.functions`. */
  | {op: 'call'; index: number; type: ValueType; args: readonly Expression[]};

export type Statement =
  | {op: 'set'; index: number; value: Expression}
  | {op: 'if'; condition: Expression; then: Statement[]; otherwise: Statement[]}
  | {op: 'until'; condition: Expression; body: Statement[]}
  | {op: 'repeat'; times: Expression; body: Statement[]}
  | {op: 'return'; value: Expression};

export interface FunctionBody {
  readonly params: readonly {readonly name: string; readonly type: ValueType}[];
  /** Local variables. They start at 0. */
  readonly locals: readonly ValueType[];
  readonly result: ValueType;
  readonly body: readonly Statement[];
}

export interface Program extends FunctionBody {
  readonly version: 2;
  /** Functions that are called. Each one calls only those before it, so there is no recursion. */
  readonly functions: readonly FunctionBody[];
  /** How many values from outside there are. */
  readonly outer: number;
}

export function typeOf(expression: Expression): ValueType {
  switch (expression.op) {
    case 'param': case 'local': case 'call': return expression.type;
    case 'true': case 'false': case 'lt': case 'gt': case 'equals': case 'and': case 'or': case 'not': return 'bool';
    default: return 'num';
  }
}
