import {noBuffer, type Buffers, type NumberBuffer} from './buffers.js';
import {ComputeError} from './errors.js';
import type {FunctionSource} from './function-port.js';
import {isInteger, type Signature, type ValueType} from './ir.js';
import type {Binding} from './kernel.js';
import {ruleOf} from './lower.js';
import {fit} from './scratch-math.js';

/** Arrays travel as JSON text on the main thread, which larger ones would hold up. */
export const MAX_ITEMS = 100_000;

/** What a value has to be: the type of the JSON Schema, and the one it is computed with. */
export interface ItemRule {
  rule: string;
  type: ValueType;
}

export type TaskInput = {items: Float64Array<ArrayBuffer>} | {count: number};

const invalid = (message: string, item?: number) =>
  new ComputeError('INVALID_INPUT', message, item === undefined ? {} : {item});

function parse(value: unknown, what: string): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    throw invalid(`${what} must be JSON.`);
  }
}

/**
 * Gives every parameter its source: a value of the arguments or, for those left out, the item and then its
 * number, in the order of the definition.
 */
export function bindArguments(
  source: FunctionSource, params: Signature['params'], text: unknown, counted: boolean
): {bindings: Binding[]; args: number[]; itemRule: ItemRule} {
  const values = parse(text, 'The arguments');
  if (typeof values !== 'object' || values === null || Array.isArray(values)) throw invalid('The arguments must be a JSON object.');
  const given = values as Record<string, unknown>;
  for (const name of Object.keys(given)) {
    if (!params.some((param) => param.name === name)) throw invalid(`${source.name} has no argument ${name}.`);
  }
  const ruled = ({name, type}: Signature['params'][number]): ItemRule => ({rule: ruleOf(source, name), type});
  const args: number[] = [];
  const free = params.filter(({name}) => !Object.hasOwn(given, name));
  if (free.length < 1 || free.length > 2) {
    throw invalid(`Leave out one or two arguments of ${source.name} for the item and its number; ${free.length} are left out.`);
  }
  const numbered = counted ? free[0]! : free[1];
  if (numbered && numbered.type === 'bool') throw invalid(`Argument ${numbered.name} receives a number.`);
  const bindings = params.map((param): Binding => {
    if (param === free[0]) return 'item';
    if (param === free[1]) return 'index';
    return {arg: args.push(toNumber(given[param.name], ruled(param), () => `Argument ${param.name}`)) - 1};
  });
  return {bindings, args, itemRule: ruled(free[0]!)};
}

/** What a block was given as its items: a list, a buffer or another array, or how many there are when an item is its own number. */
export type GivenItems = {list: unknown[]} | {buffer: NumberBuffer} | {count: number};

export function readGiven(value: unknown, buffers: Buffers): GivenItems {
  const given = parse(value, 'The items');
  if (Array.isArray(given)) {
    limit(given.length, MAX_ITEMS);
    return {list: given};
  }
  if (typeof given === 'number') return readCount(given);
  if (typeof (given as {$array?: unknown} | null)?.$array === 'string') return {buffer: buffers.given(given)};
  const name = (given as {$buffer?: unknown} | null)?.$buffer;
  if (typeof name !== 'string') throw invalid('The items must be a JSON array or a buffer.');
  const buffer = buffers.get(name);
  if (!buffer) throw noBuffer(name);
  return {buffer};
}

export function readCount(value: number): {count: number} {
  if (!Number.isInteger(value) || value < 0) throw invalid('The count must be a whole number, 0 or more.');
  return {count: value};
}

/** Checks the items and copies them, so that later changes do not reach the task. */
export function readItems(given: GivenItems, rule: ItemRule, max: number): TaskInput {
  if ('count' in given) {
    limit(given.count, max);
    return given;
  }
  const what = (index: number) => `Item ${index} (from 0)`;
  if ('list' in given) return {items: Float64Array.from(given.list, (item, index) => toNumber(item, rule, what, index))};
  const {type, numbers} = given.buffer;
  limit(numbers.length, max);
  if (type === rule.type && (rule.rule !== 'integer' || type !== 'num')) return {items: new Float64Array(numbers)};
  const items = new Float64Array(numbers.length);
  for (let index = 0; index < items.length; index++) {
    const item = numbers[index]!;
    items[index] = toNumber(type === 'bool' ? item === 1 : item, rule, what, index);
  }
  return {items};
}

function limit(count: number, max: number): void {
  if (count > max) throw new ComputeError('LIMIT', `${count} items are more than the ${max} a task ${max === MAX_ITEMS ? 'without a buffer ' : ''}can take.`);
}

/** One value that a block was given, as a number or as text. */
export function readValue(value: unknown, rule: ItemRule, what: string): number {
  return toNumber(typeof value === 'string' && value.trim() === '' ? value : parse(value, what), rule, () => what);
}

/** `what` is asked only for an error, as making a text for each of millions of items takes longer than the check. */
function toNumber(value: unknown, {rule, type}: ItemRule, what: (item: number) => string, item?: number): number {
  const name = () => what(item!);
  if (rule === 'boolean') {
    if (typeof value !== 'boolean') throw invalid(`${name()} must be true or false.`, item);
    return value ? 1 : 0;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) throw invalid(`${name()} must be a number.`, item);
  if (rule === 'integer' && !Number.isInteger(value)) throw invalid(`${name()} must be a whole number.`, item);
  if (type === 'bool') return value;
  const fitting = fit[type](value);
  // -0 is 0 as an integer.
  if (isInteger(type) ? fitting !== value : !Number.isFinite(fitting)) throw invalid(`${name()} is ${value}, which does not fit into ${type}.`, item);
  return fitting;
}
