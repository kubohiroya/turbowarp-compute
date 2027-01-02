/** Where an editor finds, on the VM's runtime, the blocks that keep a function from being converted. */
export const CONVERSION_NOTES_PORT = Symbol.for('@kubohiroya/turbowarp-compute/conversion-notes/v1');
const COLLECTS = new Set(['startCollect', 'promiseCollect']);
const STEPS = new Set(['startSteps', 'promiseSteps', 'startSettle', 'promiseSettle']);
const REDUCES = new Set(['startReduce', 'promiseReduce']);
const STARTS = new Set([...COLLECTS, ...STEPS, 'startItems', 'startCount', 'startInto', 'promiseItems', 'promiseCount', 'promiseInto']);
/** What a person typed or chose in the input, unless there is a reporter in it. */
function typed(block, name, blocks) {
    const inside = blocks[block.inputs?.[name]?.block ?? ''];
    if (!inside || (inside.opcode !== 'text' && !inside.shadow))
        return undefined;
    return String(Object.values(inside.fields ?? {})[0]?.value ?? '');
}
/** The functions that need their blocks converted, each named once for each sprite. */
export function readUses(targets, extensionId) {
    const starts = [];
    const written = new Set();
    const key = ({ callee, targetId }, language = '') => JSON.stringify([callee, targetId, language]);
    for (const { id: targetId, blocks: { _blocks: blocks } } of targets) {
        for (const block of Object.values(blocks)) {
            if (!block.opcode.startsWith(`${extensionId}_`))
                continue;
            const name = block.opcode.slice(extensionId.length + 1);
            if (REDUCES.has(name)) {
                // Only blocks can do it, whatever is written by hand.
                for (const input of ['FUNCTION', 'COMBINE']) {
                    const used = typed(block, input, blocks);
                    if (used)
                        starts.push({ callee: used, targetId, plain: true, ...(input === 'COMBINE' ? { combine: true } : {}), language: undefined });
                }
                continue;
            }
            const starting = STARTS.has(name);
            if (!starting && name !== 'compare' && name !== 'implement')
                continue;
            const callee = typed(block, 'FUNCTION', blocks);
            if (!callee)
                continue;
            if (name === 'implement') {
                // With a language or a source that is only known later, neither language is certain to be missing.
                const language = typed(block, 'LANGUAGE', blocks);
                if (typed(block, 'SOURCE', blocks)?.trim() === '')
                    continue;
                for (const each of language === undefined ? ['wat', 'wgsl'] : [language])
                    written.add(key({ callee, targetId }, each));
                continue;
            }
            // `compare` always works the blocks out as well.
            const engine = starting ? typed(block, 'ENGINE', blocks) : 'js';
            starts.push({ callee, targetId, ...(COLLECTS.has(name) ? { collect: true } : {}), ...(STEPS.has(name) ? {} : { plain: true }), language: engine === 'js' ? undefined : engine === 'webgpu' ? 'wgsl' : 'wat' });
        }
    }
    const uses = new Map();
    for (const { language, ...use } of starts) {
        if (language === undefined || !written.has(key(use, language)))
            uses.set(key(use), { ...uses.get(key(use)), ...use });
    }
    return [...uses.values()];
}
export function noteText(callee, error, locale) {
    const { reason, japanese } = error.place;
    return /^ja(?:-|$)/iu.test(locale)
        ? `関数 ${callee} を計算用に変換できません：${japanese ?? error.message}`
        : `${callee} cannot be converted for computing: ${reason ?? error.message}`;
}
