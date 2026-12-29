import {
  isHandwritten, isInteger, typeOf, type Expression, type FunctionBody, type Handwritten, type MathFunction, type Statement, type ValueType
} from './ir.js';
import {readWgsl, WGSL_TYPES} from './handwritten-wgsl.js';
import type {AnyKernel} from './kernel.js';
import {compileError, signatureText} from './wat.js';

/**
 * How often one item may go round its loops, all of them together. Work on a GPU cannot be stopped, and one
 * that does not answer holds up the whole screen.
 */
export const MAX_ROUNDS = 100_000;
export const WORKGROUP_SIZE = 64;

/** Around every function, also one written by hand, which may use any name that does not begin like these. */
const FRAME = `
struct compute_Span { start: u32, count: u32 }
@group(0) @binding(0) var<uniform> compute_span: compute_Span;
@group(0) @binding(1) var<storage, read> compute_args: array<u32>;
@group(0) @binding(2) var<storage, read> compute_items: array<u32>;
@group(0) @binding(3) var<storage, read_write> compute_results: array<u32>;
@group(0) @binding(4) var<storage, read_write> compute_faults: array<atomic<u32>, 2>;
var<private> compute_failed: u32;
var<private> compute_rounds: u32;
fn compute_stop(why: u32) { if (compute_failed == 0u) { compute_failed = why; } }
fn compute_tired() -> bool {
  compute_rounds += 1u;
  if (compute_rounds > ${MAX_ROUNDS}u) { compute_stop(2u); }
  return compute_failed != 0u;
}
`;

/**
 * Numbers have 32 bits here, and WGSL promises nothing about infinity and NaN. So whatever would make one
 * is reported, and bits are looked at where a comparison could be compiled away.
 */
const HELPERS = `
fn ok(x: f32) -> f32 { if ((bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u) { compute_stop(1u); } return x; }
fn whole(x: f32) -> f32 { if (floor(ok(x)) != x) { compute_stop(1u); } return x; }
// A constant that went through a function is no constant any more, so sums of them are not worked out early.
fn k(x: f32) -> f32 { return x; }
fn ki(x: i32) -> i32 { return x; }
fn ku(x: u32) -> u32 { return x; }
fn lt(a: f32, b: f32) -> bool { return ok(a) < ok(b); }
fn gt(a: f32, b: f32) -> bool { return ok(a) > ok(b); }
fn equals(a: f32, b: f32) -> bool { return ok(a) == ok(b); }
// A quotient may be a little off, which matters before rounding down. If a whole one fits, it is the right one.
fn divide(a: f32, b: f32) -> f32 {
  if (ok(b) == 0f) { compute_stop(1u); return 0f; }
  let q = a / b;
  let near = round(q);
  return select(q, near, near * b == a);
}
fn modulo(a: f32, b: f32) -> f32 {
  var rest = ok(a) - b * floor(divide(a, b));
  if (b > 0f) {
    if (rest < 0f) { rest += b; }
    if (rest >= b) { rest -= b; }
  } else {
    if (rest > 0f) { rest += b; }
    if (rest <= b) { rest -= b; }
  }
  return rest;
}
fn moduloi(a: i32, b: i32) -> i32 {
  if (b == 0) { compute_stop(1u); return 0; }
  let rest = a % b;
  return select(rest, rest + b, rest != 0 && (rest ^ b) < 0);
}
fn modulou(a: u32, b: u32) -> u32 { if (b == 0u) { compute_stop(1u); return 0u; } return a % b; }
// Cuts off the fraction and wraps around. A number this large is a multiple of 256, so nothing is rounded.
fn integer(x: f32) -> i32 {
  let cut = trunc(ok(x));
  if (abs(cut) < 2147483648f) { return i32(cut); }
  return bitcast<i32>(u32(cut - floor(cut * 2.3283064365386963e-10f) * 4294967296f));
}
fn halves(x: f32) -> f32 { let low = floor(ok(x)); return select(low, low + 1f, x - low >= 0.5f); }
fn root(x: f32) -> f32 { if (ok(x) < 0f) { compute_stop(1u); return 0f; } return sqrt(x); }
fn ln(x: f32) -> f32 { if (ok(x) <= 0f) { compute_stop(1u); return 0f; } return log(x); }
// Sine of x degrees and some quarter turns, exact at every quarter.
fn wave(x: f32, quarters: f32) -> f32 {
  let q = round(ok(x) / 90f);
  let rest = (x - q * 90f) * 0.017453292f;
  let turn = q + quarters - 4f * floor((q + quarters) * 0.25f);
  let size = select(sin(rest), cos(rest), turn == 1f || turn == 3f);
  return select(size, -size, turn >= 2f);
}
fn unit(x: f32) -> f32 { if (abs(ok(x)) > 1f) { compute_stop(1u); return 0f; } return x; }
`;

