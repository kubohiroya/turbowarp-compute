export const isInteger = (type) => type === 'i32' || type === 'u32';
export const MATH_FUNCTIONS = [
    'abs', 'floor', 'ceiling', 'sqrt', 'round', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'e ^', '10 ^'
];
export const isHandwritten = (program) => 'language' in program;
export function typeOf(expression) {
    switch (expression.op) {
        case 'param':
        case 'local':
        case 'call':
        case 'convert':
        case 'bits': return expression.type;
        case 'true':
        case 'false':
        case 'lt':
        case 'gt':
        case 'equals':
        case 'and':
        case 'or':
        case 'not': return 'bool';
        case 'outer':
        case 'read':
        case 'size':
        case 'neighbor': return 'num';
        case 'checked': return typeOf(expression.value);
        default: return expression.type ?? 'num';
    }
}
