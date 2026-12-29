import {describe, expect, it} from 'vitest';
import {createJsEngine} from '../src/engine-js.js';
import {arg, call, change, get, give, lower as convert, mandelbrot, mandelbrotSource, op, repeat, save, set, source, until, variable, when, type Node} from './helpers.js';

const a = source({a: 'number', on: 'boolean'});
const lower = (...script: Node[]) => convert([a, save(script)]);
const why = (...script: Node[]) => {
  try {
    lower(...script);
    return 'converted';
  } catch (error) {
    return (error as Error).message;
  }
};

describe('converting a function', () => {
  it('converts a loop with thread variables', () => {
    const program = convert([mandelbrotSource, save(mandelbrot)]).program;
    expect(program.locals).toHaveLength(6);
    const run = createJsEngine({program, bindings: ['item', {arg: 0}, {arg: 1}, {arg: 2}]});
    const result = run({start: 0, count: 240 * 180, args: [240, 180, 128], outer: []});
    const expected = Float64Array.from({length: 240 * 180}, (_, i) => {
      const cx = -2 + (3 * (i % 240)) / 240, cy = -1.2 + (2.4 * Math.floor(i / 240)) / 180;
      let x = 0, y = 0, n = 0;
      while (n !== 128 && !(x * x + y * y > 4)) [x, y, n] = [x * x - y * y + cx, 2 * (x * y) + cy, n + 1];
      return n;
    });
    expect(result).toEqual({values: expected});
  });

  it('names the block that is in the way', () => {
    const blocks = save([{opcode: 'motion_movesteps'}, give(1)]);
    expect(() => convert([a, blocks])).toThrow('This block cannot be converted (block b1, motion_movesteps).');
    for (const opcode of ['operator_random', 'operator_join', 'data_itemoflist', 'sensing_timer']) {
      expect(why(give({opcode}))).toContain(opcode);
    }
    expect(why({opcode: 'data_setvariableto'}, give(1))).toContain('data_setvariableto');
  });

  it('needs a return on every way through', () => {
    expect(why()).toContain('Not every way');
    expect(why(when(arg('on'), [give(1)]))).toContain('Not every way');
    expect(why(repeat(1, give(1)))).toContain('Not every way');
    expect(why(when(arg('on'), [give(1)], [give(2)]))).toBe('converted');
    expect(why(when(arg('on'), [give(1)]), give(2))).toBe('converted');
    expect(why(when(arg('on'), [give(1)], [give(op('gt', 1, 2))]))).toContain('a number in one place and a boolean in another');
  });

  it('does not read a variable that may not be set', () => {
    const read = give(get('v'));
    expect(why(read)).toContain('may be read before it is set');
    expect(why(when(arg('on'), [set('v', 1)]), read)).toContain('may be read');
    expect(why(repeat(3, set('v', 1)), read)).toContain('may be read');
    expect(why(when(arg('on'), [set('v', 1)], [set('v', 2)]), read)).toBe('converted');
    expect(why(when(arg('on'), [set('v', 1)], [give(0)]), read)).toBe('converted');
    expect(why(change('v', 1), read)).toBe('converted');
    expect(why(until(op('gt', get('v'), 1), set('v', 2)), read)).toContain('may be read');
  });

  it('keeps numbers and booleans apart', () => {
    expect(why(set('v', 1), set('v', arg('on')), give(1))).toContain('both numbers and booleans');
    expect(why(set('v', arg('on')), change('v', 1), give(1))).toContain('both numbers and booleans');
    expect(why(when(arg('a'), []), give(1))).toContain('must be a boolean');
    expect(why(give(op('add', arg('on'), 1)))).toBe('converted');
    expect(why(give(op('gt', arg('a'), 'pear')))).toContain('"pear" is not a number');
    expect(why(give(op('gt', arg('a'), '')))).toContain('"" is not a number');
    expect(why(give(op('gt', arg('a'), ' 5 ')))).toBe('converted');
    expect(() => convert([source({t: 'string'}), save([give(1)])])).toThrow('must be a number or a boolean');
    expect(why(give(arg('gone')))).toContain('no argument gone');
  });

  it('reads each variable once, as a value from outside', () => {
    const {program, outer} = convert([a, save([give(op('add', op('multiply', variable('v'), variable('w')), variable('v')))])]);
    expect(outer).toEqual([{targetId: 'sprite0', id: 'v-id', name: 'v'}, {targetId: 'sprite0', id: 'w-id', name: 'w'}]);
    expect(program.outer).toBe(2);
    expect(createJsEngine({program, bindings: ['item', 'item']})({start: 1, count: 1, args: [], outer: [3, 5]})).toEqual({values: Float64Array.of(18)});
  });

  it('converts functions that call others, each of them once', () => {
    const twice = source({n: 'number'}, 'twice'), four = source({n: 'number'}, 'four');
    const {program, outer} = convert(
      [a, save([give(op('add', call('four', {n: arg('a')}), call('twice', {n: call('twice', {n: 1})})))])],
      [four, save([give(call('twice', {n: call('twice', {n: arg('n')})}))])],
      [twice, save([give(op('add', op('multiply', 2, arg('n')), variable('v')))])]
    );
    expect(program.functions).toHaveLength(2);
    expect(outer).toEqual([{targetId: 'sprite2', id: 'v-id', name: 'v'}]);
    // four(5) = 2(2 * 5 + 1) + 1 and twice(twice(1)) = 2(2 * 1 + 1) + 1
    expect(createJsEngine({program, bindings: ['item', 'item']})({start: 5, count: 1, args: [], outer: [1]})).toEqual({values: Float64Array.of(23 + 7)});
  });

  it('refuses calls it cannot follow', () => {
    const other = (script: Node[], made = source({n: 'number'}, 'other')) => (...caller: Node[]) => {
      try { convert([a, save(caller)], [made, save(script)]); return 'converted'; } catch (error) { return (error as Error).message; }
    };
    const one = other([give(1)]);
    expect(one(give(call('other', {n: 1})))).toBe('converted');
    expect(one(give(call('gone', {n: 1})))).toContain('There is no function gone here');
    expect(one(give(call('other', {m: 1})))).toContain('The arguments of other have changed');
    expect(one(give(call('other', {n: arg('on')})))).toContain('Argument n of other must be a number');
    expect(one(give(call('f', {a: 1, on: arg('on')})))).toContain('f calls itself');
    expect(other([give(call('f', {a: 1, on: arg('on')}))])(give(call('other', {n: 1})))).toContain('f calls itself');
    expect(other([give({opcode: 'operator_random'})])(give(call('other', {n: 1})))).toContain('operator_random');
    expect(other([give(1)], {...source({n: 'number'}, 'other'), returns: {type: 'boolean'}})(give(call('other', {n: 1}))))
      .toContain('its blocks return a number');
  });

  it('does not follow a stack or an expression without end', () => {
    const blocks = save([set('v', 1), give(1)]);
    blocks.b1!.next = 'b1';
    expect(() => convert([a, blocks])).toThrow('too large');
    const nested = save([give(op('add', 1, 1))]);
    nested.b2!.inputs!.NUM1!.block = 'b2';
    expect(() => convert([a, nested])).toThrow('too large');
  });
});
