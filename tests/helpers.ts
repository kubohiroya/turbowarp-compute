import type {FunctionCallsPort, FunctionSource, SavedBlock, SavedBlocks} from '../src/function-port.js';
import {lowerFunction, type Lowered, type Project} from '../src/lower.js';

const ID = 'kubohiroyanamedfunctions';
type Slot = string | number | boolean | Node;
export interface Node {opcode: string; inputs?: Record<string, Slot | Node[]>; fields?: Record<string, string>; mutation?: unknown}

/** Writes scripts down in short and saves them as the VM keeps them. */
export const op = (name: string, ...values: Slot[]): Node => {
  const inputs = ['add', 'subtract', 'multiply', 'divide', 'mod'].includes(name) ? ['NUM1', 'NUM2']
    : name === 'round' ? ['NUM'] : name === 'not' ? ['OPERAND'] : ['OPERAND1', 'OPERAND2'];
  return {opcode: `operator_${name}`, inputs: Object.fromEntries(values.map((value, index) => [inputs[index]!, value]))};
};
export const math = (name: string, value: Slot): Node => ({opcode: 'operator_mathop', inputs: {NUM: value}, fields: {OPERATOR: name}});
export const arg = (name: string): Node => ({opcode: `${ID}_functionArgument`, inputs: {PATH: name}});
export const get = (name: string): Node => ({opcode: 'lmsTempVars2_getThreadVariable', inputs: {VAR: name}});
export const set = (name: string, value: Slot): Node => ({opcode: 'lmsTempVars2_setThreadVariable', inputs: {VAR: name, STRING: value}});
export const change = (name: string, value: Slot): Node => ({opcode: 'lmsTempVars2_changeThreadVariable', inputs: {VAR: name, NUM: value}});
export const until = (condition: Slot, ...body: Node[]): Node => ({opcode: 'control_repeat_until', inputs: {CONDITION: condition, SUBSTACK: body}});
export const repeat = (times: Slot, ...body: Node[]): Node => ({opcode: 'control_repeat', inputs: {TIMES: times, SUBSTACK: body}});
export const when = (condition: Slot, then: Node[], otherwise?: Node[]): Node => ({
  opcode: otherwise ? 'control_if_else' : 'control_if',
  inputs: {CONDITION: condition, SUBSTACK: then, ...(otherwise ? {SUBSTACK2: otherwise} : {})}
});
export const give = (value: Slot): Node => ({opcode: `${ID}_returnValue`, inputs: {VALUE: value}});

export function save(script: Node[]): SavedBlocks {
  const blocks: SavedBlocks = {};
  let count = 0;
  const add = (node: Node): string => {
    const id = `b${++count}`;
    const block: SavedBlock = {id, opcode: node.opcode, next: null, inputs: {}, fields: {}};
    if (node.mutation) block.mutation = node.mutation;
    blocks[id] = block;
    for (const [name, value] of Object.entries(node.fields ?? {})) block.fields![name] = {value, ...(name === 'VARIABLE' ? {id: `${value}-id`} : {})};
    for (const [name, value] of Object.entries(node.inputs ?? {})) {
      if (Array.isArray(value)) {
        if (value.length) block.inputs![name] = {block: stack(value), shadow: null};
      } else if (typeof value === 'object') block.inputs![name] = {block: add(value), shadow: null};
      else {
        const text = add(typeof value === 'number'
          ? {opcode: 'math_number', fields: {NUM: String(value)}} : {opcode: 'text', fields: {TEXT: String(value)}});
        block.inputs![name] = {block: text, shadow: text};
      }
    }
    return id;
  };
  const stack = (nodes: Node[]): string => {
    const ids = nodes.map(add);
    ids.forEach((id, index) => { blocks[id]!.next = ids[index + 1] ?? null; });
    return ids[0]!;
  };
  blocks.hat = {id: 'hat', opcode: `${ID}_defineFunction`, next: script.length ? stack(script) : null, inputs: {}, fields: {}};
  return blocks;
}

export const port: Pick<FunctionCallsPort, 'returnOpcode' | 'argumentName'> = {
  returnOpcode: `${ID}_returnValue`,
  argumentName: (block, blocks) => block.opcode === `${ID}_functionArgument`
    ? String(blocks[block.inputs!.PATH!.block!]!.fields!.TEXT!.value) : undefined
};
export function source(params: Record<string, string>, name = 'f'): FunctionSource {
  return {
    name, targetId: 'cat', blockId: 'hat',
    parameters: {type: 'object', properties: Object.fromEntries(Object.entries(params).map(([key, type]) => [key, {type}]))}
  };
}

export const into = (value: Slot, type: string): Node => ({opcode: 'kubohiroyacompute_convertNumber', inputs: {VALUE: value}, fields: {TYPE: type}});
export const bits = (a: Slot, name: string, b: Slot, type: string): Node =>
  ({opcode: 'kubohiroyacompute_bitwise', inputs: {A: a, B: b}, fields: {OPERATION: name, TYPE: type}});
export const CALL_OPCODE = `${ID}_callFunctionWithInputs`;
export const variable = (name: string): Node => ({opcode: 'data_variable', fields: {VARIABLE: name}});
/** `call name a (1) b (2)`, with the shape that the block keeps in its mutation. */
export const call = (name: string, args: Record<string, Slot>): Node => ({
  opcode: CALL_OPCODE,
  inputs: Object.fromEntries(Object.values(args).map((value, index) => [`ARG${index + 1}`, value])),
  mutation: {blockInfo: {namedFunction: {
    name, parameters: Object.keys(args).map((key, index) => ({input: `ARG${index + 1}`, name: key, type: 'number'}))
  }}}
});
/** Converts the first of these functions; the others can be called. Each one is in a sprite of its own. */
export function lower(...functions: [FunctionSource, SavedBlocks][]): Lowered {
  const placed = functions.map(([made], index) => ({...made, targetId: `sprite${index}`}));
  const project: Project = {
    port: {...port, resolve: (callee) => placed.find(({name}) => name === callee)},
    callOpcode: CALL_OPCODE,
    blocksOf: (id) => functions[Number(id.slice(6))]![1]
  };
  return lowerFunction(placed[0]!, project);
}

export const mandelbrot = [
  set('cx', op('add', -2, op('divide', op('multiply', 3, op('mod', arg('i'), arg('width'))), arg('width')))),
  set('cy', op('add', -1.2, op('divide', op('multiply', 2.4, math('floor', op('divide', arg('i'), arg('width')))), arg('height')))),
  set('x', 0), set('y', 0), set('n', 0),
  until(op('or', op('equals', get('n'), arg('limit')),
    op('gt', op('add', op('multiply', get('x'), get('x')), op('multiply', get('y'), get('y'))), 4)),
    set('t', op('add', op('subtract', op('multiply', get('x'), get('x')), op('multiply', get('y'), get('y'))), get('cx'))),
    set('y', op('add', op('multiply', 2, op('multiply', get('x'), get('y'))), get('cy'))),
    set('x', get('t')), change('n', 1)),
  give(get('n'))
];
export const mandelbrotSource = source({i: 'number', width: 'number', height: 'number', limit: 'number'}, 'escape');
