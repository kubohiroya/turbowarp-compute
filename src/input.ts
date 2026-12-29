import {ComputeError} from './errors.js';
import type {FunctionSource} from './function-port.js';
import type {Program} from './ir.js';
import type {Binding} from './kernel.js';

/** Arrays travel as JSON text on the main thread, which larger ones would hold up. */
export const MAX_ITEMS = 100_000;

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
  source: FunctionSource, params: Program['params'], text: unknown, counted: boolean
): {bindings: Binding[]; args: number[]; itemRule: string} {
  const values = parse(text, 'The arguments');
  if (typeof values !== 'object' || values === null || Array.isArray(values)) throw invalid('The arguments must be a JSON object.');
  const given = values as Record<string, unknown>;
  for (const name of Object.keys(given)) {
    if (!params.some((param) => param.name === name)) throw invalid(`${source.name} has no argument ${name}.`);
  }
  const args: number[] = [];
  const free = params.filter(({name}) => !Object.hasOwn(given, name));
  if (free.length < 1 || free.length > 2) {
    throw invalid(`Leave out one or two arguments of ${source.name} for the item and its number; ${free.length} are left out.`);
  }
  const numbered = counted ? free[0]! : free[1];
  if (numbered && numbered.type !== 'num') throw invalid(`Argument ${numbered.name} receives a number.`);
  const bindings = params.map((param): Binding => {
    if (param === free[0]) return 'item';
    if (param === free[1]) return 'index';
    return {arg: args.push(toNumber(given[param.name], ruleOf(source, param.name), `Argument ${param.name}`)) - 1};
  });
  return {bindings, args, itemRule: ruleOf(source, free[0]!.name)};
}

export function readItems(value: unknown, rule: string): TaskInput {
  const list = parse(value, 'The items');
  if (!Array.isArray(list)) throw invalid('The items must be a JSON array.');
  limit(list.length);
  return {items: Float64Array.from(list, (item, index) => toNumber(item, rule, `Item ${index} (from 0)`, index))};
}

export function readCount(value: number): TaskInput {
  if (!Number.isInteger(value) || value < 0) throw invalid('The count must be a whole number, 0 or more.');
  limit(value);
  return {count: value};
}

function limit(count: number): void {
  if (count > MAX_ITEMS) throw new ComputeError('LIMIT', `${count} items are more than the ${MAX_ITEMS} a task can take.`);
}

function ruleOf(source: FunctionSource, name: string): string {
  return String((source.parameters.properties as Record<string, {type?: unknown}>)[name]?.type);
}

function toNumber(value: unknown, rule: string, what: string, item?: number): number {
  if (rule === 'boolean') {
    if (typeof value !== 'boolean') throw invalid(`${what} must be true or false.`, item);
    return value ? 1 : 0;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) throw invalid(`${what} must be a number.`, item);
  if (rule === 'integer' && !Number.isInteger(value)) throw invalid(`${what} must be a whole number.`, item);
  return value;
}
