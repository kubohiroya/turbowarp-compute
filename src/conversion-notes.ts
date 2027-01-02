import type {ComputeError} from './errors.js';
import type {SavedBlock, SavedBlocks} from './function-port.js';

/** Where an editor finds, on the VM's runtime, the blocks that keep a function from being converted. */
export const CONVERSION_NOTES_PORT = Symbol.for('@kubohiroya/turbowarp-compute/conversion-notes/v1');

export interface ConversionNote {
  readonly blockId: string;
  /** One sentence for a person, in the language that was asked for. */
  readonly message: string;
}

export interface ConversionNotesPort {
  /**
   * The notes on blocks of this sprite or stage. Only functions that a compute block of the project names in typed
   * text are looked at, and not those that are written by hand for its engine: other functions need no conversion.
   */
  notes(targetId: string, locale: string): readonly ConversionNote[];
}

/** A function that some compute block converts from its blocks. */
export interface Use {
  callee: string;
  targetId: string;
  /** Some block needs it to be a condition. */
  collect?: true;
  /** Some block uses it for items that have no cells around them. */
  plain?: true;
  /** Some block combines two values with it. */
  combine?: true;
}

const COLLECTS = new Set(['startCollect', 'promiseCollect']);
const STEPS = new Set(['startSteps', 'promiseSteps', 'startSettle', 'promiseSettle']);
const REDUCES = new Set(['startReduce', 'promiseReduce']);
const STARTS = new Set([...COLLECTS, ...STEPS, 'startItems', 'startCount', 'startInto', 'promiseItems', 'promiseCount', 'promiseInto']);

/** What a person typed or chose in the input, unless there is a reporter in it. */
function typed(block: SavedBlock, name: string, blocks: SavedBlocks): string | undefined {
  const inside = blocks[block.inputs?.[name]?.block ?? ''];
  if (!inside || (inside.opcode !== 'text' && !inside.shadow)) return undefined;
  return String(Object.values(inside.fields ?? {})[0]?.value ?? '');
}

/** The functions that need their blocks converted, each named once for each sprite. */
export function readUses(targets: readonly {id: string; blocks: {_blocks: SavedBlocks}}[], extensionId: string): Use[] {
  const starts: (Use & {language: string | undefined})[] = [];
  const written = new Set<string>();
  const key = ({callee, targetId}: Use, language = '') => JSON.stringify([callee, targetId, language]);
  for (const {id: targetId, blocks: {_blocks: blocks}} of targets) {
    for (const block of Object.values(blocks)) {
      if (!block.opcode.startsWith(`${extensionId}_`)) continue;
      const name = block.opcode.slice(extensionId.length + 1);
      if (REDUCES.has(name)) {
        // Only blocks can do it, whatever is written by hand.
        for (const input of ['FUNCTION', 'COMBINE']) {
          const used = typed(block, input, blocks);
          if (used) starts.push({callee: used, targetId, plain: true, ...(input === 'COMBINE' ? {combine: true} : {}), language: undefined});
        }
        continue;
      }
      const starting = STARTS.has(name);
      if (!starting && name !== 'compare' && name !== 'implement') continue;
      const callee = typed(block, 'FUNCTION', blocks);
      if (!callee) continue;
      if (name === 'implement') {
        // With a language or a source that is only known later, neither language is certain to be missing.
        const language = typed(block, 'LANGUAGE', blocks);
        if (typed(block, 'SOURCE', blocks)?.trim() === '') continue;
        for (const each of language === undefined ? ['wat', 'wgsl'] : [language]) written.add(key({callee, targetId}, each));
        continue;
      }
      // `compare` always works the blocks out as well.
      const engine = starting ? typed(block, 'ENGINE', blocks) : 'js';
      starts.push({callee, targetId, ...(COLLECTS.has(name) ? {collect: true} : {}), ...(STEPS.has(name) ? {} : {plain: true}), language: engine === 'js' ? undefined : engine === 'webgpu' ? 'wgsl' : 'wat'});
    }
  }
  const uses = new Map<string, Use>();
  for (const {language, ...use} of starts) {
    if (language === undefined || !written.has(key(use, language))) uses.set(key(use), {...uses.get(key(use)), ...use});
  }
  return [...uses.values()];
}

export function noteText(callee: string, error: ComputeError, locale: string): string {
  const {reason, japanese} = error.place;
  return /^ja(?:-|$)/iu.test(locale)
    ? `関数 ${callee} を計算用に変換できません：${japanese ?? error.message}`
    : `${callee} cannot be converted for computing: ${reason ?? error.message}`;
}
