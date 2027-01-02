import {describe, expect, it} from 'vitest';
import {fromFlags, join} from '../src/collect.js';

describe('the numbers of items that were found', () => {
  it('count from the start of the range, in rising order', () => {
    expect(fromFlags(Float64Array.of(1, 0, 0, 1, 1), 1000)).toEqual(Uint32Array.of(1000, 1003, 1004));
    expect([fromFlags([0, 0], 5), fromFlags([], 5)]).toEqual([new Uint32Array(0), new Uint32Array(0)]);
  });

  it('are joined by their ranges and not by when those were done', () => {
    expect(join(new Map([[8, Uint32Array.of(9)], [0, Uint32Array.of(1, 3)], [4, new Uint32Array(0)]]))).toEqual(Uint32Array.of(1, 3, 9));
  });
});
