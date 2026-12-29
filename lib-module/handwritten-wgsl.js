import { compileError } from './wat.js';
/** A number without a type has 32 bits. */
export const WGSL_TYPES = { num: 'f32', f32: 'f32', i32: 'i32', u32: 'u32', bool: 'bool' };
/** Names of what is put around a function begin with this, so nothing written by hand can meet them. */
export const RESERVED = 'compute_';
/** Refuses what reaches beyond a function, and reads the types of `fn kernel`. */
export function readWgsl(source) {
    const tokens = tokenize(source);
    const text = (index) => tokens[index]?.text;
    tokens.forEach(({ text: word, line }, index) => {
        if (word === '@')
            throw compileError('Attributes (@…) cannot be used here.', line);
        if (['enable', 'requires', 'diagnostic', 'override'].includes(word))
            throw compileError(`${word} cannot be used here.`, line);
        if (word.startsWith(RESERVED))
            throw compileError(`Names cannot begin with ${RESERVED}.`, line);
        if (word === 'var' && text(index + 1) === '<' && !['private', 'function'].includes(text(index + 2) ?? '')) {
            throw compileError(`Memory of the kind ${text(index + 2)} cannot be used here.`, line);
        }
    });
    const start = tokens.findIndex(({ text: word }, index) => word === 'fn' && text(index + 1) === 'kernel');
    if (start < 0)
        throw compileError('There is no fn kernel.');
    const end = tokens.findIndex(({ text: word }, index) => index > start && word === '{');
    if (end < 0)
        throw compileError('This fn has no {.', tokens[start].line);
    const close = tokens.findIndex(({ text: word }, index) => index > start && word === ')');
    const words = (from, to) => tokens.slice(from, to).map((token) => token.text);
    // Parameters are numbers and booleans, so a comma always separates two of them.
    const params = words(start + 3, close).join(' ').split(',').map((param) => param.split(':')[1]?.trim() ?? '').filter(Boolean);
    return { params, result: text(close + 1) === '->' ? words(close + 2, end).join('') : '' };
}
function tokenize(source) {
    const tokens = [];
    let line = 1;
    const token = /\/\*|\/\/[^\n]*|\n|[^\S\n]+|[\p{L}_][\p{L}\p{N}_]*|[\d.][\w.]*|->|./gu;
    for (let match = token.exec(source); match; match = token.exec(source)) {
        const [text] = match;
        if (text === '\n')
            line++;
        else if (text === '/*') {
            const start = line;
            for (let depth = 1; depth > 0;) {
                const next = /\/\*|\*\/|\n/gu;
                next.lastIndex = token.lastIndex;
                const found = next.exec(source);
                if (!found)
                    throw compileError('This comment has no end.', start);
                if (found[0] === '\n')
                    line++;
                else
                    depth += found[0] === '/*' ? 1 : -1;
                token.lastIndex = next.lastIndex;
            }
        }
        else if (!/^(?:\s|\/\/)/u.test(text))
            tokens.push({ text, line });
    }
    return tokens;
}
