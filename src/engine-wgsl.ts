import {typeOf, type Expression, type FunctionBody, type MathFunction, type Statement, type ValueType} from './ir.js';
import type {Kernel} from './kernel.js';

/**
 * How often one item may go round its loops, all of them together. Work on a GPU cannot be stopped, and one
 * that does not answer holds up the whole screen.
 */
export const MAX_ROUNDS = 100_000;
export const WORKGROUP_SIZE = 64;

/**
 * Numbers have 32 bits here, and WGSL promises nothing about infinity and NaN. So whatever would make one
 * is reported, and bits are looked at where a comparison could be compiled away.
 */
const HELPERS = `
var<private> failed: u32;
var<private> rounds: u32;
fn stop(why: u32) { if (failed == 0u) { failed = why; } }
fn ok(x: f32) -> f32 { if ((bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u) { stop(1u); } return x; }
fn whole(x: f32) -> f32 { if (floor(ok(x)) != x) { stop(1u); } return x; }
fn tired() -> bool { rounds += 1u; if (rounds > ${MAX_ROUNDS}u) { stop(2u); } return failed != 0u; }
// A constant that went through a function is no constant any more, so sums of them are not worked out early.
fn k(x: f32) -> f32 { return x; }
fn num(x: bool) -> f32 { return select(0f, 1f, x); }
fn lt(a: f32, b: f32) -> bool { return ok(a) < ok(b); }
fn gt(a: f32, b: f32) -> bool { return ok(a) > ok(b); }
fn equals(a: f32, b: f32) -> bool { return ok(a) == ok(b); }
// A quotient may be a little off, which matters before rounding down. If a whole one fits, it is the right one.
fn divide(a: f32, b: f32) -> f32 {
  if (ok(b) == 0f) { stop(1u); return 0f; }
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
fn halves(x: f32) -> f32 { let low = floor(ok(x)); return select(low, low + 1f, x - low >= 0.5f); }
fn root(x: f32) -> f32 { if (ok(x) < 0f) { stop(1u); return 0f; } return sqrt(x); }
fn ln(x: f32) -> f32 { if (ok(x) <= 0f) { stop(1u); return 0f; } return log(x); }
// Sine of x degrees and some quarter turns, exact at every quarter.
fn wave(x: f32, quarters: f32) -> f32 {
  let q = round(ok(x) / 90f);
  let rest = (x - q * 90f) * 0.017453292f;
  let turn = q + quarters - 4f * floor((q + quarters) * 0.25f);
  let size = select(sin(rest), cos(rest), turn == 1f || turn == 3f);
  return select(size, -size, turn >= 2f);
}
fn unit(x: f32) -> f32 { if (abs(ok(x)) > 1f) { stop(1u); return 0f; } return x; }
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
const ARITHMETIC = {add: '+', subtract: '-', multiply: '*'} as const;

const wgslType = (type: ValueType) => (type === 'bool' ? 'bool' : 'f32');

/** Turns a program into a compute shader that works out one item in each invocation. */
export function compileWgsl({program, bindings}: Kernel): string {
  const argCount = bindings.filter((binding) => typeof binding === 'object').length;
  const passed = bindings.map((binding, index) => {
    const value = binding === 'index' ? 'f32(span.start + id.x)' : binding === 'item' ? 'items[id.x]' : `args[${binding.arg}]`;
    return program.params[index]!.type === 'bool' ? `(${value} != 0f)` : value;
  });
  return `struct Span { start: u32, count: u32 }
@group(0) @binding(0) var<uniform> span: Span;
@group(0) @binding(1) var<storage, read> args: array<f32>;
@group(0) @binding(2) var<storage, read> items: array<f32>;
@group(0) @binding(3) var<storage, read_write> results: array<f32>;
@group(0) @binding(4) var<storage, read_write> faults: array<atomic<u32>, 2>;
${HELPERS}
${program.functions.map((body, index) => functionText(`f${index}`, body, argCount)).join('\n')}
${functionText('kernel', program, argCount)}
@compute @workgroup_size(${WORKGROUP_SIZE})
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= span.count) { return; }
  results[id.x] = ${program.result === 'bool' ? 'num' : 'ok'}(kernel(${passed.join(', ')}));
  if (failed != 0u) { atomicMin(&faults[failed - 1u], id.x); }
}
`;
}

function functionText(name: string, {params, locals, result, body}: FunctionBody, argCount: number): string {
  let counters = 0;

  function expression(node: Expression): string {
    switch (node.op) {
      case 'const': return `k(${literal(node.value)})`;
      case 'true': case 'false': return node.op;
      case 'param': return `p${node.index}`;
      case 'local': return `v${node.index}`;
      case 'outer': return `args[${argCount + node.index}]`;
      case 'number': return `num(${expression(node.value)})`;
      case 'checked': return `${node.whole ? 'whole' : 'ok'}(${expression(node.value)})`;
      case 'call': return `f${node.index}(${node.args.map(expression).join(', ')})`;
      case 'not': return `!(${expression(node.value)})`;
      // These work out both sides, unlike && and ||.
      case 'and': return `(${expression(node.left)} & ${expression(node.right)})`;
      case 'or': return `(${expression(node.left)} | ${expression(node.right)})`;
      case 'add': case 'subtract': case 'multiply':
        return `(${expression(node.left)} ${ARITHMETIC[node.op]} ${expression(node.right)})`;
      case 'divide': return `divide(${expression(node.left)}, ${expression(node.right)})`;
      case 'mod': return `modulo(${expression(node.left)}, ${expression(node.right)})`;
      case 'math': return MATH[node.name](expression(node.value));
      case 'lt': case 'gt': case 'equals': return `${node.op}(${expression(node.left)}, ${expression(node.right)})`;
    }
  }

  const stack = (statements: readonly Statement[]): string => statements.map(statement).join('\n');
  function statement(node: Statement): string {
    switch (node.op) {
      case 'set': return `v${node.index} = ${expression(node.value)};`;
      case 'if': return `if (${expression(node.condition)}) {\n${stack(node.then)}\n} else {\n${stack(node.otherwise)}\n}`;
      case 'until': return `loop {\nif (${expression(node.condition)}) { break; }\nif (tired()) { break; }\n${stack(node.body)}\n}`;
      case 'repeat': {
        const left = `r${counters++}`;
        return `var ${left} = ok(${expression(node.times)});
loop {\nif (${left} < 0.5f) { break; }\nif (tired()) { break; }\n${left} -= 1f;\n${stack(node.body)}\n}`;
      }
      case 'return': {
        const value = expression(node.value);
        return `return ${typeOf(node.value) === 'bool' ? value : `ok(${value})`};`;
      }
    }
  }

  return `fn ${name}(${params.map(({type}, index) => `p${index}: ${wgslType(type)}`).join(', ')}) -> ${wgslType(result)} {
${locals.map((type, index) => `var v${index}: ${wgslType(type)};`).join('\n')}
${stack(body)}
return ${result === 'bool' ? 'false' : '0f'};
}`;
}

const literal = (value: number): string => `${Math.fround(value)}f`;
