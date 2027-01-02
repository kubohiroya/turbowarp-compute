import {ComputeError} from './errors.js';
import {FOLD, foldKernel, type Part} from './fold.js';
import type {FunctionSource} from './function-port.js';
import type {TaskInput} from './input.js';
import type {Handwritten, Program, ValueType} from './ir.js';
import type {Binding} from './kernel.js';
import type {TaskCallbacks, TaskHandle, TaskManager, TaskRequest, TaskStats} from './manager.js';
import type {ReadArray} from './read-arrays.js';

interface Given extends Omit<Part, 'kinds'> {
  /** Values of the variables and the arrays that it reads. */
  outer: readonly number[];
  arrays: readonly ReadArray[];
}
export interface Reduction {
  make: Given & {bindings: readonly Binding[]; args: readonly number[]; itemType: ValueType};
  combine: Given;
  /** Combined once, with the value of all items. It is the result if there are none. */
  initial: number;
  input: TaskInput;
  engine: TaskRequest['engine'];
  timeoutMs: number;
}

/** As many items as the numbers of 32 bits can count. */
export const MAX_COUNT = 2 ** 32 - 1;

/**
 * Reduces items to one value, in rounds: each leaves one value of every `FOLD`. A round is a task of its own, but to the
 * outside they look like one.
 */
export function submitReduction(manager: TaskManager, {make, combine, initial, input, engine, timeoutMs}: Reduction, callbacks: TaskCallbacks): TaskHandle {
  const total = 'items' in input ? input.items.length : input.count;
  const stats: TaskStats = {totalMs: 0, workMs: 0, runMs: 0};
  let current: TaskHandle;
  /** `covers` is how many items stand behind each value that comes in. */
  const round = (values: TaskInput, covers: number): TaskHandle => {
    const first = covers === 1;
    const count = 'items' in values ? values.items.length : values.count;
    const parts = first ? [make, combine] : [combine];
    const arrays = parts.flatMap((part) => part.arrays);
    const withKinds = <P extends Given>(part: P) => ({...part, kinds: part.arrays.map(({kind}) => kind)});
    const kernel = foldKernel({
      ...(first ? {make: withKinds(make)} : {}), combine: withKinds(combine), last: count <= FOLD,
      items: !first ? combine.program.result : 'items' in values ? make.itemType : undefined
    });
    return manager.submit({
      kernel, input: values, args: [...(first ? make.args : []), initial, count], outer: parts.flatMap((part) => part.outer),
      ...(arrays.length ? {arrays} : {}), engine, timeoutMs, fold: {covers, total, ...(first ? {} : {spentMs: stats.runMs})}
    }, {
      ...(first ? {onStarted: () => callbacks.onStarted?.(), onProgress: (done: number, all: number) => callbacks.onProgress?.(done, all)} : {}),
      onSettled(outcome) {
        stats.totalMs += outcome.stats.totalMs;
        stats.workMs += outcome.stats.workMs;
        stats.runMs += outcome.stats.runMs;
        if (outcome.stats.engine) stats.engine = outcome.stats.engine;
        if (outcome.state !== 'done') callbacks.onSettled({...outcome, stats});
        else if (count <= FOLD) callbacks.onSettled({state: 'done', values: count ? outcome.values : Float64Array.of(initial), stats});
        else current = round({items: outcome.values as Float64Array<ArrayBuffer>}, covers * FOLD);
      }
    });
  };
  current = round(input, 1);
  return {id: current.id, cancel: (reason) => current.cancel(reason)};
}

const named = (type: string) => (type === 'bool' ? 'a boolean' : type === 'num' ? 'a number without a type' : type);
const japaneseName = (type: string) => (type === 'bool' ? '真偽値' : type === 'num' ? '型を指定しない数' : ` ${type} `);

/** What combines two values gets two and returns another one of the same type. */
export function checkCombine({name, targetId, blockId}: FunctionSource, {params, result}: Program | Handwritten): void {
  const refuse = (reason: string, japanese: string) => new ComputeError('NOT_CONVERTIBLE', `${reason}.`, {targetId, blockId, reason, japanese});
  if (params.length !== 2) {
    throw refuse(`To reduce values, ${name} has to take two arguments, the result so far and a value, not ${params.length}`,
      `1つにまとめるには、${name} の引数は「それまでの結果」と「項目」の2つでなければなりません（今は${params.length}つ）`);
  }
  const wrong = params.find(({type}) => type !== result);
  if (wrong) {
    throw refuse(`To reduce values, ${name} has to return what it takes, but ${wrong.name} is ${named(wrong.type)} and the result ${named(result)}`,
      `1つにまとめるには、${name} の引数と戻り値の型をそろえてください。引数 ${wrong.name} は${japaneseName(wrong.type)}、戻り値は${japaneseName(result)}です`);
  }
}

export function checkReduction(make: FunctionSource, made: Program, combine: FunctionSource, combined: Program): void {
  checkCombine(combine, combined);
  if (made.result === combined.result) return;
  throw new ComputeError('NOT_CONVERTIBLE', `${make.name} returns ${named(made.result)}, but ${combine.name} takes ${named(combined.result)}.`);
}

export function checkBlocks({name}: FunctionSource, program: Program | Handwritten): asserts program is Program {
  if ('language' in program) throw new ComputeError('NOT_CONVERTIBLE', `${name} is written by hand for this engine, but reducing works only with blocks.`);
}

/** Where an item is its own number, the function has to be able to tell all of them apart. */
export function checkCount(source: FunctionSource, {params}: Program, bindings: readonly Binding[], count: number, gpu: boolean): void {
  bindings.forEach((binding, index) => {
    const {name, type} = params[index]!;
    const most = typeof binding === 'object' ? Infinity : type === 'i32' ? 2 ** 31 : type === 'f32' || (type === 'num' && gpu) ? 2 ** 24 + 1 : Infinity;
    if (count > most) {
      throw new ComputeError('LIMIT', `Argument ${name} of ${source.name} cannot count to ${count} as ${named(type)}${type === 'num' ? ' on WebGPU' : ''}. Give it the type uint32.`);
    }
  });
}
