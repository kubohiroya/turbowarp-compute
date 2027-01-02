import {
  isHandwritten, isInteger, typeOf, type ArrayKind, type Expression, type FunctionBody, type Handwritten, type MathFunction, type Statement, type ValueType
} from './ir.js';
import type {GridRule} from './grid.js';
import {readWgsl, WGSL_TYPES} from './handwritten-wgsl.js';
import type {AnyKernel, Kernel} from './kernel.js';
import {compileError, signatureText} from './wat.js';

export const WORKGROUP_SIZE = 64;

/** A workgroup of a grid works out a tile: it is as wide as the group, and goes down row by row. */
export const TILE_ROWS = 64;
/** How many dispatches of one submission can each report a fault. */
export const FAULT_SLOTS = 256;

/** Around every function, also one written by hand, which may use any name that does not begin like these. */
const FRAME = `
struct compute_Span { start: u32, count: u32 }
@group(0) @binding(0) var<uniform> compute_span: compute_Span;
@group(0) @binding(1) var<storage, read> compute_args: array<u32>;
@group(0) @binding(2) var<storage, read> compute_items: array<u32>;
@group(0) @binding(3) var<storage, read_write> compute_results: array<u32>;
@group(0) @binding(4) var<storage, read_write> compute_fault: atomic<u32>;
@group(0) @binding(5) var<storage, read> compute_data: array<u32>;
var<private> compute_failed: bool;
var<private> compute_outside: bool;
fn compute_stop() { compute_failed = true; }
`;

/**
 * Numbers have 32 bits here, and WGSL promises nothing about infinity and NaN. So whatever would make one
 * is reported, and bits are looked at where a comparison could be compiled away.
 */
const HELPERS = `
fn ok(x: f32) -> f32 { if ((bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u) { compute_stop(); } return x; }
fn whole(x: f32) -> f32 { if (floor(ok(x)) != x) { compute_stop(); } return x; }
// A constant that went through a function is no constant any more, so sums of them are not worked out early.
fn k(x: f32) -> f32 { return x; }
fn ki(x: i32) -> i32 { return x; }
fn ku(x: u32) -> u32 { return x; }
fn lt(a: f32, b: f32) -> bool { return ok(a) < ok(b); }
fn gt(a: f32, b: f32) -> bool { return ok(a) > ok(b); }
fn equals(a: f32, b: f32) -> bool { return ok(a) == ok(b); }
// A quotient may be a little off, which matters before rounding down. If a whole one fits, it is the right one.
fn divide(a: f32, b: f32) -> f32 {
  if (ok(b) == 0f) { compute_stop(); return 0f; }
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
  if (b == 0) { compute_stop(); return 0; }
  let rest = a % b;
  return select(rest, rest + b, rest != 0 && (rest ^ b) < 0);
}
fn modulou(a: u32, b: u32) -> u32 { if (b == 0u) { compute_stop(); return 0u; } return a % b; }
// Cuts off the fraction and wraps around. A number this large is a multiple of 256, so nothing is rounded.
fn integer(x: f32) -> i32 {
  let cut = trunc(ok(x));
  if (abs(cut) < 2147483648f) { return i32(cut); }
  return bitcast<i32>(u32(cut - floor(cut * 2.3283064365386963e-10f) * 4294967296f));
}
fn halves(x: f32) -> f32 { let low = floor(ok(x)); return select(low, low + 1f, x - low >= 0.5f); }
fn root(x: f32) -> f32 { if (ok(x) < 0f) { compute_stop(); return 0f; } return sqrt(x); }
fn ln(x: f32) -> f32 { if (ok(x) <= 0f) { compute_stop(); return 0f; } return log(x); }
// Sine of x degrees and some quarter turns, exact at every quarter.
fn wave(x: f32, quarters: f32) -> f32 {
  let q = round(ok(x) / 90f);
  let rest = (x - q * 90f) * 0.017453292f;
  let turn = q + quarters - 4f * floor((q + quarters) * 0.25f);
  let size = select(sin(rest), cos(rest), turn == 1f || turn == 3f);
  return select(size, -size, turn >= 2f);
}
fn unit(x: f32) -> f32 { if (abs(ok(x)) > 1f) { compute_stop(); return 0f; } return x; }
`;

