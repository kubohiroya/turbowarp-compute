import {beforeEach, describe, expect, it, vi} from 'vitest';
import {CONVERSION_NOTES_PORT, readUses, type ConversionNotesPort} from '../src/conversion-notes.js';
import {ComputeExtension} from '../src/extension.js';
import {CALL_BLOCKS_PORT, FUNCTION_CALLS_PORT, type FunctionSource, type SavedBlocks} from '../src/function-port.js';
import type {TaskManager} from '../src/manager.js';
import type {ScratchApi} from '../src/runtime-api.js';
import {arg, call, CALL_OPCODE, give, op, port, save, source, type Node} from './helpers.js';

const ID = 'kubohiroyacompute';
const menu = (name: string, value: string): Node => ({opcode: `${ID}_menu_${name}`, fields: {[name]: value}});
const start = (callee: string | Node, engine: string | Node = 'auto', opcode = 'startItems'): Node =>
  ({opcode: `${ID}_${opcode}`, inputs: {FUNCTION: callee, ENGINE: typeof engine === 'string' ? menu('engines', engine) : engine}});
const written = (callee: string, language: string | Node, code: string | Node = '(func)'): Node =>
  ({opcode: `${ID}_implement`, inputs: {FUNCTION: callee, LANGUAGE: typeof language === 'string' ? menu('languages', language) : language, SOURCE: code}});

/** The chosen item of a menu is a shadow, as the VM keeps it. */
function script(...nodes: Node[]): SavedBlocks {
  const blocks = save(nodes);
  for (const block of Object.values(blocks)) if (block.opcode.includes('_menu_') || block.opcode === 'text') block.shadow = true;
  return blocks;
}
const uses = (...nodes: Node[]) => readUses([{id: 'cat', blocks: {_blocks: script(...nodes)}}], ID).map(({callee}) => callee);

describe('the functions that need their blocks', () => {
  it('are those that a compute block names in typed text', () => {
    expect(uses(start('f'), start('f', 'js'), start({opcode: 'data_variable'}), start('g', 'webgpu', 'promiseCount'),
      {opcode: 'looks_say', inputs: {MESSAGE: 'h'}}, start(''))).toEqual(['f', 'g']);
  });

  it('are not those written by hand for the engine', () => {
    expect(uses(start('f'), written('f', 'wat'))).toEqual([]);
    expect(uses(start('f', 'webgpu'), written('f', 'wat'))).toEqual(['f']);
    expect(uses(start('f', 'js'), written('f', 'wat'))).toEqual(['f']);
    expect(uses(start('f', 'webgpu'), written('f', {opcode: 'data_variable'}))).toEqual([]);
    expect(uses(start('f'), written('f', 'wat', ' '))).toEqual(['f']);
    expect(uses(start('f'), written('f', 'wat', {opcode: 'data_variable'}))).toEqual([]);
    expect(uses(start('f', 'wasm', 'compare'), written('f', 'wat'))).toEqual(['f']);
  });
});

