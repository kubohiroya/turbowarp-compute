import { paddedLength, stepThrough } from './grid.js';
import { isInteger } from './ir.js';
import { bitOperation, fit, scratchMath, scratchMod } from './scratch-math.js';
/**
 * Runs a program as nested functions. It is the reference for the other engines, and needs no code
 * generation, so it also works on a page that forbids `eval` and WebAssembly.
 */
export function createJsEngine(kernel) {
    return prepare(kernel).run;
}
export function createJsGridEngine(kernel) {
    const { run, scope } = prepare(kernel);
    const rule = kernel.grid;
    return (task, progress) => {
        const { columns, args, outer, arrays } = task;
        const tables = [0, 1].map(() => new Float64Array(paddedLength(task, rule)));
        return stepThrough(task, rule, kernel.program.result === 'f32', tables, progress, (row, place, from) => {
            scope.cells = { numbers: tables[from], first: place, stride: columns + 2 * rule.around, around: rule.around };
            const result = run({ start: row * columns, count: columns, items: tables[from].subarray(place, place + columns), args, outer, ...(arrays ? { arrays } : {}) });
            if ('fault' in result)
                return result;
            if ('values' in result)
                tables[1 - from].set(result.values, place);
            return undefined;
        });
    };
}
function prepare({ program, bindings }) {
    const scope = { outer: [], functions: [], arrays: [], at: 0 };
    for (const called of program.functions)
        scope.functions.push(compileFunction(called, scope));
    const main = compileFunction(program, scope);
    const values = [];
    const run = ({ start, count, items, args, outer, arrays = [] }) => {
        const results = new Float64Array(count);
        scope.outer = outer;
        scope.arrays = arrays;
        for (let at = 0; at < count; at++) {
            scope.at = at;
            bindings.forEach((binding, index) => {
                values[index] = binding === 'index' ? start + at
                    : binding === 'item' ? (items ? items[at] : start + at) : args[binding.arg];
            });
            try {
                results[at] = main(values);
            }
            catch (error) {
                if (error === FAULT)
                    return { fault: start + at };
                if (error === OUTSIDE)
                    return { fault: start + at, outside: true };
                throw error;
            }
        }
        return { values: results };
    };
    return { run, scope };
}
const FAULT = Symbol('A number that cannot be used');
const OUTSIDE = Symbol('A place that an array does not have');
const clean = (value) => (value !== value ? 0 : value);
function known(value) {
    if (value !== value)
        throw FAULT;
    return value;
}
function finite(value) {
    if (!Number.isFinite(value))
        throw FAULT;
    return value;
}
function whole(value) {
    if (!Number.isInteger(value))
        throw FAULT;
    return value;
}
function place(value, size) {
    if (!(Number.isInteger(value) && value >= 0 && value < size))
        throw OUTSIDE;
    return value;
}
function compileFunction({ params, locals, body: statements }, scope) {
    // One frame is enough, as no function can call itself.
    const frame = new Float64Array(params.length + locals.length);
    const body = compileStack(statements, params.length, scope);
    return (args) => {
        frame.set(args);
        frame.fill(0, params.length);
        return finite(body(frame));
    };
}
function compileStack(statements, firstLocal, scope) {
    const steps = statements.map((statement) => compileStatement(statement, firstLocal, scope));
    return (values) => {
        for (const step of steps) {
            const result = step(values);
            if (result !== undefined)
                return result;
        }
        return undefined;
    };
}
function compileStatement(statement, firstLocal, scope) {
    const expression = (value) => compileExpression(value, firstLocal, scope);
    switch (statement.op) {
        case 'set': {
            const value = expression(statement.value);
            const index = firstLocal + statement.index;
            return (values) => { values[index] = value(values); return undefined; };
        }
        case 'if': {
            const condition = expression(statement.condition);
            const then = compileStack(statement.then, firstLocal, scope);
            const otherwise = compileStack(statement.otherwise, firstLocal, scope);
            return (values) => (condition(values) ? then(values) : otherwise(values));
        }
        case 'until': {
            const condition = expression(statement.condition);
            const body = compileStack(statement.body, firstLocal, scope);
            return (values) => {
                while (!condition(values)) {
                    const result = body(values);
                    if (result !== undefined)
                        return result;
                }
                return undefined;
            };
        }
        case 'repeat': {
            const times = expression(statement.times);
            const body = compileStack(statement.body, firstLocal, scope);
            return (values) => {
                for (let left = clean(times(values)); left >= 0.5; left--) {
                    const result = body(values);
                    if (result !== undefined)
                        return result;
                }
                return undefined;
            };
        }
        case 'return': return expression(statement.value);
    }
}
function compileExpression(expression, firstLocal, scope) {
    const compile = (value) => compileExpression(value, firstLocal, scope);
    switch (expression.op) {
        case 'const': {
            const { value } = expression;
            return () => value;
        }
        case 'true': return () => 1;
        case 'false': return () => 0;
        case 'param': {
            const { index } = expression;
            return (values) => values[index];
        }
        case 'local': {
            const index = firstLocal + expression.index;
            return (values) => values[index];
        }
        case 'number': return compile(expression.value);
        case 'convert': {
            const value = compile(expression.value);
            const into = fit[expression.type];
            return (values) => into(value(values));
        }
        case 'outer': {
            const { index } = expression;
            return () => scope.outer[index];
        }
        case 'size': {
            const { array, what } = expression;
            return () => { const read = scope.arrays[array]; return what === 'length' ? read.numbers.length : read[what]; };
        }
        case 'read': {
            const { array, channel } = expression;
            const [first, second] = expression.at.map(compile);
            if (!second)
                return (values) => { const { numbers } = scope.arrays[array]; return numbers[place(first(values), numbers.length)]; };
            return (values) => {
                const { numbers, rows, columns } = scope.arrays[array];
                const at = place(first(values), rows) * columns + place(second(values), columns);
                return numbers[channel === undefined ? at : at * 4 + channel];
            };
        }
        case 'neighbor': {
            const right = compile(expression.right), down = compile(expression.down);
            const offset = (value, around) => {
                if (!(Number.isInteger(value) && Math.abs(value) <= around))
                    throw OUTSIDE;
                return value;
            };
            return (values) => {
                const { numbers, first, stride, around } = scope.cells;
                return numbers[first + scope.at + offset(down(values), around) * stride + offset(right(values), around)];
            };
        }
        case 'checked': {
            const value = compile(expression.value);
            return expression.whole ? (values) => whole(value(values)) : (values) => finite(value(values));
        }
        case 'call': {
            const called = scope.functions[expression.index];
            const args = expression.args.map(compile);
            return (values) => called(args.map((arg) => arg(values)));
        }
        case 'not': {
            const value = compile(expression.value);
            return (values) => value(values) ^ 1;
        }
        case 'math': {
            const value = compile(expression.value);
            const apply = scratchMath[expression.name];
            const into = fit[expression.type ?? 'num'];
            return (values) => into(apply(clean(value(values))));
        }
    }
    const left = compile(expression.left);
    const right = compile(expression.right);
    // Both sides are always worked out, as the blocks do.
    if (expression.op === 'bits') {
        const { name, type } = expression;
        return (values) => bitOperation(name, type, left(values), right(values));
    }
    if ('type' in expression && expression.type) {
        const into = fit[expression.type];
        const whole = isInteger(expression.type);
        switch (expression.op) {
            case 'add': return (values) => into(clean(left(values)) + clean(right(values)));
            case 'subtract': return (values) => into(clean(left(values)) - clean(right(values)));
            // The product of two integers can have more digits than a number holds.
            case 'multiply': return whole ? (values) => into(Math.imul(left(values), right(values)))
                : (values) => into(clean(left(values)) * clean(right(values)));
            case 'divide': return (values) => into(clean(left(values)) / clean(right(values)));
            case 'mod': return whole ? (values) => into(known(scratchMod(left(values), right(values))))
                : (values) => into(scratchMod(clean(left(values)), clean(right(values))));
        }
    }
    switch (expression.op) {
        case 'add': return (values) => clean(left(values)) + clean(right(values));
        case 'subtract': return (values) => clean(left(values)) - clean(right(values));
        case 'multiply': return (values) => clean(left(values)) * clean(right(values));
        case 'divide': return (values) => clean(left(values)) / clean(right(values));
        case 'mod': return (values) => scratchMod(clean(left(values)), clean(right(values)));
        case 'lt': return (values) => compare(left(values), right(values), (a, b) => a < b);
        case 'gt': return (values) => compare(left(values), right(values), (a, b) => a > b);
        case 'equals': return (values) => compare(left(values), right(values), (a, b) => a === b);
        case 'and': return (values) => left(values) & right(values);
        case 'or': return (values) => left(values) | right(values);
    }
}
/** Scratch compares a value that is not a number as text. Nothing here has text, so the task fails instead. */
function compare(left, right, test) {
    known(left);
    known(right);
    return test(left, right) ? 1 : 0;
}
