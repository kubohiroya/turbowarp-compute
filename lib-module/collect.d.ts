/** The numbers of the items with a 1, counted from `start`. */
export declare function fromFlags(flags: ArrayLike<number>, start: number): Uint32Array<ArrayBuffer>;
/** Puts the findings of ranges together, which are done in any order. */
export declare function join(parts: ReadonlyMap<number, Uint32Array<ArrayBuffer>>): Uint32Array<ArrayBuffer>;