describe('the notes', () => {
  const around: Node = {opcode: `${ID}_neighbor`, inputs: {RIGHT: 1, DOWN: 0}};
  let functions: Record<string, FunctionSource>;
  let targets: {id: string; isOriginal?: boolean; blocks: {_blocks: SavedBlocks}}[];
  const define = (made: FunctionSource, targetId: string, ...nodes: Node[]) => {
    functions[made.name] = {...made, targetId};
    targets.push({id: targetId, blocks: {_blocks: script(...nodes)}});
  };
  const notes = (targetId: string, locale = 'en') => {
    const runtime = {
      on: vi.fn(), targets, getTargetById: (id: string) => targets.find((target) => target.id === id),
      [CALL_BLOCKS_PORT]: {opcode: CALL_OPCODE},
      [FUNCTION_CALLS_PORT]: {...port, resolve: (callee: string) => {
        if (callee === 'broken') throw new Error('The definition is broken.');
        return functions[callee];
      }}
    };
    new ComputeExtension({vm: {runtime}, Cast: {toString: String}} as unknown as ScratchApi, {} as TaskManager);
    return ((runtime as unknown as Record<symbol, ConversionNotesPort>)[CONVERSION_NOTES_PORT])!.notes(targetId, locale);
  };
  beforeEach(() => { functions = {}; targets = []; });

  it('mark a cell around the own one where there is no table', () => {
    define(source({x: 'number'}, 'f'), 'stepped', give(around));
    targets.push({id: 'main', blocks: {_blocks: script(start('f', 'auto', 'startSteps'), start('f', 'auto', 'startSettle'))}});
    expect(notes('stepped')).toEqual([]);
    targets.push({id: 'other', blocks: {_blocks: script(start('f'))}});
    const [note] = notes('stepped', 'ja');
    expect(targets[0]!.blocks._blocks[note!.blockId]!.opcode).toBe(around.opcode);
    expect(note!.message).toBe('関数 f を計算用に変換できません：「まわりのマス」を読めるのは、表のマスを進める関数だけです');
  });

  it('are at the block in the way, in the sprite it is in', () => {
    define(source({x: 'number'}, 'inner'), 'stage', give({opcode: 'operator_random'}));
    define(source({x: 'number'}, 'outer'), 'cat', give(call('inner', {x: arg('x')})));
    targets.push({id: 'dog', blocks: {_blocks: script(start('outer'), start('missing'), start('broken'))}});
    expect([notes('cat'), notes('dog')]).toEqual([[], []]);
    const [note, ...rest] = notes('stage');
    expect(rest).toEqual([]);
    expect(targets[0]!.blocks._blocks[note!.blockId]!.opcode).toBe('operator_random');
    expect(note!.message).toBe('outer cannot be converted for computing: This block cannot be converted');
    expect(notes('stage', 'ja')[0]!.message).toBe('関数 outer を計算用に変換できません：このブロックは変換できません');
  });

  it('are at the hat when the definition is in the way', () => {
    define(source({x: 'string'}, 'words'), 'cat', give(1), start('words'));
    expect(notes('cat', 'ja')).toEqual([{blockId: 'hat', message: '関数 words を計算用に変換できません：words の引数 x は、数か真偽値でなければなりません'}]);
  });

  it('tell that collecting numbers needs a condition', () => {
    define(source({x: 'number'}, 'amount'), 'cat', give(arg('x')));
    define(source({x: 'number'}, 'wanted'), 'dog', give(op('gt', arg('x'), 1)), start('wanted', 'auto', 'promiseCollect'));
    targets.push({id: 'stage', blocks: {_blocks: script(start('amount', 'auto', 'startCollect'), start('amount'))}});
    expect([notes('cat', 'ja'), notes('dog')]).toEqual([
      [{blockId: 'hat', message: '関数 amount を計算用に変換できません：番号を集めるには、amount は数ではなく、真か偽を返さなければなりません'}], []
    ]);
  });

  it('tell that reducing needs a function of two values, also when it is written by hand', () => {
    define(source({x: 'number'}, 'one'), 'cat', give(arg('x')));
    define(source({x: 'number'}, 'dice'), 'dog', give({opcode: 'operator_random'}));
    const reduce: Node = {opcode: `${ID}_startReduce`, inputs: {FUNCTION: 'dice', COMBINE: 'one', ENGINE: 'auto'}};
    targets.push({id: 'stage', blocks: {_blocks: script(reduce, written('dice', 'wat'))}});
    expect(notes('dog')).toHaveLength(1);
    expect(notes('cat', 'ja')).toEqual([{blockId: 'hat', message: '関数 one を計算用に変換できません：1つにまとめるには、one の引数は「それまでの結果」と「項目」の2つでなければなりません（今は1つ）'}]);
  });

  it('are gone when the function can be converted, and not repeated for clones', () => {
    define(source({x: 'number'}, 'fine'), 'cat', give(op('add', arg('x'), 1)));
    define(source({x: 'number'}, 'dice'), 'dog', give({opcode: 'operator_random'}));
    targets.push({id: 'stage', blocks: {_blocks: script(start('fine'), start('dice'))}}, {...targets[1]!, id: 'clone', isOriginal: false});
    expect([notes('cat').length, notes('dog').length]).toEqual([0, 1]);
  });
});
