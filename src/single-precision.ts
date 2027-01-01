import {ComputeError} from './errors.js';
import {isHandwritten, type Handwritten, type Program} from './ir.js';
import type {Binding} from './kernel.js';
import type {TaskInput} from './input.js';

/** Up to here a 32-bit number holds every whole number. */
const LARGEST_WHOLE = 2 ** 24;

const fits = (value: number): boolean =>
  Number.isInteger(value) ? Math.abs(value) <= LARGEST_WHOLE : Number.isFinite(Math.fround(value));

/** Refuses, before a task starts, numbers that would become others on a GPU. */
export function checkSinglePrecision(
  program: Program | Handwritten, input: TaskInput, args: readonly number[], outer: readonly number[], bindings: readonly Binding[]
): void {
  if (program.double) {
    throw new ComputeError('NOT_CONVERTIBLE', 'The function asks for numbers of 64 bits (f64 or the format double), which WebGPU does not have.');
  }
  // Numbers with a type are brought into it before, or were checked to fit.
  const plain = (binding: (given: Binding) => boolean) => program.params[bindings.findIndex(binding)]?.type === 'num';
  const check = (value: number, what: string | (() => string), item?: number) => {
    if (fits(value)) return;
    throw new ComputeError('INVALID_INPUT',
      `${typeof what === 'string' ? what : what()} is ${value}. WebGPU works with 32-bit numbers, which hold whole numbers only up to ${LARGEST_WHOLE}.`,
      item === undefined ? {} : {item});
  };
  args.forEach((value, at) => { if (plain((given) => typeof given === 'object' && given.arg === at)) check(value, 'An argument'); });
  for (const value of outer) check(value, 'A variable');
  if ('items' in input && plain((given) => given === 'item')) {
    const {items} = input;
    for (let index = 0; index < items.length; index++) if (!fits(items[index]!)) check(items[index]!, () => `Item ${index} (from 0)`, index);
  }
  if (isHandwritten(program)) return;
  for (const {body} of [...program.functions, program]) {
    JSON.stringify(body, (_, node: unknown) => {
      const {op, value, type} = (node ?? {}) as {op?: unknown; value?: unknown; type?: unknown};
      if (op === 'const' && type === undefined) check(value as number, 'A number in the function');
      return node;
    });
  }
}
