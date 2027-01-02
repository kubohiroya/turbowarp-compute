/** The numbers of the items with a 1, counted from `start`. */
export function fromFlags(flags: ArrayLike<number>, start: number): Uint32Array<ArrayBuffer> {
  const found = new Uint32Array(flags.length);
  let size = 0;
  for (let index = 0; index < flags.length; index++) if (flags[index]) found[size++] = start + index;
  return found.slice(0, size);
}

/** Puts the findings of ranges together, which are done in any order. */
export function join(parts: ReadonlyMap<number, Uint32Array<ArrayBuffer>>): Uint32Array<ArrayBuffer> {
  const joined = new Uint32Array([...parts.values()].reduce((sum, {length}) => sum + length, 0));
  let size = 0;
  for (const [, part] of [...parts].sort(([a], [b]) => a - b)) {
    joined.set(part, size);
    size += part.length;
  }
  return joined;
}