const MATH: Readonly<Record<MathFunction, (value: string) => string>> = {
  abs: (x) => `abs(${x})`,
  floor: (x) => `floor(ok(${x}))`,
  ceiling: (x) => `ceil(ok(${x}))`,
  round: (x) => `halves(${x})`,
  sqrt: (x) => `root(${x})`,
  sin: (x) => `wave(${x}, 0f)`,
  cos: (x) => `wave(${x}, 1f)`,
  tan: (x) => `divide(wave(${x}, 0f), wave(${x}, 1f))`,
  asin: (x) => `(asin(unit(${x})) * 57.29578f)`,
  acos: (x) => `(acos(unit(${x})) * 57.29578f)`,
  atan: (x) => `(atan(ok(${x})) * 57.29578f)`,
  ln: (x) => `ln(${x})`,
  log: (x) => `(ln(${x}) * 0.4342945f)`,
  'e ^': (x) => `ok(exp(ok(${x})))`,
  '10 ^': (x) => `ok(pow(10f, ok(${x})))`
};
const COMPARISON = {lt: '<', gt: '>', equals: '=='} as const;
const BITS = {and: '&', or: '|', xor: '^'} as const;
const ARITHMETIC = {add: '+', subtract: '-', multiply: '*'} as const;

const wgslType = (type: ValueType) => WGSL_TYPES[type];
const zero = (type: ValueType) => `${wgslType(type)}()`;

/** Turns a program into a compute shader that works out one item in each invocation. */
export function compileWgsl({program, bindings}: AnyKernel): string {
  const passed = bindings.map((binding, index) => {
    const type = program.params[index]!.type;
    if (binding === 'index') return `${wgslType(type)}(compute_span.start + id.x)`;
    const bits = binding === 'item' ? 'compute_items[id.x]' : `compute_args[${binding.arg}]`;
    return type === 'bool' ? `(${bits} != 0u)` : `bitcast<${wgslType(type)}>(${bits})`;
  });
  const argCount = bindings.filter((binding) => typeof binding === 'object').length;
  // A handwritten source comes first, so that its lines keep their numbers.
  return `${isHandwritten(program) ? writtenText(program) : `${HELPERS}
${program.functions.map((body, index) => functionText(`f${index}`, body, argCount)).join('\n')}
${functionText('kernel', program, argCount)}`}
${FRAME}
@compute @workgroup_size(${WORKGROUP_SIZE})
fn compute_main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= compute_span.count) { return; }
  let result = kernel(${passed.join(', ')});
  let bits = ${program.result === 'bool' ? 'u32(result)' : 'bitcast<u32>(result)'};
  compute_results[id.x] = bits;${wgslType(program.result) === 'f32' ? '\n  if ((bits & 0x7f800000u) == 0x7f800000u) { compute_stop(1u); }' : ''}
  if (compute_failed != 0u) { atomicMin(&compute_faults[compute_failed - 1u], id.x); }
}
`;
}

function writtenText({source, params, result}: Handwritten): string {
  const written = readWgsl(source, 'compute_tired()');
  const found = signatureText(written.params, written.result);
  const expected = signatureText(params.map(({type}) => wgslType(type)), wgslType(result));
  if (found !== expected) throw compileError(`kernel is ${found}, but the definition of the function needs ${expected}.`);
  return written.code;
}

/** Checks what can be known without a GPU. */
export function checkWgsl(program: Handwritten): void {
  writtenText(program);
}