/** What follows the arguments and the variables in their buffer, for each array. `start` counts words of 32 bits. */
const ARRAY_WORDS = ['start', 'length', 'rows', 'columns'] as const;
/** One number out of its word. Short ones are packed, so that a picture takes no more room than it does outside. */
const UNPACK: Readonly<Record<ArrayKind, (word: (shift: number) => string) => string>> = {
  f64: (word) => `bitcast<f32>(${word(0)})`, f32: (word) => `bitcast<f32>(${word(0)})`,
  i32: (word) => `f32(bitcast<i32>(${word(0)}))`, u32: (word) => `f32(${word(0)})`,
  i16: (word) => `f32(extractBits(bitcast<i32>(${word(1)}), (at & 1u) * 16u, 16u))`, u16: (word) => `f32(extractBits(${word(1)}, (at & 1u) * 16u, 16u))`,
  i8: (word) => `f32(extractBits(bitcast<i32>(${word(2)}), (at & 3u) * 8u, 8u))`, u8: (word) => `f32(extractBits(${word(2)}, (at & 3u) * 8u, 8u))`
};
function arrayHelpers(arrays: readonly ArrayKind[], firstWord: number): string {
  if (!arrays.length) return '';
  return `
fn place(x: f32, size: u32) -> u32 {
  if ((bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u || x < 0f || x >= f32(size) || floor(x) != x) {
    if (!compute_failed) { compute_outside = true; }
    compute_stop();
    return 0u;
  }
  return u32(x);
}
${arrays.map((kind, array) => `${ARRAY_WORDS.map((name, index) => `fn ${name}${array}() -> u32 { return compute_args[${firstWord + array * ARRAY_WORDS.length + index}]; }`).join('\n')}
fn read${array}(at: u32) -> f32 { return ${UNPACK[kind]((shift) => `compute_data[start${array}() + (at >> ${shift}u)]`)}; }`).join('\n')}`;
}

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

/** The task has failed already, and with a number that cannot be used the loop might never end. */
const GIVE_UP = 'if (compute_failed) { break; }';

const wgslType = (type: ValueType) => WGSL_TYPES[type];
const zero = (type: ValueType) => `${wgslType(type)}()`;

/** Turns a program into a compute shader that works out one item in each invocation. */
export function compileWgsl({program, bindings, arrays = []}: AnyKernel): string {
  const passed = bindings.map((binding, index) => {
    const type = program.params[index]!.type;
    if (binding === 'index') return `${wgslType(type)}(compute_span.start + id.x)`;
    const bits = binding === 'item' ? 'compute_items[id.x]' : `compute_args[${binding.arg}]`;
    return type === 'bool' ? `(${bits} != 0u)` : `bitcast<${wgslType(type)}>(${bits})`;
  });
  const argCount = bindings.filter((binding) => typeof binding === 'object').length;
  // A handwritten source comes first, so that its lines keep their numbers.
  return `${isHandwritten(program) ? writtenText(program) : `${HELPERS}${arrayHelpers(arrays, argCount + program.outer)}
${program.functions.map((body, index) => functionText(`f${index}`, body, argCount)).join('\n')}
${functionText('kernel', program, argCount)}`}
${FRAME}
@compute @workgroup_size(${WORKGROUP_SIZE})
fn compute_main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= compute_span.count) { return; }
  let result = kernel(${passed.join(', ')});
  let bits = ${program.result === 'bool' ? 'u32(result)' : 'bitcast<u32>(result)'};
  compute_results[id.x] = bits;${wgslType(program.result) === 'f32' ? '\n  if ((bits & 0x7f800000u) == 0x7f800000u) { compute_stop(); }' : ''}
  if (compute_failed) { atomicMin(&compute_fault, id.x * 2u + select(1u, 0u, compute_outside)); }
}
`;
}

/**
 * One step of a grid. Reading the cells around each one from the buffer would take (2r+1)² loads for it. Instead a group
 * keeps the 2r+1 rows it needs in a ring buffer in its own, faster memory: going down by one row, it loads only the
 * next one, over the row that no cell needs any more.
 */
