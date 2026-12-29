import {describe, expect, it} from 'vitest';
import {checkWat, createWasmEngine} from '../src/engine-wasm.js';
import {checkWgsl, compileWgsl} from '../src/engine-wgsl.js';
import type {Handwritten, ValueType} from '../src/ir.js';
import {assembleWat} from '../src/wat.js';

const made = (language: 'wat' | 'wgsl', source: string, types: ValueType[], result: ValueType = 'num'): Handwritten =>
  ({language, source, result, params: types.map((type, index) => ({name: `p${index}`, type}))});
const run = (source: string, items: number[], types: ValueType[] = ['num'], result: ValueType = 'num', args: number[] = []) => {
  const program = made('wat', source, types, result);
  checkWat(program);
  const found = createWasmEngine({program, bindings: types.map((_, index) => (index ? {arg: index - 1} : 'item'))})({
    start: 0, count: items.length, items: Float64Array.from(items), args, outer: []
  });
  return 'values' in found ? [...found.values] : found;
};
const watError = (source: string, types: ValueType[] = ['num'], result: ValueType = 'num') => {
  try { checkWat(made('wat', source, types, result)); return ''; } catch (error) { return (error as Error).message; }
};

type Value = number | bigint;
const u = (value: Value): Value => (typeof value === 'bigint' ? BigInt.asUintN(64, value) : value >>> 0);
const bits = (value: Value): string => { const wide = typeof value === 'bigint'; return (BigInt.asUintN(wide ? 64 : 32, BigInt(value))).toString(2).padStart(wide ? 64 : 32, '0'); };
const like = (value: Value, given: string | number): Value => (typeof value === 'bigint' ? BigInt.asIntN(64, BigInt(typeof given === 'string' ? `0b${given}` : given)) : typeof given === 'string' ? parseInt(given, 2) | 0 : given | 0);
const turn = (a: Value, by: number): Value => { const all = bits(a), n = ((by % all.length) + all.length) % all.length; return like(a, all.slice(n) + all.slice(0, n)); };
const places = (a: Value, b: Value): number => Number(u(b)) % bits(a).length || (Number(BigInt.asUintN(6, BigInt(b))) % bits(a).length);
const whole = (a: Value, b: Value, work: (a: bigint, b: bigint) => bigint): Value => {
  const value = work(BigInt(a), BigInt(b));
  return typeof a === 'bigint' ? BigInt.asIntN(64, value) : Number(BigInt.asIntN(32, value));
};
const wholeOf: Record<string, (a: Value, b: Value) => Value | boolean> = {
  eq: (a, b) => a === b, ne: (a, b) => a !== b, lt_s: (a, b) => a < b, lt_u: (a, b) => u(a) < u(b), gt_s: (a, b) => a > b, gt_u: (a, b) => u(a) > u(b),
  le_s: (a, b) => a <= b, le_u: (a, b) => u(a) <= u(b), ge_s: (a, b) => a >= b, ge_u: (a, b) => u(a) >= u(b),
  add: (a, b) => whole(a, b, (x, y) => x + y), sub: (a, b) => whole(a, b, (x, y) => x - y), mul: (a, b) => whole(a, b, (x, y) => x * y),
  div_s: (a, b) => whole(a, b, (x, y) => x / y), div_u: (a, b) => whole(u(a), u(b), (x, y) => x / y),
  rem_s: (a, b) => whole(a, b, (x, y) => x % y), rem_u: (a, b) => whole(u(a), u(b), (x, y) => x % y),
  and: (a, b) => whole(a, b, (x, y) => x & y), or: (a, b) => whole(a, b, (x, y) => x | y), xor: (a, b) => whole(a, b, (x, y) => x ^ y),
  shl: (a, b) => whole(a, places(a, b), (x, y) => x << y), shr_s: (a, b) => whole(a, places(a, b), (x, y) => x >> y),
  shr_u: (a, b) => like(a, bits(a).slice(0, bits(a).length - places(a, b)) || '0'),
  rotl: (a, b) => turn(a, places(a, b)), rotr: (a, b) => turn(a, -places(a, b))
};
const wholeAlone: Record<string, (a: Value) => Value | boolean> = {
  eqz: (a) => !a, clz: (a) => like(a, (bits(a) + '1').indexOf('1')), ctz: (a) => like(a, ([...bits(a)].reverse().join('') + '1').indexOf('1')),
  popcnt: (a) => like(a, [...bits(a)].filter((bit) => bit === '1').length),
  extend8_s: (a) => (typeof a === 'bigint' ? BigInt.asIntN(8, a) : Number(BigInt.asIntN(8, BigInt(a)))),
  extend16_s: (a) => (typeof a === 'bigint' ? BigInt.asIntN(16, a) : Number(BigInt.asIntN(16, BigInt(a))))
};
const even = (x: number) => { const low = Math.floor(x), rest = x - low; return rest < 0.5 || (rest === 0.5 && low % 2 === 0) ? low : low + 1; };
const floatOf: Record<string, (a: number, b: number) => number | boolean> = {
  eq: (a, b) => a === b, ne: (a, b) => a !== b, lt: (a, b) => a < b, gt: (a, b) => a > b, le: (a, b) => a <= b, ge: (a, b) => a >= b,
  add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, div: (a, b) => a / b, min: Math.min, max: Math.max,
  copysign: (a, b) => (b < 0 || Object.is(b, -0) ? -Math.abs(a) : Math.abs(a))
};
const floatAlone: Record<string, (a: number) => number> = {
  abs: Math.abs, neg: (a) => -a, ceil: Math.ceil, floor: Math.floor, trunc: Math.trunc, nearest: even, sqrt: Math.sqrt
};

