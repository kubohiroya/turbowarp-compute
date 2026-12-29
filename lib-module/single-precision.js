import { ComputeError } from './errors.js';
/** Up to here a 32-bit number holds every whole number. */
const LARGEST_WHOLE = 2 ** 24;
const fits = (value) => Number.isInteger(value) ? Math.abs(value) <= LARGEST_WHOLE : Number.isFinite(Math.fround(value));
/** Refuses, before a task starts, numbers that would become others on a GPU. */
export function checkSinglePrecision(program, input, passed) {
    const check = (value, what, item) => {
        if (fits(value))
            return;
        throw new ComputeError('INVALID_INPUT', `${what} is ${value}. WebGPU works with 32-bit numbers, which hold whole numbers only up to ${LARGEST_WHOLE}.`, item === undefined ? {} : { item });
    };
    for (const value of passed)
        check(value, 'An argument or variable');
    if ('items' in input)
        input.items.forEach((value, index) => check(value, `Item ${index} (from 0)`, index));
    for (const { body } of [...program.functions, program]) {
        // Constants are the only nodes with a number under `value`.
        JSON.stringify(body, (key, value) => {
            if (key === 'value' && typeof value === 'number')
                check(value, 'A number in the function');
            return value;
        });
    }
}
