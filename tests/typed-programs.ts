import type {Expression, NumberType, Program, Statement} from '../src/ir.js';

const EDGES = [0, 1, 2, 3, 5, 31, 33, 255, 65536, 16777217, 2 ** 31 - 1];
const FRACTIONS = [0, 0.1, 1.5, -2.5, 1e-3, 3e9, -7.25, 16777217];

/** Random programs that work with declared types, the same ones on every run. */
export function typedPrograms(count: number, types: readonly NumberType[]): Program[] {
  let seed = 20261230;
  const random = (below: number) => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return (seed >>> 8) % below;
  };
  const pick = <T>(list: readonly T[]) => list[random(list.length)]!;
  const constant = (type: NumberType): Expression => {
    if (type === 'f32') return {op: 'const', type, value: Math.fround(pick(FRACTIONS))};
    const value = pick(EDGES);
    return {op: 'const', type, value: type === 'i32' && random(2) ? -value - 1 : value};
  };
  const value = (type: NumberType, depth: number): Expression => {
    const at = types.indexOf(type);
    if (depth === 0 || random(5) === 0) {
      return pick<Expression>([constant(type), {op: 'param', index: at, type}, {op: 'local', index: at, type}]);
    }
    const whole = type === 'i32' || type === 'u32';
    switch (random(whole ? 7 : 6)) {
      case 0: return {op: 'convert', type, value: value(pick(types), depth - 1)};
      case 1: return {op: 'number', type, value: condition(depth - 1)};
      case 2: return type === 'u32' ? constant(type) : {op: 'math', name: whole ? 'abs' : pick(['abs', 'floor', 'ceiling', 'round', 'sqrt', 'sin']), type, value: value(type, depth - 1)};
      case 6: return whole ? {op: 'bits', name: pick(['and', 'or', 'xor', 'left', 'right']), type, left: value(type, depth - 1), right: value(type, depth - 1)} : constant(type);
      default: return {
        op: pick(whole ? ['add', 'subtract', 'multiply', 'mod'] as const : ['add', 'subtract', 'multiply', 'mod', 'divide'] as const),
        type, left: value(type, depth - 1), right: value(type, depth - 1)
      };
    }
  };
  const condition = (depth: number): Expression => {
    const type = pick(types);
    return {op: pick(['lt', 'gt', 'equals']), left: value(type, depth), right: value(type, depth)};
  };
  const set = (): Statement => { const at = random(types.length); return {op: 'set', index: at, value: value(types[at]!, 2)}; };
  return Array.from({length: count}, (): Program => {
    const result = pick(types);
    return {
      version: 2, functions: [], outer: 0, locals: types, result,
      params: types.map((type) => ({name: type, type})),
      body: [
        set(), {op: 'if', condition: condition(1), then: [set()], otherwise: [set()]},
        {op: 'repeat', times: {op: 'const', value: 3}, body: [set(), set()]}, {op: 'return', value: value(result, 2)}
      ]
    };
  });
}
