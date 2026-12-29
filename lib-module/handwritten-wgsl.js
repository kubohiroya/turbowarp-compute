import { compileError } from './wat.js';
/** A number without a type has 32 bits. */
export const WGSL_TYPES = { num: 'f32', f32: 'f32', i32: 'i32', u32: 'u32', bool: 'bool' };
/** Names of what is put around a function begin with this, so nothing written by hand can meet them. */
export const RESERVED = 'compute_';
/**
 * Reads handwritten WGSL as far as needed: the types of `fn kernel`, and where loops begin. A GPU cannot be
 * stopped, so each round of a loop runs `tired` first and leaves the function when it is true.
 */
export function readWgsl(source, tired) {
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
    let kernel;
    let result = '';
    let code = '', copied = 0;
    for (let index = 0; index < tokens.length; index++) {
        const { text: word, line } = tokens[index];
        const body = () => {
            const found = tokens.findIndex((token, at) => at > index && token.text === '{');
            if (found < 0)
                throw compileError(`This ${word} has no {.`, line);
            return found;
        };
        if (word === 'fn') {
            const end = body();
            let close = index + 2;
            for (let depth = 0; close < end; close++) {
                if (text(close) === '(')
                    depth++;
                else if (text(close) === ')' && --depth === 0)
                    break;
            }
            result = text(close + 1) === '->' ? tokens.slice(close + 2, end).map((token) => token.text).join('') : '';
            if (text(index + 1) === 'kernel') {
                // Parameters are numbers and booleans, so a comma always separates two of them.
                const params = tokens.slice(index + 3, close).map((token) => token.text).join(' ').split(' , ').join(',').split(',');
                kernel = { params: params.map((param) => param.split(':')[1]?.trim() ?? '').filter(Boolean), result };
            }
        }
        else if (word === 'loop' || word === 'while' || word === 'for') {
            const { at } = tokens[body()];
            code += `${source.slice(copied, at + 1)} if (${tired}) { return${result ? ` ${result}()` : ''}; }`;
            copied = at + 1;
        }
    }
    if (!kernel)
        throw compileError('There is no fn kernel.');
    return { ...kernel, code: code + source.slice(copied) };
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
            tokens.push({ text, at: match.index, line });
    }
    return tokens;
}
