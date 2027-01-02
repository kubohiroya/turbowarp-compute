/** Work that a GPU has begun cannot be stopped. So a task begins with few items, and takes more while they are quick. */
export declare const GPU_RANGE = 16384;
/** From what the last submission took. */
export declare const paced: (count: number, ms: number) => number;
