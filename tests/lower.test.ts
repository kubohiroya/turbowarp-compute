import {describe, expect, it} from 'vitest';
import {createJsEngine} from '../src/engine-js.js';
import {lowerFunction} from '../src/lower.js';
import {arg, change, get, give, mandelbrot, mandelbrotSource, op, port, repeat, save, set, source, until, when, type Node} from './helpers.js';

const a = source({a: 'number', on: 'boolean'});
const lower = (...script: Node[]) => lowerFunction(a, save(script), port);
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
    const program = lowerFunction(mandelbrotSource, save(mandelbrot), port);
    expect(program.locals).toHaveLength(6);
    const run = createJsEngine({program, bindings: ['item', {arg: 0}, {arg: 1}, {arg: 2}]});
    const result = run({start: 0, count: 240 * 180, args: [240, 180, 128]});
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
    expect(() => lowerFunction(a, blocks, port)).toThrow('This block cannot be converted (block b1, motion_movesteps).');
    for (const opcode of ['operator_random', 'operator_join', 'data_variable', 'sensing_timer']) {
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
    expect(() => lowerFunction(source({t: 'string'}), save([give(1)]), port)).toThrow('must be a number or a boolean');
    expect(why(give(arg('gone')))).toContain('no argument gone');
  });

  it('does not follow a stack or an expression without end', () => {
    const blocks = save([set('v', 1), give(1)]);
    blocks.b1!.next = 'b1';
    expect(() => lowerFunction(a, blocks, port)).toThrow('too large');
    const nested = save([give(op('add', 1, 1))]);
    nested.b2!.inputs!.NUM1!.block = 'b2';
    expect(() => lowerFunction(a, nested, port)).toThrow('too large');
  });
});