export function compileGridWgsl({program, bindings, arrays = [], grid}: Kernel): string {
  const {around, edge, back} = grid as GridRule;
  const width = WORKGROUP_SIZE;
  // A power of 2, so that the place of a row is found with a mask, also for rows above the table.
  const ring = 2 ** Math.ceil(Math.log2(2 * around + 1));
  const cellType = program.params[bindings.indexOf('item')]!.type;
  const typedBits = (bits: string, type: ValueType) => (type === 'bool' ? `(${bits} != 0u)` : `bitcast<${wgslType(type)}>(${bits})`);
  const passed = bindings.map((binding, index) => {
    const {type} = program.params[index]!;
    if (binding === 'index') return `${wgslType(type)}(cell)`;
    return typedBits(binding === 'item' ? `compute_ring[y & ${ring - 1}][l + ${around}]` : `compute_args[${binding.arg}]`, type);
  });
  const argCount = bindings.filter((binding) => typeof binding === 'object').length;
  // A whole number that 32 bits of a fraction do not hold would silently become another one.
  const asNumber = isInteger(cellType) ? `let value = ${typedBits('bits', cellType)};
  if (value > ${cellType === 'i32' ? '16777216 || value < -16777216' : '16777216u'}) { compute_stop(); }
  return f32(value);` : cellType === 'bool' ? 'return f32(bits);' : 'return bitcast<f32>(bits);';
  const before = back === 1 ? `compute_ring[y & ${ring - 1}][l + ${around}]` : 'compute_results[cell]';
  const isFraction = wgslType(program.result) === 'f32';
  const apart = (now: string, then: string) => (isFraction ? `abs(${now} - ${then}) > bitcast<f32>(compute_step.within)`
    // Whole numbers keep all of their bits: the smaller one taken from the larger one fits, whatever their signs.
    : `bitcast<u32>(max(${now}, ${then})) - bitcast<u32>(min(${now}, ${then})) > compute_step.within`);
  const asCell = (bits: string) => (program.result === 'bool' ? bits : `bitcast<${wgslType(program.result)}>(${bits})`);
  return `${HELPERS}${arrayHelpers(arrays, argCount + program.outer)}
struct compute_Step { first: u32, slot: u32, rows: i32, columns: i32${back ? ', number: u32, within: u32' : ''} }
@group(0) @binding(0) var<uniform> compute_step: compute_Step;
@group(0) @binding(1) var<storage, read> compute_args: array<u32>;
@group(0) @binding(2) var<storage, read> compute_cells: array<u32>;
@group(0) @binding(3) var<storage, read_write> compute_results: array<u32>;
@group(0) @binding(4) var<storage, read_write> compute_fault: array<atomic<u32>, ${FAULT_SLOTS + (back ? 1 : 0)}>;
@group(0) @binding(5) var<storage, read> compute_data: array<u32>;
var<private> compute_failed: bool;
var<private> compute_outside: bool;
var<private> compute_y: i32;
var<private> compute_l: i32;
var<workgroup> compute_ring: array<array<u32, ${width + 2 * around}>, ${ring}>;${back ? '\nvar<workgroup> compute_settled: u32;' : ''}
fn compute_stop() { compute_failed = true; }
fn compute_far(x: f32) -> bool { return (bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u || abs(x) > ${around}f || floor(x) != x; }
fn neighbor(right: f32, down: f32) -> f32 {
  if (compute_far(right) || compute_far(down)) {
    if (!compute_failed) { compute_outside = true; }
    compute_stop();
    return 0f;
  }
  let bits = compute_ring[(compute_y + i32(down)) & ${ring - 1}][compute_l + ${around} + i32(right)];
  ${asNumber}
}
fn compute_load(y: i32, x: i32) -> u32 {
  let rows = compute_step.rows;
  let columns = compute_step.columns;
  ${edge === 'wrap' ? 'return compute_cells[((y % rows + rows) % rows) * columns + (x % columns + columns) % columns];'
    : 'if (y < 0 || y >= rows || x < 0 || x >= columns) { return 0u; }\n  return compute_cells[y * columns + x];'}
}
fn compute_fill(y: i32, left: i32, l: i32) {
  compute_ring[y & ${ring - 1}][l] = compute_load(y, left + l);
  if (l < ${2 * around}) { compute_ring[y & ${ring - 1}][l + ${width}] = compute_load(y, left + l + ${width}); }
}
${program.functions.map((body, index) => functionText(`f${index}`, body, argCount)).join('\n')}
${functionText('kernel', program, argCount)}
@compute @workgroup_size(${width})
fn compute_main(@builtin(workgroup_id) group: vec3<u32>, @builtin(local_invocation_index) local: u32) {
  let l = i32(local);${back ? `
  // Without a change in the step before, this one and all later ones leave the cells alone.
  if (local == 0u) { compute_settled = select(0u, 1u, atomicLoad(&compute_fault[${FAULT_SLOTS}]) + 1u < compute_step.number); }
  if (workgroupUniformLoad(&compute_settled) == 1u) { return; }
  var changed = false;` : ''}
  let rows = compute_step.rows;
  let columns = compute_step.columns;
  let across = (columns + ${width - 1}) / ${width};
  let tile = i32(compute_step.first + group.x);
  let x = tile % across * ${width} + l;
  let left = tile % across * ${width} - ${around};
  let top = tile / across * ${TILE_ROWS};
  for (var y = top - ${around}; y < top + ${around}; y++) { compute_fill(y, left, l); }
  for (var y = top; y < min(top + ${TILE_ROWS}, rows); y++) {
    compute_fill(y + ${around}, left, l);
    workgroupBarrier();
    if (x < columns) {
      let cell = y * columns + x;
      compute_y = y;
      compute_l = l;
      let result = kernel(${passed.join(', ')});
      let bits = ${program.result === 'bool' ? 'u32(result)' : 'bitcast<u32>(result)'};
      ${back ? `if (${apart(asCell('bits'), asCell(before))}) { changed = true; }
      ` : ''}compute_results[cell] = bits;${wgslType(program.result) === 'f32' ? '\n      if ((bits & 0x7f800000u) == 0x7f800000u) { compute_stop(); }' : ''}
      // Later cells of this invocation have larger numbers, so the first one that failed is kept.
      if (compute_failed) { atomicMin(&compute_fault[compute_step.slot], u32(cell) * 2u + select(1u, 0u, compute_outside)); }
    }
    workgroupBarrier();
  }${back ? `
  if (changed) { atomicMax(&compute_fault[${FAULT_SLOTS}], compute_step.number); }` : ''}
}
`;
}

