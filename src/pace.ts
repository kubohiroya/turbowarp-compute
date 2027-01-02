/** Work that a GPU has begun cannot be stopped. So a task begins with few items, and takes more while they are quick. */
export const GPU_RANGE = 16_384;
/** How long one submission should take, and how much larger the next one may be: later items can cost more. */
const GPU_TARGET_MS = 50;
const GPU_GROWTH = 4;

/** From what the last submission took. */
export const paced = (count: number, ms: number): number => Math.floor(count * Math.min(GPU_GROWTH, GPU_TARGET_MS / Math.max(ms, 0.1)));
