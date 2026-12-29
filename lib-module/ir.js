export const MATH_FUNCTIONS = [
    'abs', 'floor', 'ceiling', 'sqrt', 'round', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'e ^', '10 ^'
];
export function typeOf(expression) {
    switch (expression.op) {
        case 'param':
        case 'local':
        case 'call': return expression.type;
        case 'true':
        case 'false':
        case 'lt':
        case 'gt':
        case 'equals':
        case 'and':
        case 'or':
        case 'not': return 'bool';
        default: return 'num';
    }
}