function writtenText({source, params, result}: Handwritten): string {
  const written = readWgsl(source);
  const found = signatureText(written.params, written.result);
  const expected = signatureText(params.map(({type}) => wgslType(type)), wgslType(result));
  if (found !== expected) throw compileError(`kernel is ${found}, but the definition of the function needs ${expected}.`);
  return source;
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
      case 'size': return `f32(${node.what}${node.array}())`;
      case 'read': {
        const {array, at: [first, second], channel} = node;
        if (node.type) return `bitcast<${node.type}>(compute_data[start${array}() + place(${expression(first)}, length${array}())])`;
        if (!second) return `read${array}(place(${expression(first)}, length${array}()))`;
        const at = `place(${expression(first)}, rows${array}()) * columns${array}() + place(${expression(second)}, columns${array}())`;
        return `read${array}(${channel === undefined ? at : `(${at}) * 4u + ${channel}u`})`;
      }
      case 'neighbor': return `neighbor(${expression(node.right)}, ${expression(node.down)})`;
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
      case 'until': return `loop {\nif (${expression(node.condition)}) { break; }\n${GIVE_UP}\n${stack(node.body)}\n}`;
      case 'repeat': {
        const left = `r${counters++}`;
        // Counted as an integer, as 1 less than a large number of 32 bits can be the same number.
        return `var ${left} = u32(max(0f, halves(${expression(node.times)})));
loop {\nif (${left} == 0u) { break; }\n${GIVE_UP}\n${left} -= 1u;\n${stack(node.body)}\n}`;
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