function functionText(name: string, {params, locals, result, body}: FunctionBody, argCount: number): string {
  let counters = 0;

  const finite = (node: Expression) => (['num', 'f32'].includes(typeOf(node)) ? `ok(${expression(node)})` : expression(node));
  function expression(node: Expression): string {
    switch (node.op) {
      case 'const': return isInteger(typeOf(node)) ? `${node.type === 'i32' ? 'ki(i32' : 'ku(u32'}(${node.value}))` : `k(${literal(node.value)})`;
      case 'true': case 'false': return node.op;
      case 'param': return `p${node.index}`;
      case 'local': return `v${node.index}`;
      case 'outer': return `bitcast<f32>(compute_args[${argCount + node.index}])`;
      case 'number': return `${wgslType(typeOf(node))}(${expression(node.value)})`;
      case 'convert': return convert(node.value, node.type);
      case 'bits': return bits(node);
      case 'checked': return `${node.whole ? 'whole' : 'ok'}(${expression(node.value)})`;
      case 'call': return `f${node.index}(${node.args.map(expression).join(', ')})`;
      case 'not': return `!(${expression(node.value)})`;
      // These work out both sides, unlike && and ||.
      case 'and': return `(${expression(node.left)} & ${expression(node.right)})`;
      case 'or': return `(${expression(node.left)} | ${expression(node.right)})`;
      case 'add': case 'subtract': case 'multiply':
        return `(${expression(node.left)} ${ARITHMETIC[node.op]} ${expression(node.right)})`;
      case 'divide': return `divide(${expression(node.left)}, ${expression(node.right)})`;
      case 'mod': return `modulo${typeOf(node) === 'i32' ? 'i' : typeOf(node) === 'u32' ? 'u' : ''}(${expression(node.left)}, ${expression(node.right)})`;
      case 'math': return isInteger(typeOf(node)) ? `abs(${expression(node.value)})` : MATH[node.name](expression(node.value));
      case 'lt': case 'gt': case 'equals':
        if (isInteger(typeOf(node.left))) return `(${expression(node.left)} ${COMPARISON[node.op]} ${expression(node.right)})`;
        return `${node.op}(${expression(node.left)}, ${expression(node.right)})`;
    }
  }

  function convert(value: Expression, type: ValueType): string {
    const from = typeOf(value);
    const text = expression(value);
    if (wgslType(from) === wgslType(type)) return text;
    if (type === 'num' || type === 'f32') return `f32(${text})`;
    if (isInteger(from)) return `bitcast<${type}>(${text})`;
    return type === 'i32' ? `integer(${text})` : `bitcast<u32>(integer(${text}))`;
  }

  function bits({name, type, left, right}: Extract<Expression, {op: 'bits'}>): string {
    if (name === 'left' || name === 'right') {
      const by = type === 'i32' ? `bitcast<u32>(${expression(right)})` : expression(right);
      return `(${expression(left)} ${name === 'left' ? '<<' : '>>'} (${by} & 31u))`;
    }
    return `(${expression(left)} ${BITS[name]} ${expression(right)})`;
  }

  const stack = (statements: readonly Statement[]): string => statements.map(statement).join('\n');
  function statement(node: Statement): string {
    switch (node.op) {
      case 'set': return `v${node.index} = ${expression(node.value)};`;
      case 'if': return `if (${expression(node.condition)}) {\n${stack(node.then)}\n} else {\n${stack(node.otherwise)}\n}`;
      case 'until': return `loop {\nif (${expression(node.condition)}) { break; }\nif (compute_tired()) { break; }\n${stack(node.body)}\n}`;
      case 'repeat': {
        const left = `r${counters++}`;
        return `var ${left} = ok(${expression(node.times)});
loop {\nif (${left} < 0.5f) { break; }\nif (compute_tired()) { break; }\n${left} -= 1f;\n${stack(node.body)}\n}`;
      }
      case 'return': return `return ${finite(node.value)};`;
    }
  }

  return `fn ${name}(${params.map(({type}, index) => `p${index}: ${wgslType(type)}`).join(', ')}) -> ${wgslType(result)} {
${locals.map((type, index) => `var v${index}: ${wgslType(type)};`).join('\n')}
${stack(body)}
return ${zero(result)};
}`;
}

const literal = (value: number): string => `${Math.fround(value)}f`;
