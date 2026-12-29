import {ComputeError} from './errors.js';
import type {FunctionSource} from './function-port.js';
import type {Handwritten} from './ir.js';
import {parametersOf, returnTypeOf, wantsDouble} from './lower.js';

/** A handwritten function with the types that the definition gives it. Without `returns`, it gives a number. */
export function handwritten(source: FunctionSource, language: Handwritten['language'], text: string): Handwritten {
  const returned = source.returns?.type;
  if (returned !== undefined && !['number', 'integer', 'boolean'].includes(String(returned))) {
    throw new ComputeError('NOT_CONVERTIBLE', `${source.name} is defined to return ${JSON.stringify(returned)}, not a number or a boolean.`);
  }
  return {
    language, source: text, params: parametersOf(source), result: returned === 'boolean' ? 'bool' : returnTypeOf(source) ?? 'num',
    ...(wantsDouble(source) ? {double: true} : {})
  };
}