/** Runs an instruction by itself, in a module of its own, on values that JavaScript can pass in full. */
function instruction(name: string, from: string[], to: string): (...values: Value[]) => Value {
  const [{code}] = assembleWat(`(func (param ${from.join(' ')}) (result ${to}) (${name} ${from.map((_, index) => `(local.get ${index})`).join(' ')}))`) as unknown as [{code: number[]}];
  const codes: Record<string, number> = {i32: 0x7f, i64: 0x7e, f32: 0x7d, f64: 0x7c};
  const part = (id: number, ...content: number[]) => [id, content.length, ...content];
  const bytes = Uint8Array.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
    ...part(1, 1, 0x60, from.length, ...from.map((type) => codes[type]!), 1, codes[to]!), ...part(3, 1, 0), ...part(7, 1, 1, 0x66, 0, 0),
    ...part(10, 1, code.length + 2, 0, ...code, 0x0b)]);
  return (new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports as {f: (...values: Value[]) => Value}).f;
}

describe('WebAssembly text', () => {
  it('names every instruction right', () => {
    const check = (name: string, from: string[], to: string, values: Value[], expected: Value | boolean) =>
      expect(instruction(name, from, to)(...values), `${name} ${values.join(' ')}`).toEqual(typeof expected === 'boolean' ? Number(expected) : expected);
    const samples = {i32: [7, -7, 0x12345678, -2147483647, 35], i64: [7n, -7n, 0x123456789abcdef0n, -(2n ** 63n) + 1n, 67n]};
    for (const type of ['i32', 'i64'] as const) {
      for (const a of samples[type]) {
        for (const [name, work] of Object.entries(wholeAlone)) check(`${type}.${name}`, [type], name === 'eqz' ? 'i32' : type, [a], work(a));
        for (const b of samples[type]) {
          for (const [name, work] of Object.entries(wholeOf)) check(`${type}.${name}`, [type, type], /^(?:eq|ne|[lg][te])/u.test(name) ? 'i32' : type, [a, b], work(a, b));
        }
      }
    }
    for (const [type, round] of [['f32', Math.fround], ['f64', Number]] as const) {
      for (const a of [2.5, -1.75, 0.5, 9]) {
        for (const [name, work] of Object.entries(floatAlone)) check(`${type}.${name}`, [type], type, [a], round(work(a)));
        for (const b of [2.5, -3, 0.1].map(round)) {
          for (const [name, work] of Object.entries(floatOf)) {
            const compares = name.length === 2, value = work(a, b);
            check(`${type}.${name}`, [type, type], compares ? 'i32' : type, [a, b], typeof value === 'number' ? round(value) : value);
          }
        }
      }
    }
    const big = 3e9, wide = 2 ** 63 + 2 ** 40;
    for (const from of ['f32', 'f64']) {
      for (const sat of ['', '_sat']) {
        check(`i32.trunc${sat}_${from}_s`, [from], 'i32', [-3.5], -3); check(`i32.trunc${sat}_${from}_u`, [from], 'i32', [big], big | 0);
        check(`i64.trunc${sat}_${from}_s`, [from], 'i64', [-3.5], -3n); check(`i64.trunc${sat}_${from}_u`, [from], 'i64', [wide], BigInt.asIntN(64, BigInt(from === 'f32' ? Math.fround(wide) : wide)));
      }
      const round = from === 'f32' ? Math.fround : Number;
      check(`${from}.convert_i32_s`, ['i32'], from, [-5], -5); check(`${from}.convert_i32_u`, ['i32'], from, [-5], round(4294967291));
      check(`${from}.convert_i64_s`, ['i64'], from, [-5n], -5); check(`${from}.convert_i64_u`, ['i64'], from, [-5n], 2 ** 64);
    }
    check('i32.trunc_sat_f64_s', ['f64'], 'i32', [1e10], 2147483647); check('i64.trunc_sat_f64_u', ['f64'], 'i64', [-1], 0n);
    check('i32.wrap_i64', ['i64'], 'i32', [2n ** 32n + 5n], 5); check('i64.extend_i32_s', ['i32'], 'i64', [-1], -1n); check('i64.extend_i32_u', ['i32'], 'i64', [-1], 4294967295n);
    check('i64.extend32_s', ['i64'], 'i64', [2n ** 32n - 1n], -1n);
    check('f32.demote_f64', ['f64'], 'f32', [0.1], Math.fround(0.1)); check('f64.promote_f32', ['f32'], 'f64', [0.5], 0.5);
    check('i32.reinterpret_f32', ['f32'], 'i32', [1], 0x3f800000); check('f32.reinterpret_i32', ['i32'], 'f32', [0x3f800000], 1);
    check('i64.reinterpret_f64', ['f64'], 'i64', [1], 0x3ff0000000000000n); check('f64.reinterpret_i64', ['i64'], 'f64', [0x3ff0000000000000n], 1);
  });

  it('takes loops, calls, comments and both ways of writing', () => {
    const folded = `(module ;; counts (up) to n
      (func $twice (param $x f64) (result f64) (f64.mul (local.get $x) (f64.const 2)))
      (func $kernel (export "k") (param $n f64) (result f64) (local $sum f64) (local $i f64) (; one (; two ;) ;)
        (block $done (loop $again
          (br_if $done (f64.ge (local.get $i) (local.get $n)))
          (local.set $i (f64.add (local.get $i) (f64.const 1)))
          (local.set $sum (f64.add (local.get $sum) (call $twice (local.get $i))))
          (br $again)))
        (if (result f64) (f64.gt (local.get $sum) (f64.const 1_00)) (then (f64.const -0x10)) (else (local.get $sum)))))`;
    const flat = `(func (param f64) (result f64) (local $sum f64) (local $i f64)
      block $done loop $again
        local.get $i local.get 0 f64.ge br_if $done
        local.get $i f64.const 1 f64.add local.tee $i f64.const 2.0e0 f64.mul local.get $sum f64.add local.set $sum
        br 0
      end $again end
      local.get $sum f64.const 100 f64.gt if (result f64) f64.const -16 else local.get $sum end)`;
    for (const source of [folded, flat]) expect(run(source, [0, 1, 3, 9, 10])).toEqual([0, 2, 12, 90, -16]);
    const table = `(func (param $x i32) (result i32) (block $b (block $a (br_table $a $b 0 (local.get $x))) (return (i32.const 0xffffffff))) (i32.const -2147483648))`;
    expect(run(table, [0, 1, 2], ['i32'], 'i32')).toEqual([-1, -2147483648, -1]);
    expect(run(table, [0, 1], ['u32'], 'u32')).toEqual([4294967295, 2147483648]);
  });

  it('passes every type, and stops at a number that cannot be used', () => {
    expect(run('(func (param f32 i32) (result f32) (f32.add (local.get 0) (f32.convert_i32_u (local.get 1))))', [0.5], ['f32', 'bool'], 'f32', [1])).toEqual([1.5]);
    const inverse = '(func (param f64) (result f64) (f64.div (f64.const 1) (local.get 0)))';
    expect(run(inverse, [2, 4])).toEqual([0.5, 0.25]);
    expect(run(inverse, [2, 0, 0])).toEqual({fault: 1, why: 'number'});
    expect(run('(func (param f64) (result f64) (f64.const nan))', [2])).toEqual({fault: 0, why: 'number'});
    expect(run('(func (param i32) (result i32) (i32.div_s (i32.const 1) (local.get 0)))', [1, 0], ['i32'], 'i32')).toEqual({fault: 1, why: 'number'});
  });

  it('says in which line something is wrong', () => {
    const inside = (code: string) => watError(`(func (param $x f64) (result f64)\n  (local.get $x)\n  ${code})`);
    expect(inside('(f64.sqroot)')).toBe('Line 3: f64.sqroot cannot be used here.');
    expect(inside('(local.set $y)')).toBe('Line 3: There is no $y here.');
    expect(inside('(f64.const 1,5)')).toBe('Line 3: 1,5 is not a number of the type f64.');
    expect(inside('(f64.load (i32.const 0))')).toContain('Line 3: f64.load cannot be used here');
    expect(inside('drop i32.const 4294967296')).toContain('Line 3: 4294967296 is not a number of the type i32');
    expect(inside('(f32.neg)')).toMatch(/^Line 2: f32\.neg.* expected type f32/u);
    expect(watError('(func (param f64) (result f64)\n (local.get 0)')).toBe('Line 1: This ( has no ).');
    expect(watError('(module (memory 1))')).toBe('Line 1: Only (func …) can stand here, not memory.');
    expect(watError('(func (param f32) (result f64) (f64.const 1))')).toBe('Line 1: The function is (f32) -> f64, but its definition needs (f64) -> f64.');
    expect(watError('(func $a) (func $b)')).toContain('must have the name $kernel');
    expect(watError('')).toBe('There is no function.');
    expect(watError('(func (param f64) (result f64)\nblock\nlocal.get 0)')).toBe('Line 2: This block has no end.');
  });
});

