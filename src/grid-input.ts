import type {Shape} from '@kubohiroya/turbowarp-arrays/port';
import {ComputeError} from './errors.js';
import type {FunctionSource} from './function-port.js';
import {MAX_AROUND, type GridRule, type GridSize} from './grid.js';
import type {ItemRule} from './input.js';
import {isInteger, type Expression, type Handwritten, type Program} from './ir.js';
import type {Lowered} from './lower.js';

/** What a block says about the steps, as numbers and text. */
export interface GridChoice {
  times: number;
  around: number;
  edge: string;
  /** Without it, all steps are done. */
  settle?: {back: string; within: number};
}

const BACK = {previous: 1, 'two ago': 2} as const;
const invalid = (message: string) => new ComputeError('INVALID_INPUT', message);

export function readGrid({times, around, edge, settle}: GridChoice, shape: Shape | undefined): {rule: GridRule; size: GridSize} {
  if (!Number.isInteger(times) || times < 0) throw invalid('The number of steps must be a whole number, 0 or more.');
  if (!Number.isInteger(around) || around < 0 || around > MAX_AROUND) throw invalid(`The cells around must reach 0 to ${MAX_AROUND} cells far.`);
  if (edge !== 'wrap' && edge !== 'zero') throw invalid(`There is no edge ${edge}.`);
  const back = settle && BACK[settle.back as keyof typeof BACK];
  if (settle && !back) throw invalid(`Cells cannot be compared with ${settle.back}.`);
  if (settle && !(Number.isFinite(settle.within) && settle.within >= 0)) throw invalid('The difference must be a number, 0 or more.');
  if (shape?.length !== 2) throw invalid('The cells must be a table: an array with rows and columns, or a buffer made from one.');
  return {rule: {around, edge, ...(back ? {back} : {})}, size: {rows: shape[0]!, columns: shape[1]!, times, ...(settle ? {within: settle.within} : {})}};
}

/** The block works in a grid only, where there are cells around the own one. */
export function checkNoNeighbor({name}: FunctionSource, {neighbor}: {neighbor?: Lowered['neighbor'] | undefined}): void {
  if (!neighbor) return;
  throw new ComputeError('NOT_CONVERTIBLE', `${name} reads the cells around its own, which only a function that steps through a table can do.`, {
    ...neighbor, reason: 'The cells around are known only to a function that steps through a table',
    japanese: '「まわりのマス」を読めるのは、表のマスを進める関数だけです'
  });
}

/** Steps need results that can be the items of the next step. */
export function checkStep({name}: FunctionSource, program: Program | Handwritten, item: ItemRule): asserts program is Program {
  if ('language' in program) {
    throw new ComputeError('NOT_CONVERTIBLE', `${name} is written by hand for this engine, but stepping through a table works only with blocks.`, {
      japanese: `${name} はこの実行先向けに手で書かれていますが、表のマスを進めるにはブロックの関数が必要です`
    });
  }
  if (program.result === item.type) return;
  const named = (type: string) => (type === 'bool' ? 'a boolean' : type === 'num' ? 'a number without a type' : type);
  const japanese = (type: string) => (type === 'bool' ? '真偽値' : type === 'num' ? '型を指定しない数' : ` ${type} `);
  throw new ComputeError('NOT_CONVERTIBLE', `${name} takes a cell that is ${named(item.type)} but returns ${named(program.result)}, which cannot be the cell of the next step.`, {
    japanese: `${name} が受け取るマスは${japanese(item.type)}、返すのは${japanese(program.result)}です。次の回のマスになるように、型をそろえてください`
  });
}

/** An argument that is a whole number has to get one in every step, not only in the first. */
export function wholeSteps(program: Program, {rule, type}: ItemRule): Program {
  if (rule !== 'integer' || isInteger(type)) return program;
  const {params, locals, body, result} = program;
  const args = params.map((param, index): Expression => ({op: 'param', index, type: param.type}));
  return {
    ...program, functions: [...program.functions, {params, locals, body, result}], locals: [],
    body: [{op: 'return', value: {op: 'checked', whole: true, value: {op: 'call', index: program.functions.length, type: result, args}}}]
  };
}
