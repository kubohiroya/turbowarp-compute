import {installArrays, type ArraysPort} from '@kubohiroya/turbowarp-arrays/port';
import {expect, it} from 'vitest';
import {Buffers, MAX_BUFFER} from '../src/buffers.js';

function project() {
  const listeners = new Map<string, ((target?: {id: string}) => void)[]>();
  const arrays = installArrays({on: (event, listener) => listeners.set(event, [...listeners.get(event) ?? [], listener])}) as
    ArraysPort & {readonly count: number; readonly bytes: number};
  return {arrays, buffers: new Buffers(arrays), say: (event: string, target?: {id: string}) => listeners.get(event)!.forEach((listener) => listener(target))};
}

it('keeps buffers when the project stops, but not their copies', () => {
  const {arrays, buffers, say} = project();
  buffers.set('b', 'f32', [1, 2, 3, 4], [2, 2]);
  const copy = buffers.toArray('b', 'cat');
  expect(arrays.info(copy)).toMatchObject({type: 'f32', shape: [2, 2]});
  arrays.edit(copy).array[0] = 9;
  buffers.replace('b', 1, 7);
  expect([[...arrays.read(copy).array], buffers.item('b', 0), buffers.item('b', 1)]).toEqual([[9, 2, 3, 4], 1, 7]);
  say('PROJECT_STOP_ALL');
  expect([arrays.info(copy), buffers.length('b'), arrays.count]).toEqual([undefined, 4, 1]);
  const again = buffers.toArray('b', 'clone');
  say('targetWasRemoved', {id: 'clone'});
  expect([arrays.info(again), buffers.item('b', 1)]).toEqual([undefined, 7]);
});

it('frees the memory of what is replaced or deleted', () => {
  const {arrays, buffers} = project();
  for (let n = 1; n <= 3; n++) buffers.set('b', 'num', new Float64Array(n));
  buffers.set('flags', 'bool', [1, 0]);
  expect([arrays.count, arrays.bytes]).toEqual([2, 26]);
  expect(arrays.info(buffers.toArray('flags', ''))?.type).toBe('u8');
  buffers.clear();
  buffers.delete('b');
  expect([arrays.count, arrays.bytes, buffers.get('b')]).toEqual([1, 2, undefined]);
});

it('keeps the old numbers when there is no room for the new ones', () => {
  const {arrays, buffers} = project();
  buffers.set('b', 'num', [5]);
  arrays.adopt(new Uint8Array(256 * 2 ** 20 - 8));
  expect(() => buffers.set('b', 'num', [6, 7])).toThrow('All arrays together');
  expect(() => buffers.set('b', 'num', new Float64Array(MAX_BUFFER + 1))).toThrow('a buffer can take');
  expect([buffers.item('b', 0), buffers.length('b')]).toEqual([5, 1]);
  // The new ones take the place of the old ones, so both need not fit at once.
  buffers.set('b', 'num', [8]);
  expect(buffers.item('b', 0)).toBe(8);
});