describe('handwritten WGSL', () => {
  const error = (source: string, types: ValueType[] = ['num'], result: ValueType = 'num') => {
    try { checkWgsl(made('wgsl', source, types, result)); return ''; } catch (problem) { return (problem as Error).message; }
  };

  it('stays in its lines and gets a check in every loop', () => {
    const source = 'fn half(x: i32) { while x > 1 { } }\nfn kernel(a: f32,\n  b: u32,) -> f32 {\n  /* loop { */ // loop {\n  for (var i = 0u; i < b; i++) { loop { break; } }\n  return a;\n}';
    const code = compileWgsl({program: made('wgsl', source, ['num', 'u32']), bindings: ['item', {arg: 0}]});
    expect(code.split('\n').slice(0, 7)).toEqual([
      'fn half(x: i32) { while x > 1 { if (compute_tired()) { return; } } }', 'fn kernel(a: f32,', '  b: u32,) -> f32 {', '  /* loop { */ // loop {',
      '  for (var i = 0u; i < b; i++) { if (compute_tired()) { return f32(); } loop { if (compute_tired()) { return f32(); } break; } }', '  return a;', '}'
    ]);
  });

  it('refuses what reaches beyond the function', () => {
    const with_ = (text: string) => error(`${text}\nfn kernel(a: f32) -> f32 { return a; }`);
    expect(with_('const two = 2f; var<private> n: u32; struct S { a: f32 }')).toBe('');
    expect(with_('\n@group(1) @binding(0) var<storage> x: f32;')).toBe('Line 2: Attributes (@…) cannot be used here.');
    expect(with_('var<workgroup> x: u32;')).toBe('Line 1: Memory of the kind workgroup cannot be used here.');
    expect(with_('enable f16;')).toBe('Line 1: enable cannot be used here.');
    expect(with_('fn compute_stop() {}')).toBe('Line 1: Names cannot begin with compute_.');
    expect(with_('/* open')).toBe('Line 1: This comment has no end.');
    expect(error('fn other() {}')).toBe('There is no fn kernel.');
    expect(error('fn kernel(a: i32) -> f32 { return 1; }')).toBe('kernel is (i32) -> f32, but the definition of the function needs (f32) -> f32.');
    expect(error('fn kernel(a: u32) -> bool { return true; }', ['u32'], 'bool')).toBe('');
  });
});
