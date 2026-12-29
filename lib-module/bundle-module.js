// src/extension-config.json
var extension_config_default = {
  id: "kubohiroyacompute",
  slug: "compute",
  name: "TurboWarp-Compute",
  description: "Run named functions on many numbers at once, converted from blocks to WebAssembly and shared out to Workers.",
  author: "Hiroya Kubo",
  license: "MPL-2.0",
  unsandboxed: true,
  docsURI: "https://kubohiroya.github.io/turbowarp-compute/",
  blockIconURI: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0OCA0OCI+PHJlY3Qgd2lkdGg9IjQ4IiBoZWlnaHQ9IjQ4IiByeD0iMTAiIGZpbGw9IiMxNzNhNGYiLz48cGF0aCBkPSJNOCAyNGg4TTMyIDEyaDhNMzIgMjRoOE0zMiAzNmg4TTE2IDI0bDE2LTEyTTE2IDI0aDE2TTE2IDI0bDE2IDEyIiBmaWxsPSJub25lIiBzdHJva2U9IiM4ZmUzYzgiIHN0cm9rZS13aWR0aD0iMyIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+PGcgZmlsbD0iI2ZmZDE2NiI+PGNpcmNsZSBjeD0iOCIgY3k9IjI0IiByPSI0Ii8+PGNpcmNsZSBjeD0iNDAiIGN5PSIxMiIgcj0iNCIvPjxjaXJjbGUgY3g9IjQwIiBjeT0iMjQiIHI9IjQiLz48Y2lyY2xlIGN4PSI0MCIgY3k9IjM2IiByPSI0Ii8+PC9nPjwvc3ZnPg=="
};

// src/config.ts
var extensionConfig = Object.freeze(extension_config_default);

// src/block-definitions.json
var block_definitions_default = {
  extensionName: "Compute",
  blocks: [
    {
      opcode: "startItems",
      blockType: "COMMAND",
      text: "start computing [FUNCTION] for each item of [ITEMS] arguments [ARGS] on [ENGINE] then call [THEN]",
      description: "Calls a named function once for every number (or boolean) of a JSON array, in Workers, and goes on at once. When all are done, THEN is called with the arguments `result` (the array of results), `error` (empty text, or what went wrong) and `task`; those it does not declare are left out. The arguments that ARGS leaves out receive, in the order of the definition, the item and its number, counted from 0.",
      arguments: {
        FUNCTION: {
          type: "STRING",
          defaultValue: "double"
        },
        ITEMS: {
          type: "STRING",
          defaultValue: "[1,2,3]"
        },
        ARGS: {
          type: "STRING",
          defaultValue: "{}"
        },
        ENGINE: {
          type: "STRING",
          defaultValue: "auto",
          menu: "engines"
        },
        THEN: {
          type: "STRING",
          defaultValue: "show result"
        }
      }
    },
    {
      opcode: "startCount",
      blockType: "COMMAND",
      text: "start computing [FUNCTION] for [COUNT] numbers from 0 arguments [ARGS] on [ENGINE] then call [THEN]",
      description: "The same without an array: the items are the numbers from 0 to COUNT - 1.",
      arguments: {
        FUNCTION: {
          type: "STRING",
          defaultValue: "double"
        },
        COUNT: {
          type: "NUMBER",
          defaultValue: 10
        },
        ARGS: {
          type: "STRING",
          defaultValue: "{}"
        },
        ENGINE: {
          type: "STRING",
          defaultValue: "auto",
          menu: "engines"
        },
        THEN: {
          type: "STRING",
          defaultValue: "show result"
        }
      }
    },
    {
      opcode: "promiseItems",
      blockType: "REPORTER",
      text: "start computing [FUNCTION] for each item of [ITEMS] arguments [ARGS] on [ENGINE]",
      description: "Starts a task and reports a reference that the `await` blocks of TurboWarp-Named-Functions take. Awaiting it gives the array of results.",
      arguments: {
        FUNCTION: {
          type: "STRING",
          defaultValue: "double"
        },
        ITEMS: {
          type: "STRING",
          defaultValue: "[1,2,3]"
        },
        ARGS: {
          type: "STRING",
          defaultValue: "{}"
        },
        ENGINE: {
          type: "STRING",
          defaultValue: "auto",
          menu: "engines"
        }
      }
    },
    {
      opcode: "promiseCount",
      blockType: "REPORTER",
      text: "start computing [FUNCTION] for [COUNT] numbers from 0 arguments [ARGS] on [ENGINE]",
      description: "The same for the numbers from 0 to COUNT - 1.",
      arguments: {
        FUNCTION: {
          type: "STRING",
          defaultValue: "double"
        },
        COUNT: {
          type: "NUMBER",
          defaultValue: 10
        },
        ARGS: {
          type: "STRING",
          defaultValue: "{}"
        },
        ENGINE: {
          type: "STRING",
          defaultValue: "auto",
          menu: "engines"
        }
      }
    },
    {
      opcode: "lastTask",
      blockType: "REPORTER",
      text: "last started task",
      description: "Reports the number of the task that was started last.",
      arguments: {}
    },
    {
      opcode: "taskInfo",
      blockType: "REPORTER",
      text: "[INFO] of task [TASK]",
      description: "Reports the state (queued, running, done, failed or cancelled), the percentage done, the engine that really ran (wasm, js or webgpu), the time in milliseconds, or the error of a task. The last 100 finished tasks are kept.",
      arguments: {
        INFO: {
          type: "STRING",
          defaultValue: "state",
          menu: "taskInfo"
        },
        TASK: {
          type: "STRING",
          defaultValue: ""
        }
      }
    },
    {
      opcode: "cancelTask",
      blockType: "COMMAND",
      text: "cancel task [TASK]",
      description: "Stops a task. Its function in `then call` is not called; an `await` for it reports an error.",
      arguments: {
        TASK: {
          type: "STRING",
          defaultValue: ""
        }
      }
    },
    {
      opcode: "convertNumber",
      blockType: "REPORTER",
      text: "convert [VALUE] to [TYPE]",
      description: "Reports a number in another type: i32 or u32 (32-bit integers: the fraction is cut off and the rest wraps around), f32 (rounded to 32 bits), or f64 (unchanged). In a converted function it also decides the type that the engine computes with; anywhere else it works the same way.",
      arguments: {
        VALUE: {
          type: "NUMBER",
          defaultValue: "0"
        },
        TYPE: {
          type: "STRING",
          defaultValue: "i32",
          menu: "numberTypes"
        }
      }
    },
    {
      opcode: "bitwise",
      blockType: "REPORTER",
      text: "[A] [OPERATION] [B] in [TYPE]",
      description: "Converts both numbers to 32-bit integers and combines their bits, or shifts those of A by B places (0 to 31). In u32 the result is never negative, and >> fills with zeros; in i32 it keeps the sign.",
      arguments: {
        A: {
          type: "NUMBER",
          defaultValue: "6"
        },
        OPERATION: {
          type: "STRING",
          defaultValue: "AND",
          menu: "bitOperations"
        },
        B: {
          type: "NUMBER",
          defaultValue: "3"
        },
        TYPE: {
          type: "STRING",
          defaultValue: "i32",
          menu: "integerTypes"
        }
      }
    },
    {
      opcode: "canConvert",
      blockType: "BOOLEAN",
      text: "can function [FUNCTION] be converted?",
      description: "Reports whether the blocks of a function can be converted. If not, `last compute error` names the block in the way.",
      arguments: {
        FUNCTION: {
          type: "STRING",
          defaultValue: "double"
        }
      }
    },
    {
      opcode: "lastError",
      blockType: "REPORTER",
      text: "last compute error",
      description: "Reports why the last start or conversion check failed, or empty text.",
      arguments: {}
    }
  ],
  menus: {
    engines: {
      acceptReporters: true,
      items: [
        {
          text: "auto",
          value: "auto"
        },
        {
          text: "WebAssembly",
          value: "wasm"
        },
        {
          text: "JavaScript",
          value: "js"
        },
        {
          text: "WebGPU",
          value: "webgpu"
        }
      ]
    },
    taskInfo: {
      acceptReporters: true,
      items: [
        "state",
        "progress",
        "engine",
        "time",
        "error"
      ]
    },
    numberTypes: {
      acceptReporters: false,
      items: [
        "i32",
        "u32",
        "f32",
        "f64"
      ]
    },
    integerTypes: {
      acceptReporters: false,
      items: [
        "i32",
        "u32"
      ]
    },
    bitOperations: {
      acceptReporters: false,
      items: [
        "AND",
        "OR",
        "XOR",
        "<<",
        ">>"
      ]
    }
  }
};

// src/errors.ts
var ComputeError = class extends Error {
  constructor(code, message, place = {}) {
    super(message);
    this.code = code;
    this.place = place;
    this.name = "ComputeError";
  }
};

// src/function-port.ts
var FUNCTION_CALLS_PORT = Symbol.for("@kubohiroya/turbowarp-named-functions/function-calls/v1");
var CALL_BLOCKS_PORT = Symbol.for("@kubohiroya/turbowarp-named-functions/call-blocks/v1");

// src/ir.ts
var isInteger = (type) => type === "i32" || type === "u32";
var MATH_FUNCTIONS = [
  "abs",
  "floor",
  "ceiling",
  "sqrt",
  "round",
  "sin",
  "cos",
  "tan",
  "asin",
  "acos",
  "atan",
  "ln",
  "log",
  "e ^",
  "10 ^"
];
function typeOf(expression) {
  switch (expression.op) {
    case "param":
    case "local":
    case "call":
    case "convert":
    case "bits":
      return expression.type;
    case "true":
    case "false":
    case "lt":
    case "gt":
    case "equals":
    case "and":
    case "or":
    case "not":
      return "bool";
    case "outer":
      return "num";
    case "checked":
      return typeOf(expression.value);
    default:
      return expression.type ?? "num";
  }
}

// src/scratch-math.ts
var fit = {
  num: (value) => value,
  f32: Math.fround,
  i32: (value) => value | 0,
  u32: (value) => value >>> 0
};
function bitOperation(name, type, left, right) {
  switch (name) {
    case "and":
      return fit[type](left & right);
    case "or":
      return fit[type](left | right);
    case "xor":
      return fit[type](left ^ right);
    case "left":
      return fit[type](left << right);
    case "right":
      return type === "i32" ? left >> right : left >>> right;
  }
}

// src/lower.ts
var ARITHMETIC = {
  operator_add: "add",
  operator_subtract: "subtract",
  operator_multiply: "multiply",
  operator_divide: "divide",
  operator_mod: "mod"
};
var COMPARISON = { operator_lt: "lt", operator_gt: "gt", operator_equals: "equals" };
var LITERALS = /* @__PURE__ */ new Set(["math_number", "math_integer", "math_whole_number", "math_positive_number", "math_angle", "text"]);
var LOCAL = {
  set: "lmsTempVars2_setThreadVariable",
  change: "lmsTempVars2_changeThreadVariable",
  get: "lmsTempVars2_getThreadVariable"
};
var CONVERT = `${extensionConfig.id}_convertNumber`;
var BITS = `${extensionConfig.id}_bitwise`;
var BIT_OPERATIONS = { AND: "and", OR: "or", XOR: "xor", "<<": "left", ">>": "right" };
var NUMBER_TYPES = { i32: "i32", u32: "u32", f32: "f32", f64: "num" };
var FORMATS = {
  integer: { int32: "i32", uint32: "u32" },
  number: { float: "f32", double: "f64" }
};
var MAX_BLOCKS = 5e3;
var MAX_DEPTH = 200;
var NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/iu;
function formatOf(rule, what) {
  if (rule?.format === void 0) return void 0;
  const formats = FORMATS[String(rule.type)] ?? {};
  const found = Object.hasOwn(formats, String(rule.format)) ? formats[String(rule.format)] : void 0;
  if (found) return found;
  throw new ComputeError("NOT_CONVERTIBLE", `${what} has the format ${JSON.stringify(rule.format)}, but an integer can only be int32 or uint32, and a number float or double.`);
}
function parametersOf(source) {
  const properties = source.parameters.properties ?? {};
  return Object.entries(properties).map(([name, rule]) => {
    const type = rule?.type;
    if (type === "boolean") return { name, type: "bool" };
    if (type === "number" || type === "integer") return { name, type: NUMBER_TYPES[formatOf(rule, `Argument ${name} of ${source.name}`) ?? "f64"] };
    throw new ComputeError("NOT_CONVERTIBLE", `Argument ${name} of ${source.name} must be a number or a boolean.`);
  });
}
function ruleOf(source, name) {
  return String(source.parameters.properties[name]?.type);
}
function lowerFunction(source, project) {
  const shared = { project, functions: [], known: /* @__PURE__ */ new Map(), outer: [], double: false, count: 0 };
  const body = new Lowering(source, shared).run();
  return { program: { version: 2, ...body, functions: shared.functions, outer: shared.outer.length, ...shared.double ? { double: true } : {} }, outer: shared.outer };
}
var Lowering = class _Lowering {
  constructor(source, shared) {
    this.source = source;
    this.shared = shared;
    this.locals = /* @__PURE__ */ new Map();
    this.params = parametersOf(source);
    const returned = formatOf(source.returns, `The result of ${source.name}`);
    this.promised = returned && NUMBER_TYPES[returned];
    const rules = Object.values(source.parameters.properties ?? {});
    if (returned === "f64" || rules.some((rule) => rule?.format === "double")) shared.double = true;
    this.blocks = shared.project.blocksOf(source.targetId);
    this.port = shared.project.port;
  }
  run() {
    const key = keyOf(this.source);
    this.shared.known.set(key, "converting");
    const hat = this.blocks[this.source.blockId];
    if (!hat) throw new ComputeError("NOT_CONVERTIBLE", `The script of ${this.source.name} is gone.`);
    const { statements, returns } = this.stack(hat.next, /* @__PURE__ */ new Set(), 0);
    if (!returns || this.result === void 0) {
      this.fail(hat, "Not every way through the function ends in a return block");
    }
    const returned = this.source.returns?.type;
    if (returned !== void 0 && (this.result === "bool" ? returned !== "boolean" : returned !== "number" && returned !== "integer")) {
      throw new ComputeError("NOT_CONVERTIBLE", `${this.source.name} is defined to return ${JSON.stringify(returned)}, but its blocks return a ${this.result === "bool" ? "boolean" : "number"}.`);
    }
    return {
      params: this.params,
      locals: [...this.locals.values()].map(({ type }) => type),
      result: this.result,
      body: statements
    };
  }
  fail(block, reason) {
    throw new ComputeError("NOT_CONVERTIBLE", `${reason} (block ${block.id}, ${block.opcode}).`, { blockId: block.id });
  }
  stack(first, before, depth) {
    const statements = [];
    let assigned = new Set(before);
    for (let id = first; id; ) {
      const block = this.enter(id, depth);
      const bool = (input) => this.condition(block, input, assigned, depth);
      if (block.opcode === LOCAL.set || block.opcode === LOCAL.change) {
        const name = this.literal(block, "VAR");
        const change = block.opcode === LOCAL.change;
        const added = this.input(block, change ? "NUM" : "STRING", assigned, depth);
        const known = this.locals.get(name)?.type;
        let value = change ? asNumber(added) : added;
        if (known && known !== "bool" && typeOf(value) !== "bool") value = this.bring(block, value, known, `The thread variable ${name}`);
        const { index, type } = this.local(block, name, typeOf(value));
        if (change) value = { op: "add", ...typed(type), left: { op: "local", index, type }, right: value };
        statements.push({ op: "set", index, value });
        assigned.add(name);
      } else if (block.opcode === "control_if" || block.opcode === "control_if_else") {
        const condition = bool("CONDITION");
        const then = this.stack(block.inputs?.SUBSTACK?.block, assigned, depth + 1);
        const otherwise = this.stack(
          block.opcode === "control_if" ? null : block.inputs?.SUBSTACK2?.block,
          assigned,
          depth + 1
        );
        statements.push({ op: "if", condition, then: then.statements, otherwise: otherwise.statements });
        if (then.returns && otherwise.returns) return { statements, assigned, returns: true };
        if (then.returns) assigned = otherwise.assigned;
        else if (otherwise.returns) assigned = then.assigned;
        else assigned = new Set([...then.assigned].filter((name) => otherwise.assigned.has(name)));
      } else if (block.opcode === "control_repeat_until") {
        const condition = bool("CONDITION");
        statements.push({ op: "until", condition, body: this.stack(block.inputs?.SUBSTACK?.block, assigned, depth + 1).statements });
      } else if (block.opcode === "control_repeat") {
        const counted = asNumber(this.input(block, "TIMES", assigned, depth));
        const times = typeOf(counted) === "num" ? counted : { op: "convert", type: "num", value: counted };
        statements.push({ op: "repeat", times, body: this.stack(block.inputs?.SUBSTACK?.block, assigned, depth + 1).statements });
      } else if (block.opcode === this.port.returnOpcode) {
        let value = this.input(block, "VALUE", assigned, depth);
        const wanted = this.promised ?? this.result;
        if (wanted && wanted !== "bool" && typeOf(value) !== "bool") value = this.bring(block, value, wanted, `The result of ${this.source.name}`);
        const type = typeOf(value);
        if (this.result !== void 0 && this.result !== type) {
          this.fail(block, "The function returns a number in one place and a boolean in another");
        }
        this.result = type;
        statements.push({ op: "return", value });
        return { statements, assigned, returns: true };
      } else {
        this.fail(block, "This block cannot be converted");
      }
      id = block.next;
    }
    return { statements, assigned, returns: false };
  }
  expression(id, assigned, depth) {
    const block = this.enter(id, depth);
    const { opcode } = block;
    const number = (input) => asNumber(this.input(block, input, assigned, depth + 1));
    const argument = this.port.argumentName(block, this.blocks);
    if (argument !== void 0) {
      const index = this.params.findIndex(({ name }) => name === argument);
      const param = this.params[index];
      if (!param) this.fail(block, `The function has no argument ${argument}`);
      return { op: "param", index, type: param.type };
    }
    if (LITERALS.has(opcode)) {
      const text = String(Object.values(block.fields ?? {})[0]?.value ?? "").trim();
      if (text === "" && opcode !== "text") return { op: "const", value: 0 };
      if (!NUMBER.test(text) || !Number.isFinite(Number(text))) this.fail(block, `${JSON.stringify(text)} is not a number`);
      return { op: "const", value: Number(text) };
    }
    if (opcode === "data_variable") return this.variable(block);
    if (opcode === this.shared.project.callOpcode) return this.call(block, assigned, depth);
    if (opcode === LOCAL.get) {
      const name = this.literal(block, "VAR");
      const local = this.locals.get(name);
      if (!local || !assigned.has(name)) this.fail(block, `The thread variable ${name} may be read before it is set`);
      return { op: "local", ...local };
    }
    if (Object.hasOwn(ARITHMETIC, opcode)) {
      const op = ARITHMETIC[opcode];
      const { type, left, right } = this.pair(block, number("NUM1"), number("NUM2"));
      if (op === "divide" && isInteger(type)) return { op, left: into(left, "num"), right: into(right, "num") };
      return { op, ...typed(type), left, right };
    }
    if (Object.hasOwn(COMPARISON, opcode)) {
      const { left, right } = this.pair(block, number("OPERAND1"), number("OPERAND2"));
      return { op: COMPARISON[opcode], left, right };
    }
    const bool = (input) => this.condition(block, input, assigned, depth + 1);
    switch (opcode) {
      case "operator_round":
        return this.math(block, "round", number("NUM"));
      case "operator_mathop": {
        const name = String(block.fields?.OPERATOR?.value);
        if (!MATH_FUNCTIONS.includes(name)) this.fail(block, `Unknown operation ${name}`);
        return this.math(block, name, number("NUM"));
      }
      case "operator_and":
        return { op: "and", left: bool("OPERAND1"), right: bool("OPERAND2") };
      case "operator_or":
        return { op: "or", left: bool("OPERAND1"), right: bool("OPERAND2") };
      case "operator_not":
        return { op: "not", value: bool("OPERAND") };
      case CONVERT: {
        const name = this.choice(block, "TYPE", NUMBER_TYPES);
        if (name === "f64") this.shared.double = true;
        return into(number("VALUE"), NUMBER_TYPES[name]);
      }
      case BITS: {
        const type = this.choice(block, "TYPE", { i32: 0, u32: 0 });
        return {
          op: "bits",
          name: BIT_OPERATIONS[this.choice(block, "OPERATION", BIT_OPERATIONS)],
          type,
          left: into(number("A"), type),
          right: into(number("B"), type)
        };
      }
      default:
        return this.fail(block, "This block cannot be converted");
    }
  }
  input(block, name, assigned, depth) {
    const id = block.inputs?.[name]?.block;
    if (!id) this.fail(block, `${name} is empty`);
    return this.expression(id, assigned, depth + 1);
  }
  choice(block, name, choices) {
    const value = String(block.fields?.[name]?.value);
    if (!Object.hasOwn(choices, value)) this.fail(block, `Unknown choice ${value}`);
    return value;
  }
  /** Rounding leaves an integer as it is; the other functions give fractions. */
  math(block, name, value) {
    const type = typeOf(value);
    if (isInteger(type)) {
      if (["floor", "ceiling", "round"].includes(name) || name === "abs" && type === "u32") return value;
      if (name !== "abs") this.fail(block, `${name} does not take ${NAMES[type]}; convert it to f32 or f64 first`);
    }
    return { op: "math", name, ...typed(type), value };
  }
  /** Gives both sides one type. Only typed numbers and booleans follow the other side. */
  pair(block, left, right) {
    const types = [typeOf(left), typeOf(right)];
    if (types[0] === types[1]) return { type: types[0], left, right };
    if (follows(left)) return { type: types[1], left: this.bring(block, left, types[1], "The other side"), right };
    if (follows(right)) return { type: types[0], left, right: this.bring(block, right, types[0], "The other side") };
    return this.fail(block, `${NAMES[types[0]]} and ${NAMES[types[1]]} cannot be mixed; convert one of them first`);
  }
  bring(block, value, type, what) {
    if (typeOf(value) === type) return value;
    if (!follows(value)) this.fail(block, `${what} is ${NAMES[type]}, but the value is ${NAMES[typeOf(value)]}; convert it first`);
    if (value.op === "const" && (isInteger(type) ? fit[type](value.value) !== value.value : !Number.isFinite(fit[type](value.value)))) {
      this.fail(block, `${what} is ${NAMES[type]}, which cannot hold ${value.value}`);
    }
    return into(value, type);
  }
  variable(block) {
    const { id, value } = block.fields?.VARIABLE ?? {};
    if (typeof id !== "string") this.fail(block, "The variable is missing");
    const { targetId } = this.source;
    const { outer } = this.shared;
    const found = outer.findIndex((other) => other.id === id && other.targetId === targetId);
    return { op: "outer", index: found >= 0 ? found : outer.push({ targetId, id, name: String(value) }) - 1 };
  }
  /** The block carries the name of the function and which input holds which argument. */
  call(block, assigned, depth) {
    const saved = block.mutation?.blockInfo?.namedFunction;
    if (typeof saved?.name !== "string" || !Array.isArray(saved.parameters)) this.fail(block, "The function to call is missing");
    const source = this.port.resolve(saved.name, this.source.targetId);
    if (!source) this.fail(block, `There is no function ${saved.name} here`);
    const inputs = new Map(saved.parameters.map(({ input, name }) => [name, input]));
    const { shared } = this;
    const key = keyOf(source);
    if (shared.known.get(key) === "converting") this.fail(block, `${source.name} calls itself`);
    let index = shared.known.get(key);
    if (index === void 0) {
      const body = new _Lowering(source, shared).run();
      index = shared.functions.push(body) - 1;
      shared.known.set(key, index);
    }
    const { params, result } = shared.functions[index];
    if (inputs.size !== params.length || params.some(({ name }) => !inputs.has(name))) {
      this.fail(block, `The arguments of ${source.name} have changed since this block was made`);
    }
    const args = params.map(({ name, type }) => {
      const input = inputs.get(name);
      if (type === "bool") return this.condition(block, input, assigned, depth);
      const given = this.input(block, input, assigned, depth);
      if (typeOf(given) === "bool") this.fail(block, `Argument ${name} of ${source.name} must be a number`);
      const value = this.bring(block, given, type, `Argument ${name} of ${source.name}`);
      if (isInteger(type)) return value;
      return { op: "checked", whole: ruleOf(source, name) === "integer", value };
    });
    const called = { op: "call", index, type: result, args };
    return source.returns?.type === "integer" && !isInteger(result) ? { op: "checked", whole: true, value: called } : called;
  }
  /** An empty slot for a condition counts as false. */
  condition(block, name, assigned, depth) {
    if (!block.inputs?.[name]?.block) return { op: "false" };
    const value = this.input(block, name, assigned, depth);
    if (typeOf(value) !== "bool") this.fail(block, `${name} must be a boolean`);
    return value;
  }
  literal(block, name) {
    const text = this.blocks[block.inputs?.[name]?.block ?? ""];
    if (text?.opcode !== "text") this.fail(block, `${name} must be typed text`);
    return String(text.fields?.TEXT?.value ?? "");
  }
  local(block, name, type) {
    const known = this.locals.get(name);
    if (known && known.type !== type) this.fail(block, `The thread variable ${name} holds both ${known.type === "bool" || type === "bool" ? "numbers and booleans" : `${NAMES[known.type]} and ${NAMES[type]}`}`);
    const local = known ?? { index: this.locals.size, type };
    this.locals.set(name, local);
    return local;
  }
  enter(id, depth) {
    const block = this.blocks[id];
    if (!block) throw new ComputeError("NOT_CONVERTIBLE", `Block ${id} is missing.`, { blockId: id });
    if (++this.shared.count > MAX_BLOCKS || depth > MAX_DEPTH) this.fail(block, "The function is too large");
    return block;
  }
};
var keyOf = ({ targetId, blockId }) => JSON.stringify([targetId, blockId]);
var NAMES = { num: "a number without a type", f32: "f32", i32: "i32", u32: "u32" };
var typed = (type) => type === "num" ? {} : { type };
var follows = (value) => (value.op === "const" || value.op === "number") && value.type === void 0;
function into(value, type) {
  if (typeOf(value) === type) return value;
  if (value.op === "const") return { op: "const", value: fit[type](value.value), ...typed(type) };
  if (value.op === "number") return { op: "number", value: value.value, ...typed(type) };
  return { op: "convert", type, value };
}
function asNumber(value) {
  return typeOf(value) === "bool" ? { op: "number", value } : value;
}

// src/input.ts
var MAX_ITEMS = 1e5;
var invalid = (message, item) => new ComputeError("INVALID_INPUT", message, item === void 0 ? {} : { item });
function parse(value, what) {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    throw invalid(`${what} must be JSON.`);
  }
}
function bindArguments(source, params, text, counted) {
  const values = parse(text, "The arguments");
  if (typeof values !== "object" || values === null || Array.isArray(values)) throw invalid("The arguments must be a JSON object.");
  const given = values;
  for (const name of Object.keys(given)) {
    if (!params.some((param) => param.name === name)) throw invalid(`${source.name} has no argument ${name}.`);
  }
  const ruled = ({ name, type }) => ({ rule: ruleOf(source, name), type });
  const args = [];
  const free = params.filter(({ name }) => !Object.hasOwn(given, name));
  if (free.length < 1 || free.length > 2) {
    throw invalid(`Leave out one or two arguments of ${source.name} for the item and its number; ${free.length} are left out.`);
  }
  const numbered = counted ? free[0] : free[1];
  if (numbered && numbered.type === "bool") throw invalid(`Argument ${numbered.name} receives a number.`);
  const bindings = params.map((param) => {
    if (param === free[0]) return "item";
    if (param === free[1]) return "index";
    return { arg: args.push(toNumber(given[param.name], ruled(param), `Argument ${param.name}`)) - 1 };
  });
  return { bindings, args, itemRule: ruled(free[0]) };
}
function readItems(value, rule) {
  const list = parse(value, "The items");
  if (!Array.isArray(list)) throw invalid("The items must be a JSON array.");
  limit(list.length);
  return { items: Float64Array.from(list, (item, index) => toNumber(item, rule, `Item ${index} (from 0)`, index)) };
}
function readCount(value) {
  if (!Number.isInteger(value) || value < 0) throw invalid("The count must be a whole number, 0 or more.");
  limit(value);
  return { count: value };
}
function limit(count) {
  if (count > MAX_ITEMS) throw new ComputeError("LIMIT", `${count} items are more than the ${MAX_ITEMS} a task can take.`);
}
function toNumber(value, { rule, type }, what, item) {
  if (rule === "boolean") {
    if (typeof value !== "boolean") throw invalid(`${what} must be true or false.`, item);
    return value ? 1 : 0;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) throw invalid(`${what} must be a number.`, item);
  if (rule === "integer" && !Number.isInteger(value)) throw invalid(`${what} must be a whole number.`, item);
  if (type === "bool") return value;
  const fitting = fit[type](value);
  if (isInteger(type) ? fitting !== value : !Number.isFinite(fitting)) throw invalid(`${what} is ${value}, which does not fit into ${type}.`, item);
  return fitting;
}

// src/japanese-labels.ts
var japaneseLabels = {
  startItems: "\u8A08\u7B97\u3092\u958B\u59CB \u95A2\u6570 [FUNCTION] \u3092 [ITEMS] \u306E\u5404\u9805\u76EE\u306B \u5F15\u6570 [ARGS] \u5B9F\u884C\u5148 [ENGINE] \u7D42\u308F\u3063\u305F\u3089 [THEN] \u3092\u547C\u3076",
  startCount: "\u8A08\u7B97\u3092\u958B\u59CB \u95A2\u6570 [FUNCTION] \u3092 0 \u304B\u3089 [COUNT] \u500B\u306E\u756A\u53F7\u306B \u5F15\u6570 [ARGS] \u5B9F\u884C\u5148 [ENGINE] \u7D42\u308F\u3063\u305F\u3089 [THEN] \u3092\u547C\u3076",
  promiseItems: "\u8A08\u7B97\u3092\u958B\u59CB \u95A2\u6570 [FUNCTION] \u3092 [ITEMS] \u306E\u5404\u9805\u76EE\u306B \u5F15\u6570 [ARGS] \u5B9F\u884C\u5148 [ENGINE]",
  promiseCount: "\u8A08\u7B97\u3092\u958B\u59CB \u95A2\u6570 [FUNCTION] \u3092 0 \u304B\u3089 [COUNT] \u500B\u306E\u756A\u53F7\u306B \u5F15\u6570 [ARGS] \u5B9F\u884C\u5148 [ENGINE]",
  lastTask: "\u6700\u5F8C\u306B\u958B\u59CB\u3057\u305F\u8A08\u7B97",
  taskInfo: "\u8A08\u7B97 [TASK] \u306E [INFO]",
  cancelTask: "\u8A08\u7B97 [TASK] \u3092\u53D6\u308A\u6D88\u3059",
  convertNumber: "[VALUE] \u3092 [TYPE] \u306B\u5909\u63DB",
  bitwise: "[A] [OPERATION] [B]\uFF08[TYPE]\uFF09",
  canConvert: "\u95A2\u6570 [FUNCTION] \u306F\u5909\u63DB\u3067\u304D\u308B\uFF1F",
  lastError: "\u8A08\u7B97\u306E\u6700\u5F8C\u306E\u30A8\u30E9\u30FC"
};
var japaneseMenuTexts = {
  auto: "\u81EA\u52D5",
  state: "\u72B6\u614B",
  progress: "\u9032\u307F\uFF08%\uFF09",
  engine: "\u5B9F\u884C\u5148",
  time: "\u6642\u9593\uFF08\u30DF\u30EA\u79D2\uFF09",
  error: "\u30A8\u30E9\u30FC"
};
function isJapanese(translate) {
  const language = translate.language;
  return typeof language === "string" && /^ja\b/iu.test(language);
}

// node_modules/.pnpm/comlink@4.4.2/node_modules/comlink/dist/esm/comlink.mjs
var proxyMarker = Symbol("Comlink.proxy");
var createEndpoint = Symbol("Comlink.endpoint");
var releaseProxy = Symbol("Comlink.releaseProxy");
var finalizer = Symbol("Comlink.finalizer");
var throwMarker = Symbol("Comlink.thrown");
var isObject = (val) => typeof val === "object" && val !== null || typeof val === "function";
var proxyTransferHandler = {
  canHandle: (val) => isObject(val) && val[proxyMarker],
  serialize(obj) {
    const { port1, port2 } = new MessageChannel();
    expose(obj, port1);
    return [port2, [port2]];
  },
  deserialize(port) {
    port.start();
    return wrap(port);
  }
};
var throwTransferHandler = {
  canHandle: (value) => isObject(value) && throwMarker in value,
  serialize({ value }) {
    let serialized;
    if (value instanceof Error) {
      serialized = {
        isError: true,
        value: {
          message: value.message,
          name: value.name,
          stack: value.stack
        }
      };
    } else {
      serialized = { isError: false, value };
    }
    return [serialized, []];
  },
  deserialize(serialized) {
    if (serialized.isError) {
      throw Object.assign(new Error(serialized.value.message), serialized.value);
    }
    throw serialized.value;
  }
};
var transferHandlers = /* @__PURE__ */ new Map([
  ["proxy", proxyTransferHandler],
  ["throw", throwTransferHandler]
]);
function isAllowedOrigin(allowedOrigins, origin) {
  for (const allowedOrigin of allowedOrigins) {
    if (origin === allowedOrigin || allowedOrigin === "*") {
      return true;
    }
    if (allowedOrigin instanceof RegExp && allowedOrigin.test(origin)) {
      return true;
    }
  }
  return false;
}
function expose(obj, ep = globalThis, allowedOrigins = ["*"]) {
  ep.addEventListener("message", function callback(ev) {
    if (!ev || !ev.data) {
      return;
    }
    if (!isAllowedOrigin(allowedOrigins, ev.origin)) {
      console.warn(`Invalid origin '${ev.origin}' for comlink proxy`);
      return;
    }
    const { id, type, path } = Object.assign({ path: [] }, ev.data);
    const argumentList = (ev.data.argumentList || []).map(fromWireValue);
    let returnValue;
    try {
      const parent = path.slice(0, -1).reduce((obj2, prop) => obj2[prop], obj);
      const rawValue = path.reduce((obj2, prop) => obj2[prop], obj);
      switch (type) {
        case "GET":
          {
            returnValue = rawValue;
          }
          break;
        case "SET":
          {
            parent[path.slice(-1)[0]] = fromWireValue(ev.data.value);
            returnValue = true;
          }
          break;
        case "APPLY":
          {
            returnValue = rawValue.apply(parent, argumentList);
          }
          break;
        case "CONSTRUCT":
          {
            const value = new rawValue(...argumentList);
            returnValue = proxy(value);
          }
          break;
        case "ENDPOINT":
          {
            const { port1, port2 } = new MessageChannel();
            expose(obj, port2);
            returnValue = transfer(port1, [port1]);
          }
          break;
        case "RELEASE":
          {
            returnValue = void 0;
          }
          break;
        default:
          return;
      }
    } catch (value) {
      returnValue = { value, [throwMarker]: 0 };
    }
    Promise.resolve(returnValue).catch((value) => {
      return { value, [throwMarker]: 0 };
    }).then((returnValue2) => {
      const [wireValue, transferables] = toWireValue(returnValue2);
      ep.postMessage(Object.assign(Object.assign({}, wireValue), { id }), transferables);
      if (type === "RELEASE") {
        ep.removeEventListener("message", callback);
        closeEndPoint(ep);
        if (finalizer in obj && typeof obj[finalizer] === "function") {
          obj[finalizer]();
        }
      }
    }).catch((error) => {
      const [wireValue, transferables] = toWireValue({
        value: new TypeError("Unserializable return value"),
        [throwMarker]: 0
      });
      ep.postMessage(Object.assign(Object.assign({}, wireValue), { id }), transferables);
    });
  });
  if (ep.start) {
    ep.start();
  }
}
function isMessagePort(endpoint) {
  return endpoint.constructor.name === "MessagePort";
}
function closeEndPoint(endpoint) {
  if (isMessagePort(endpoint))
    endpoint.close();
}
function wrap(ep, target) {
  const pendingListeners = /* @__PURE__ */ new Map();
  ep.addEventListener("message", function handleMessage(ev) {
    const { data } = ev;
    if (!data || !data.id) {
      return;
    }
    const resolver = pendingListeners.get(data.id);
    if (!resolver) {
      return;
    }
    try {
      resolver(data);
    } finally {
      pendingListeners.delete(data.id);
    }
  });
  return createProxy(ep, pendingListeners, [], target);
}
function throwIfProxyReleased(isReleased) {
  if (isReleased) {
    throw new Error("Proxy has been released and is not useable");
  }
}
function releaseEndpoint(ep) {
  return requestResponseMessage(ep, /* @__PURE__ */ new Map(), {
    type: "RELEASE"
  }).then(() => {
    closeEndPoint(ep);
  });
}
var proxyCounter = /* @__PURE__ */ new WeakMap();
var proxyFinalizers = "FinalizationRegistry" in globalThis && new FinalizationRegistry((ep) => {
  const newCount = (proxyCounter.get(ep) || 0) - 1;
  proxyCounter.set(ep, newCount);
  if (newCount === 0) {
    releaseEndpoint(ep);
  }
});
function registerProxy(proxy2, ep) {
  const newCount = (proxyCounter.get(ep) || 0) + 1;
  proxyCounter.set(ep, newCount);
  if (proxyFinalizers) {
    proxyFinalizers.register(proxy2, ep, proxy2);
  }
}
function unregisterProxy(proxy2) {
  if (proxyFinalizers) {
    proxyFinalizers.unregister(proxy2);
  }
}
function createProxy(ep, pendingListeners, path = [], target = function() {
}) {
  let isProxyReleased = false;
  const proxy2 = new Proxy(target, {
    get(_target, prop) {
      throwIfProxyReleased(isProxyReleased);
      if (prop === releaseProxy) {
        return () => {
          unregisterProxy(proxy2);
          releaseEndpoint(ep);
          pendingListeners.clear();
          isProxyReleased = true;
        };
      }
      if (prop === "then") {
        if (path.length === 0) {
          return { then: () => proxy2 };
        }
        const r = requestResponseMessage(ep, pendingListeners, {
          type: "GET",
          path: path.map((p) => p.toString())
        }).then(fromWireValue);
        return r.then.bind(r);
      }
      return createProxy(ep, pendingListeners, [...path, prop]);
    },
    set(_target, prop, rawValue) {
      throwIfProxyReleased(isProxyReleased);
      const [value, transferables] = toWireValue(rawValue);
      return requestResponseMessage(ep, pendingListeners, {
        type: "SET",
        path: [...path, prop].map((p) => p.toString()),
        value
      }, transferables).then(fromWireValue);
    },
    apply(_target, _thisArg, rawArgumentList) {
      throwIfProxyReleased(isProxyReleased);
      const last = path[path.length - 1];
      if (last === createEndpoint) {
        return requestResponseMessage(ep, pendingListeners, {
          type: "ENDPOINT"
        }).then(fromWireValue);
      }
      if (last === "bind") {
        return createProxy(ep, pendingListeners, path.slice(0, -1));
      }
      const [argumentList, transferables] = processArguments(rawArgumentList);
      return requestResponseMessage(ep, pendingListeners, {
        type: "APPLY",
        path: path.map((p) => p.toString()),
        argumentList
      }, transferables).then(fromWireValue);
    },
    construct(_target, rawArgumentList) {
      throwIfProxyReleased(isProxyReleased);
      const [argumentList, transferables] = processArguments(rawArgumentList);
      return requestResponseMessage(ep, pendingListeners, {
        type: "CONSTRUCT",
        path: path.map((p) => p.toString()),
        argumentList
      }, transferables).then(fromWireValue);
    }
  });
  registerProxy(proxy2, ep);
  return proxy2;
}
function myFlat(arr) {
  return Array.prototype.concat.apply([], arr);
}
function processArguments(argumentList) {
  const processed = argumentList.map(toWireValue);
  return [processed.map((v) => v[0]), myFlat(processed.map((v) => v[1]))];
}
var transferCache = /* @__PURE__ */ new WeakMap();
function transfer(obj, transfers) {
  transferCache.set(obj, transfers);
  return obj;
}
function proxy(obj) {
  return Object.assign(obj, { [proxyMarker]: true });
}
function toWireValue(value) {
  for (const [name, handler] of transferHandlers) {
    if (handler.canHandle(value)) {
      const [serializedValue, transferables] = handler.serialize(value);
      return [
        {
          type: "HANDLER",
          name,
          value: serializedValue
        },
        transferables
      ];
    }
  }
  return [
    {
      type: "RAW",
      value
    },
    transferCache.get(value) || []
  ];
}
function fromWireValue(value) {
  switch (value.type) {
    case "HANDLER":
      return transferHandlers.get(value.name).deserialize(value.value);
    case "RAW":
      return value.value;
  }
}
function requestResponseMessage(ep, pendingListeners, msg, transfers) {
  return new Promise((resolve) => {
    const id = generateUUID();
    pendingListeners.set(id, resolve);
    if (ep.start) {
      ep.start();
    }
    ep.postMessage(Object.assign({ id }, msg), transfers);
  });
}
function generateUUID() {
  return new Array(4).fill(0).map(() => Math.floor(Math.random() * Number.MAX_SAFE_INTEGER).toString(16)).join("-");
}

// src/engine-wgsl.ts
var MAX_ROUNDS = 1e5;
var HELPERS = `
var<private> failed: u32;
var<private> rounds: u32;
fn stop(why: u32) { if (failed == 0u) { failed = why; } }
fn ok(x: f32) -> f32 { if ((bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u) { stop(1u); } return x; }
fn whole(x: f32) -> f32 { if (floor(ok(x)) != x) { stop(1u); } return x; }
fn tired() -> bool { rounds += 1u; if (rounds > ${MAX_ROUNDS}u) { stop(2u); } return failed != 0u; }
// A constant that went through a function is no constant any more, so sums of them are not worked out early.
fn k(x: f32) -> f32 { return x; }
fn ki(x: i32) -> i32 { return x; }
fn ku(x: u32) -> u32 { return x; }
fn lt(a: f32, b: f32) -> bool { return ok(a) < ok(b); }
fn gt(a: f32, b: f32) -> bool { return ok(a) > ok(b); }
fn equals(a: f32, b: f32) -> bool { return ok(a) == ok(b); }
// A quotient may be a little off, which matters before rounding down. If a whole one fits, it is the right one.
fn divide(a: f32, b: f32) -> f32 {
  if (ok(b) == 0f) { stop(1u); return 0f; }
  let q = a / b;
  let near = round(q);
  return select(q, near, near * b == a);
}
fn modulo(a: f32, b: f32) -> f32 {
  var rest = ok(a) - b * floor(divide(a, b));
  if (b > 0f) {
    if (rest < 0f) { rest += b; }
    if (rest >= b) { rest -= b; }
  } else {
    if (rest > 0f) { rest += b; }
    if (rest <= b) { rest -= b; }
  }
  return rest;
}
fn moduloi(a: i32, b: i32) -> i32 {
  if (b == 0) { stop(1u); return 0; }
  let rest = a % b;
  return select(rest, rest + b, rest != 0 && (rest ^ b) < 0);
}
fn modulou(a: u32, b: u32) -> u32 { if (b == 0u) { stop(1u); return 0u; } return a % b; }
// Cuts off the fraction and wraps around. A number this large is a multiple of 256, so nothing is rounded.
fn integer(x: f32) -> i32 {
  let cut = trunc(ok(x));
  if (abs(cut) < 2147483648f) { return i32(cut); }
  return bitcast<i32>(u32(cut - floor(cut * 2.3283064365386963e-10f) * 4294967296f));
}
fn halves(x: f32) -> f32 { let low = floor(ok(x)); return select(low, low + 1f, x - low >= 0.5f); }
fn root(x: f32) -> f32 { if (ok(x) < 0f) { stop(1u); return 0f; } return sqrt(x); }
fn ln(x: f32) -> f32 { if (ok(x) <= 0f) { stop(1u); return 0f; } return log(x); }
// Sine of x degrees and some quarter turns, exact at every quarter.
fn wave(x: f32, quarters: f32) -> f32 {
  let q = round(ok(x) / 90f);
  let rest = (x - q * 90f) * 0.017453292f;
  let turn = q + quarters - 4f * floor((q + quarters) * 0.25f);
  let size = select(sin(rest), cos(rest), turn == 1f || turn == 3f);
  return select(size, -size, turn >= 2f);
}
fn unit(x: f32) -> f32 { if (abs(ok(x)) > 1f) { stop(1u); return 0f; } return x; }
`;

// src/manager.ts
var DEFAULT_TIMEOUT_MS = 3e4;
var RANGES_PER_WORKER = 4;
var GPU_RANGE = 16384;
var MAX_KERNELS = 64;
var TaskManager = class {
  constructor(options) {
    this.options = options;
    this.tasks = /* @__PURE__ */ new Map();
    this.slots = /* @__PURE__ */ new Set();
    this.kernelIds = /* @__PURE__ */ new Map();
    this.nextId = 1;
    const cores = globalThis.navigator?.hardwareConcurrency ?? 2;
    this.size = { cpu: Math.max(1, options.workers ?? Math.min(4, cores - 1)), gpu: 1 };
    this.now = options.now ?? (() => performance.now());
  }
  get pendingTasks() {
    return this.tasks.size;
  }
  get liveWorkers() {
    return this.slots.size;
  }
  submit(request, callbacks) {
    const max = this.options.maxTasks ?? 16;
    if (this.tasks.size >= max) throw new ComputeError("QUEUE_FULL", `${max} tasks are waiting already.`);
    const total = "items" in request.input ? request.input.items.length : request.input.count;
    const lane = request.engine === "webgpu" ? "gpu" : "cpu";
    const task = {
      id: this.nextId++,
      request,
      lane,
      kernelId: this.kernelId(request),
      callbacks,
      total,
      values: new Float64Array(total),
      waiting: ranges(total, lane === "gpu" ? Math.ceil(total / GPU_RANGE) : this.size.cpu * RANGES_PER_WORKER),
      done: 0,
      submitted: this.now(),
      workMs: 0,
      engine: void 0,
      timer: void 0
    };
    this.tasks.set(task.id, task);
    if (total === 0) this.settle(task);
    else this.pump();
    return {
      id: task.id,
      cancel: (reason = "The task was cancelled.") => this.settle(task, new ComputeError("CANCELLED", reason))
    };
  }
  cancelAll(reason) {
    const tasks = [...this.tasks.values()];
    for (const task of tasks) task.waiting = [];
    for (const task of tasks) this.settle(task, new ComputeError("CANCELLED", reason));
  }
  /** Cancels everything and ends every Worker. The manager can still be used and then starts new ones. */
  release(reason = "The task manager was released.") {
    this.cancelAll(reason);
    for (const slot of [...this.slots]) this.end(slot, new Error(reason));
  }
  kernelId({ kernel, engine }) {
    const key = JSON.stringify([engine, kernel]);
    const id = this.kernelIds.get(key) ?? `k${this.kernelIds.size + 1}`;
    this.kernelIds.set(key, id);
    return id;
  }
  slotsOf(lane) {
    return [...this.slots].filter((slot) => slot.lane === lane);
  }
  /** Gives waiting ranges to free Workers. */
  pump() {
    for (; ; ) {
      let task, fewest = Infinity;
      for (const candidate of this.tasks.values()) {
        const slots = this.slotsOf(candidate.lane);
        const held = slots.filter((slot2) => slot2.task === candidate).length;
        const free = slots.length < this.size[candidate.lane] || slots.some((slot2) => !slot2.task);
        if (candidate.waiting.length > 0 && free && held < fewest) [task, fewest] = [candidate, held];
      }
      if (!task) return;
      let slot = this.slotsOf(task.lane).find((candidate) => !candidate.task);
      if (!slot) {
        try {
          slot = this.start(task.lane);
        } catch (error) {
          this.settle(task, new ComputeError("UNAVAILABLE", `A Worker cannot be started here: ${messageOf(error)}`));
          continue;
        }
      }
      this.tasks.delete(task.id);
      this.tasks.set(task.id, task);
      void this.run(slot, task, task.waiting.shift());
    }
  }
  start(lane) {
    const worker = this.options.createWorker();
    const slot = {
      lane,
      worker,
      api: wrap(worker),
      kernels: /* @__PURE__ */ new Set(),
      task: void 0,
      proven: false,
      idle: void 0,
      fail: void 0
    };
    const lost = (event) => {
      const detail = event.message;
      this.end(slot, slot.proven ? new ComputeError("WORKER_LOST", `The Worker stopped${detail ? `: ${detail}` : "."}`) : new ComputeError("UNAVAILABLE", `A Worker cannot run here${detail ? `: ${detail}` : "."}`));
    };
    worker.addEventListener("error", lost);
    worker.addEventListener("messageerror", lost);
    this.slots.add(slot);
    return slot;
  }
  async run(slot, task, { start, count }) {
    clearTimeout(slot.idle);
    slot.task = task;
    const { kernel, engine, input, args, outer = [], timeoutMs = DEFAULT_TIMEOUT_MS } = task.request;
    if (task.timer === void 0) {
      task.timer = setTimeout(() => this.settle(
        task,
        new ComputeError("TIMEOUT", `The task did not finish within ${timeoutMs / 1e3} seconds.`)
      ), timeoutMs);
      guard(() => task.callbacks.onStarted?.());
    }
    try {
      const failed = new Promise((_, reject) => {
        slot.fail = reject;
      });
      const known = slot.kernels.has(task.kernelId);
      slot.kernels.add(task.kernelId);
      const response = await Promise.race([failed, slot.api.run({
        id: task.kernelId,
        ...known ? {} : { prepare: { kernel, engine } },
        range: { start, count, args, outer, ..."items" in input ? { items: input.items.slice(start, start + count) } : {} }
      })]);
      slot.proven = true;
      this.free(slot);
      this.accept(task, start, response);
    } catch (error) {
      this.free(slot);
      if (this.slots.has(slot)) this.end(slot);
      this.settle(task, error instanceof ComputeError ? error : new ComputeError("UNAVAILABLE", messageOf(error)));
    }
    this.pump();
  }
  accept(task, start, response) {
    if (!this.tasks.has(task.id)) return;
    task.engine = response.engine;
    task.workMs += response.ms;
    if ("failed" in response) {
      this.settle(task, new ComputeError(response.failed, response.message));
      return;
    }
    if ("fault" in response) {
      if (response.why === "rounds") {
        this.settle(task, new ComputeError(
          "LIMIT",
          `Item ${response.fault} (from 0) repeats more than ${MAX_ROUNDS} times, which is too long for WebGPU.`,
          { item: response.fault }
        ));
        return;
      }
      this.settle(task, new ComputeError(
        "NUMERIC",
        `Item ${response.fault} (from 0) gives a value that is not a finite number, or compares one.`,
        { item: response.fault }
      ));
      return;
    }
    task.values.set(response.values, start);
    task.done += response.values.length;
    guard(() => task.callbacks.onProgress?.(task.done, task.total));
    if (task.done === task.total) this.settle(task);
  }
  settle(task, error) {
    if (!this.tasks.delete(task.id)) return;
    clearTimeout(task.timer);
    task.waiting = [];
    for (const slot of [...this.slots]) if (slot.task === task) this.end(slot, error ?? new Error("Settled"));
    const stats = {
      totalMs: this.now() - task.submitted,
      workMs: task.workMs,
      ...task.engine ? { engine: task.engine } : {}
    };
    const outcome = !error ? { state: "done", values: task.values, stats } : { state: error.code === "CANCELLED" ? "cancelled" : "failed", error, stats };
    queueMicrotask(() => guard(() => task.callbacks.onSettled(outcome)));
    this.pump();
  }
  free(slot) {
    slot.task = void 0;
    slot.fail = void 0;
    if (!this.slots.has(slot)) return;
    if (slot.kernels.size >= MAX_KERNELS) this.end(slot);
    else slot.idle = setTimeout(() => this.end(slot), this.options.idleMs ?? 3e4);
  }
  end(slot, error) {
    if (!this.slots.delete(slot)) return;
    clearTimeout(slot.idle);
    slot.worker.terminate();
    slot.api[releaseProxy]();
    slot.fail?.(error ?? new Error("Ended"));
  }
};
function ranges(total, parts) {
  const count = Math.min(total, parts);
  const edge = (index) => Math.floor(index * total / count);
  return Array.from({ length: count }, (_, index) => ({ start: edge(index), count: edge(index + 1) - edge(index) }));
}
function guard(callback) {
  try {
    callback();
  } catch (error) {
    console.error(error);
  }
}
function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

// src/worker-source.ts
var worker_source_default = '"use strict";(()=>{var je=Symbol("Comlink.proxy"),$t=Symbol("Comlink.endpoint"),Rt=Symbol("Comlink.releaseProxy"),Ae=Symbol("Comlink.finalizer"),oe=Symbol("Comlink.thrown"),ze=e=>typeof e=="object"&&e!==null||typeof e=="function",Mt={canHandle:e=>ze(e)&&e[je],serialize(e){let{port1:t,port2:r}=new MessageChannel;return ie(e,t),[r,[r]]},deserialize(e){return e.start(),Pt(e)}},Tt={canHandle:e=>ze(e)&&oe in e,serialize({value:e}){let t;return e instanceof Error?t={isError:!0,value:{message:e.message,name:e.name,stack:e.stack}}:t={isError:!1,value:e},[t,[]]},deserialize(e){throw e.isError?Object.assign(new Error(e.value.message),e.value):e.value}},He=new Map([["proxy",Mt],["throw",Tt]]);function Ct(e,t){for(let r of e)if(t===r||r==="*"||r instanceof RegExp&&r.test(t))return!0;return!1}function ie(e,t=globalThis,r=["*"]){t.addEventListener("message",function l(a){if(!a||!a.data)return;if(!Ct(r,a.origin)){console.warn(`Invalid origin \'${a.origin}\' for comlink proxy`);return}let{id:c,type:n,path:u}=Object.assign({path:[]},a.data),o=(a.data.argumentList||[]).map(V),b;try{let m=u.slice(0,-1).reduce((y,i)=>y[i],e),d=u.reduce((y,i)=>y[i],e);switch(n){case"GET":b=d;break;case"SET":m[u.slice(-1)[0]]=V(a.data.value),b=!0;break;case"APPLY":b=d.apply(m,o);break;case"CONSTRUCT":{let y=new d(...o);b=Ft(y)}break;case"ENDPOINT":{let{port1:y,port2:i}=new MessageChannel;ie(e,i),b=Re(y,[y])}break;case"RELEASE":b=void 0;break;default:return}}catch(m){b={value:m,[oe]:0}}Promise.resolve(b).catch(m=>({value:m,[oe]:0})).then(m=>{let[d,y]=ue(m);t.postMessage(Object.assign(Object.assign({},d),{id:c}),y),n==="RELEASE"&&(t.removeEventListener("message",l),Ke(t),Ae in e&&typeof e[Ae]=="function"&&e[Ae]())}).catch(m=>{let[d,y]=ue({value:new TypeError("Unserializable return value"),[oe]:0});t.postMessage(Object.assign(Object.assign({},d),{id:c}),y)})}),t.start&&t.start()}function kt(e){return e.constructor.name==="MessagePort"}function Ke(e){kt(e)&&e.close()}function Pt(e,t){let r=new Map;return e.addEventListener("message",function(a){let{data:c}=a;if(!c||!c.id)return;let n=r.get(c.id);if(n)try{n(c)}finally{r.delete(c.id)}}),$e(e,r,[],t)}function ne(e){if(e)throw new Error("Proxy has been released and is not useable")}function Ye(e){return j(e,new Map,{type:"RELEASE"}).then(()=>{Ke(e)})}var ae=new WeakMap,se="FinalizationRegistry"in globalThis&&new FinalizationRegistry(e=>{let t=(ae.get(e)||0)-1;ae.set(e,t),t===0&&Ye(e)});function St(e,t){let r=(ae.get(t)||0)+1;ae.set(t,r),se&&se.register(e,t,e)}function vt(e){se&&se.unregister(e)}function $e(e,t,r=[],l=function(){}){let a=!1,c=new Proxy(l,{get(n,u){if(ne(a),u===Rt)return()=>{vt(c),Ye(e),t.clear(),a=!0};if(u==="then"){if(r.length===0)return{then:()=>c};let o=j(e,t,{type:"GET",path:r.map(b=>b.toString())}).then(V);return o.then.bind(o)}return $e(e,t,[...r,u])},set(n,u,o){ne(a);let[b,m]=ue(o);return j(e,t,{type:"SET",path:[...r,u].map(d=>d.toString()),value:b},m).then(V)},apply(n,u,o){ne(a);let b=r[r.length-1];if(b===$t)return j(e,t,{type:"ENDPOINT"}).then(V);if(b==="bind")return $e(e,t,r.slice(0,-1));let[m,d]=De(o);return j(e,t,{type:"APPLY",path:r.map(y=>y.toString()),argumentList:m},d).then(V)},construct(n,u){ne(a);let[o,b]=De(u);return j(e,t,{type:"CONSTRUCT",path:r.map(m=>m.toString()),argumentList:o},b).then(V)}});return St(c,e),c}function It(e){return Array.prototype.concat.apply([],e)}function De(e){let t=e.map(ue);return[t.map(r=>r[0]),It(t.map(r=>r[1]))]}var Ze=new WeakMap;function Re(e,t){return Ze.set(e,t),e}function Ft(e){return Object.assign(e,{[je]:!0})}function ue(e){for(let[t,r]of He)if(r.canHandle(e)){let[l,a]=r.serialize(e);return[{type:"HANDLER",name:t,value:l},a]}return[{type:"RAW",value:e},Ze.get(e)||[]]}function V(e){switch(e.type){case"HANDLER":return He.get(e.name).deserialize(e.value);case"RAW":return e.value}}function j(e,t,r,l){return new Promise(a=>{let c=Ot();t.set(c,a),e.start&&e.start(),e.postMessage(Object.assign({id:c},r),l)})}function Ot(){return new Array(4).fill(0).map(()=>Math.floor(Math.random()*Number.MAX_SAFE_INTEGER).toString(16)).join("-")}var T=e=>e==="i32"||e==="u32";function $(e){switch(e.op){case"param":case"local":case"call":case"convert":case"bits":return e.type;case"true":case"false":case"lt":case"gt":case"equals":case"and":case"or":case"not":return"bool";case"outer":return"num";case"checked":return $(e.value);default:return e.type??"num"}}var _t=1e5,Me=64,Ut=`\nvar<private> failed: u32;\nvar<private> rounds: u32;\nfn stop(why: u32) { if (failed == 0u) { failed = why; } }\nfn ok(x: f32) -> f32 { if ((bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u) { stop(1u); } return x; }\nfn whole(x: f32) -> f32 { if (floor(ok(x)) != x) { stop(1u); } return x; }\nfn tired() -> bool { rounds += 1u; if (rounds > ${_t}u) { stop(2u); } return failed != 0u; }\n// A constant that went through a function is no constant any more, so sums of them are not worked out early.\nfn k(x: f32) -> f32 { return x; }\nfn ki(x: i32) -> i32 { return x; }\nfn ku(x: u32) -> u32 { return x; }\nfn lt(a: f32, b: f32) -> bool { return ok(a) < ok(b); }\nfn gt(a: f32, b: f32) -> bool { return ok(a) > ok(b); }\nfn equals(a: f32, b: f32) -> bool { return ok(a) == ok(b); }\n// A quotient may be a little off, which matters before rounding down. If a whole one fits, it is the right one.\nfn divide(a: f32, b: f32) -> f32 {\n  if (ok(b) == 0f) { stop(1u); return 0f; }\n  let q = a / b;\n  let near = round(q);\n  return select(q, near, near * b == a);\n}\nfn modulo(a: f32, b: f32) -> f32 {\n  var rest = ok(a) - b * floor(divide(a, b));\n  if (b > 0f) {\n    if (rest < 0f) { rest += b; }\n    if (rest >= b) { rest -= b; }\n  } else {\n    if (rest > 0f) { rest += b; }\n    if (rest <= b) { rest -= b; }\n  }\n  return rest;\n}\nfn moduloi(a: i32, b: i32) -> i32 {\n  if (b == 0) { stop(1u); return 0; }\n  let rest = a % b;\n  return select(rest, rest + b, rest != 0 && (rest ^ b) < 0);\n}\nfn modulou(a: u32, b: u32) -> u32 { if (b == 0u) { stop(1u); return 0u; } return a % b; }\n// Cuts off the fraction and wraps around. A number this large is a multiple of 256, so nothing is rounded.\nfn integer(x: f32) -> i32 {\n  let cut = trunc(ok(x));\n  if (abs(cut) < 2147483648f) { return i32(cut); }\n  return bitcast<i32>(u32(cut - floor(cut * 2.3283064365386963e-10f) * 4294967296f));\n}\nfn halves(x: f32) -> f32 { let low = floor(ok(x)); return select(low, low + 1f, x - low >= 0.5f); }\nfn root(x: f32) -> f32 { if (ok(x) < 0f) { stop(1u); return 0f; } return sqrt(x); }\nfn ln(x: f32) -> f32 { if (ok(x) <= 0f) { stop(1u); return 0f; } return log(x); }\n// Sine of x degrees and some quarter turns, exact at every quarter.\nfn wave(x: f32, quarters: f32) -> f32 {\n  let q = round(ok(x) / 90f);\n  let rest = (x - q * 90f) * 0.017453292f;\n  let turn = q + quarters - 4f * floor((q + quarters) * 0.25f);\n  let size = select(sin(rest), cos(rest), turn == 1f || turn == 3f);\n  return select(size, -size, turn >= 2f);\n}\nfn unit(x: f32) -> f32 { if (abs(ok(x)) > 1f) { stop(1u); return 0f; } return x; }\n`,Nt={abs:e=>`abs(${e})`,floor:e=>`floor(ok(${e}))`,ceiling:e=>`ceil(ok(${e}))`,round:e=>`halves(${e})`,sqrt:e=>`root(${e})`,sin:e=>`wave(${e}, 0f)`,cos:e=>`wave(${e}, 1f)`,tan:e=>`divide(wave(${e}, 0f), wave(${e}, 1f))`,asin:e=>`(asin(unit(${e})) * 57.29578f)`,acos:e=>`(acos(unit(${e})) * 57.29578f)`,atan:e=>`(atan(ok(${e})) * 57.29578f)`,ln:e=>`ln(${e})`,log:e=>`(ln(${e}) * 0.4342945f)`,"e ^":e=>`ok(exp(ok(${e})))`,"10 ^":e=>`ok(pow(10f, ok(${e})))`},Bt={lt:"<",gt:">",equals:"=="},Gt={and:"&",or:"|",xor:"^"},Lt={add:"+",subtract:"-",multiply:"*"},O=e=>e==="num"?"f32":e,qt=e=>`${O(e)}()`;function Xe({program:e,bindings:t}){let r=t.filter(a=>typeof a=="object").length,l=t.map((a,c)=>{let n=e.params[c].type;if(a==="index")return`${O(n)}(span.start + id.x)`;let u=a==="item"?"items[id.x]":`args[${a.arg}]`;return n==="bool"?`(${u} != 0u)`:`bitcast<${O(n)}>(${u})`});return`struct Span { start: u32, count: u32 }\n@group(0) @binding(0) var<uniform> span: Span;\n@group(0) @binding(1) var<storage, read> args: array<u32>;\n@group(0) @binding(2) var<storage, read> items: array<u32>;\n@group(0) @binding(3) var<storage, read_write> results: array<u32>;\n@group(0) @binding(4) var<storage, read_write> faults: array<atomic<u32>, 2>;\n${Ut}\n${e.functions.map((a,c)=>Qe(`f${c}`,a,r)).join(`\n`)}\n${Qe("kernel",e,r)}\n@compute @workgroup_size(${Me})\nfn main(@builtin(global_invocation_id) id: vec3<u32>) {\n  if (id.x >= span.count) { return; }\n  let result = kernel(${l.join(", ")});\n  results[id.x] = ${e.result==="bool"?"u32(result)":"bitcast<u32>(result)"};\n  if (failed != 0u) { atomicMin(&faults[failed - 1u], id.x); }\n}\n`}function Qe(e,{params:t,locals:r,result:l,body:a},c){let n=0,u=i=>["num","f32"].includes($(i))?`ok(${o(i)})`:o(i);function o(i){switch(i.op){case"const":return T($(i))?`${i.type==="i32"?"ki(i32":"ku(u32"}(${i.value}))`:`k(${Vt(i.value)})`;case"true":case"false":return i.op;case"param":return`p${i.index}`;case"local":return`v${i.index}`;case"outer":return`bitcast<f32>(args[${c+i.index}])`;case"number":return`${O($(i))}(${o(i.value)})`;case"convert":return b(i.value,i.type);case"bits":return m(i);case"checked":return`${i.whole?"whole":"ok"}(${o(i.value)})`;case"call":return`f${i.index}(${i.args.map(o).join(", ")})`;case"not":return`!(${o(i.value)})`;case"and":return`(${o(i.left)} & ${o(i.right)})`;case"or":return`(${o(i.left)} | ${o(i.right)})`;case"add":case"subtract":case"multiply":return`(${o(i.left)} ${Lt[i.op]} ${o(i.right)})`;case"divide":return`divide(${o(i.left)}, ${o(i.right)})`;case"mod":return`modulo${$(i)==="i32"?"i":$(i)==="u32"?"u":""}(${o(i.left)}, ${o(i.right)})`;case"math":return T($(i))?`abs(${o(i.value)})`:Nt[i.name](o(i.value));case"lt":case"gt":case"equals":return T($(i.left))?`(${o(i.left)} ${Bt[i.op]} ${o(i.right)})`:`${i.op}(${o(i.left)}, ${o(i.right)})`}}function b(i,w){let A=$(i),R=o(i);return O(A)===O(w)?R:w==="num"||w==="f32"?`f32(${R})`:T(A)?`bitcast<${w}>(${R})`:w==="i32"?`integer(${R})`:`bitcast<u32>(integer(${R}))`}function m({name:i,type:w,left:A,right:R}){if(i==="left"||i==="right"){let h=w==="i32"?`bitcast<u32>(${o(R)})`:o(R);return`(${o(A)} ${i==="left"?"<<":">>"} (${h} & 31u))`}return`(${o(A)} ${Gt[i]} ${o(R)})`}let d=i=>i.map(y).join(`\n`);function y(i){switch(i.op){case"set":return`v${i.index} = ${o(i.value)};`;case"if":return`if (${o(i.condition)}) {\n${d(i.then)}\n} else {\n${d(i.otherwise)}\n}`;case"until":return`loop {\nif (${o(i.condition)}) { break; }\nif (tired()) { break; }\n${d(i.body)}\n}`;case"repeat":{let w=`r${n++}`;return`var ${w} = ok(${o(i.times)});\nloop {\nif (${w} < 0.5f) { break; }\nif (tired()) { break; }\n${w} -= 1f;\n${d(i.body)}\n}`}case"return":return`return ${u(i.value)};`}}return`fn ${e}(${t.map(({type:i},w)=>`p${w}: ${O(i)}`).join(", ")}) -> ${O(l)} {\n${r.map((i,w)=>`var v${w}: ${O(i)};`).join(`\n`)}\n${d(a)}\nreturn ${qt(l)};\n}`}var Vt=e=>`${Math.fround(e)}f`;var I=class extends Error{constructor(r,l){super(l);this.code=r}},ce=4294967295,fe=8,le;function Wt(){return le??(le=Dt().then(e=>(e.lost.then(()=>{le=void 0}),e),e=>{throw le=void 0,e})),le}async function Dt(){let t=await globalThis.navigator?.gpu?.requestAdapter({powerPreference:"high-performance"});if(!t)throw new I("UNAVAILABLE","WebGPU cannot be used here.");try{return await t.requestDevice()}catch(r){throw new I("UNAVAILABLE",`WebGPU cannot be used here: ${Te(r)}`)}}function et(e){let t=Xe(e),r;return async l=>{if(l.count===0)return{values:new Float64Array(0)};let a=await Wt();try{return r?.device!==a&&(r=await jt(a,t)),await zt(r,e,l)}catch(c){throw await Kt(a)?new I("DEVICE_LOST","The GPU was lost in the middle of the task. Starting it again may work."):c instanceof I?c:new I("UNAVAILABLE",`WebGPU failed: ${Te(c)}`)}}}async function jt(e,t){let r=e.createBindGroupLayout({entries:["uniform","read-only-storage","read-only-storage","storage","storage"].map((a,c)=>({binding:c,visibility:GPUShaderStage.COMPUTE,buffer:{type:a}}))}),l=e.createShaderModule({code:t});try{let a=await e.createComputePipelineAsync({layout:e.createPipelineLayout({bindGroupLayouts:[r]}),compute:{module:l,entryPoint:"main"}});return{device:e,layout:r,pipeline:a}}catch(a){let{messages:c}=await l.getCompilationInfo(),n=c.find(({type:u})=>u==="error");throw new I("COMPILE",`The GPU does not take the function: ${n?.message??Te(a)}`)}}async function zt({device:e,layout:t,pipeline:r},l,{start:a,count:c,items:n,args:u,outer:o}){let b=[],m=(A,R)=>{let h=typeof R=="number"?R:Math.max(4,R.byteLength),g=e.createBuffer({size:h,usage:A|GPUBufferUsage.COPY_DST});return b.push(g),typeof R!="number"&&e.queue.writeBuffer(g,0,R),g},{STORAGE:d,UNIFORM:y,COPY_SRC:i,MAP_READ:w}=GPUBufferUsage;try{e.pushErrorScope("validation"),e.pushErrorScope("out-of-memory");let{program:{params:A,result:R},bindings:h}=l,g=A[h.indexOf("item")]?.type,E=g?Je(n??Array.from({length:c},(v,Z)=>a+Z),()=>g):new Uint32Array(0),B=A.filter((v,Z)=>typeof h[Z]=="object").map(({type:v})=>v),q=m(d|i,c*4),s=m(d|i,Uint32Array.of(ce,ce)),x=m(w,fe+c*4),P=[m(y,Uint32Array.of(a,c)),m(d,Je([...u,...o],v=>B[v]??"num")),m(d,E),q,s],te=e.createCommandEncoder(),re=te.beginComputePass();re.setPipeline(r),re.setBindGroup(0,e.createBindGroup({layout:t,entries:P.map((v,Z)=>({binding:Z,resource:{buffer:v}}))})),re.dispatchWorkgroups(Math.ceil(c/Me)),re.end(),te.copyBufferToBuffer(s,0,x,0,fe),te.copyBufferToBuffer(q,0,x,fe,c*4),e.queue.submit([te.finish()]);let[Et,...At]=await Promise.all([x.mapAsync(GPUMapMode.READ).then(()=>{},v=>v),e.popErrorScope(),e.popErrorScope()]),Ve=At.find(v=>v)??Et;if(Ve)throw new Error(Ve.message);let We=x.getMappedRange(),[we,Ee]=new Uint32Array(We,0,2);return we!==ce||Ee!==ce?{fault:a+Math.min(we,Ee),why:we<Ee?"number":"rounds"}:{values:Float64Array.from(new Ht[R](We,fe,c))}}finally{for(let A of b)A.destroy()}}var Ht={num:Float32Array,f32:Float32Array,i32:Int32Array,u32:Uint32Array,bool:Uint32Array};function Je(e,t){let r=new Uint32Array(e.length),l={num:new Float32Array(r.buffer),i32:new Int32Array(r.buffer),u32:r};for(let a=0;a<e.length;a++){let c=t(a);l[c==="f32"?"num":c==="bool"?"u32":c][a]=e[a]}return r}function Kt(e){return Promise.race([e.lost.then(()=>!0),new Promise(t=>{setTimeout(()=>t(!1),100)})])}var Te=e=>e instanceof Error?e.message:String(e);function z(e,t){let r=e%t;return r/t<0?r+t:r}var Ce=e=>Math.PI*e/180,ke=e=>Math.round(e*1e10)/1e10,pe={abs:Math.abs,floor:Math.floor,ceiling:Math.ceil,sqrt:Math.sqrt,round:Math.round,sin:e=>ke(Math.sin(Ce(e))),cos:e=>ke(Math.cos(Ce(e))),tan:e=>{let t=e%360;return t===90||t===-270?1/0:t===-90||t===270?-1/0:ke(Math.tan(Ce(t)))},asin:e=>Math.asin(e)*180/Math.PI,acos:e=>Math.acos(e)*180/Math.PI,atan:e=>Math.atan(e)*180/Math.PI,ln:Math.log,log:e=>Math.log(e)/Math.LN10,"e ^":Math.exp,"10 ^":e=>Math.pow(10,e)},F={num:e=>e,f32:Math.fround,i32:e=>e|0,u32:e=>e>>>0};function tt(e,t,r,l){switch(e){case"and":return F[t](r&l);case"or":return F[t](r|l);case"xor":return F[t](r^l);case"left":return F[t](r<<l);case"right":return t==="i32"?r>>l:r>>>l}}function nt({program:e,bindings:t}){let r={outer:[],functions:[]};for(let c of e.functions)r.functions.push(rt(c,r));let l=rt(e,r),a=[];return({start:c,count:n,items:u,args:o,outer:b})=>{let m=new Float64Array(n);r.outer=b;for(let d=0;d<n;d++){t.forEach((y,i)=>{a[i]=y==="index"?c+d:y==="item"?u?u[d]:c+d:o[y.arg]});try{m[d]=l(a)}catch(y){if(y===me)return{fault:c+d,why:"number"};throw y}}return{values:m}}}var me=Symbol("A number that cannot be used"),M=e=>e!==e?0:e;function Se(e){if(e!==e)throw me;return e}function ot(e){if(!Number.isFinite(e))throw me;return e}function Yt(e){if(!Number.isInteger(e))throw me;return e}function rt({params:e,locals:t,body:r},l){let a=new Float64Array(e.length+t.length),c=Q(r,e.length,l);return n=>(a.set(n),a.fill(0,e.length),ot(c(a)))}function Q(e,t,r){let l=e.map(a=>Zt(a,t,r));return a=>{for(let c of l){let n=c(a);if(n!==void 0)return n}}}function Zt(e,t,r){let l=a=>at(a,t,r);switch(e.op){case"set":{let a=l(e.value),c=t+e.index;return n=>{n[c]=a(n)}}case"if":{let a=l(e.condition),c=Q(e.then,t,r),n=Q(e.otherwise,t,r);return u=>a(u)?c(u):n(u)}case"until":{let a=l(e.condition),c=Q(e.body,t,r);return n=>{for(;!a(n);){let u=c(n);if(u!==void 0)return u}}}case"repeat":{let a=l(e.times),c=Q(e.body,t,r);return n=>{for(let u=M(a(n));u>=.5;u--){let o=c(n);if(o!==void 0)return o}}}case"return":return l(e.value)}}function at(e,t,r){let l=n=>at(n,t,r);switch(e.op){case"const":{let{value:n}=e;return()=>n}case"true":return()=>1;case"false":return()=>0;case"param":{let{index:n}=e;return u=>u[n]}case"local":{let n=t+e.index;return u=>u[n]}case"number":return l(e.value);case"convert":{let n=l(e.value),u=F[e.type];return o=>u(n(o))}case"outer":{let{index:n}=e;return()=>r.outer[n]}case"checked":{let n=l(e.value);return e.whole?u=>Yt(n(u)):u=>ot(n(u))}case"call":{let n=r.functions[e.index],u=e.args.map(l);return o=>n(u.map(b=>b(o)))}case"not":{let n=l(e.value);return u=>n(u)^1}case"math":{let n=l(e.value),u=pe[e.name],o=F[e.type??"num"];return b=>o(u(M(n(b))))}}let a=l(e.left),c=l(e.right);if(e.op==="bits"){let{name:n,type:u}=e;return o=>tt(n,u,a(o),c(o))}if("type"in e&&e.type){let n=F[e.type],u=T(e.type);switch(e.op){case"add":return o=>n(M(a(o))+M(c(o)));case"subtract":return o=>n(M(a(o))-M(c(o)));case"multiply":return u?o=>n(Math.imul(a(o),c(o))):o=>n(M(a(o))*M(c(o)));case"divide":return o=>n(M(a(o))/M(c(o)));case"mod":return u?o=>n(Se(z(a(o),c(o)))):o=>n(z(M(a(o)),M(c(o))))}}switch(e.op){case"add":return n=>M(a(n))+M(c(n));case"subtract":return n=>M(a(n))-M(c(n));case"multiply":return n=>M(a(n))*M(c(n));case"divide":return n=>M(a(n))/M(c(n));case"mod":return n=>z(M(a(n)),M(c(n)));case"lt":return n=>Pe(a(n),c(n),(u,o)=>u<o);case"gt":return n=>Pe(a(n),c(n),(u,o)=>u>o);case"equals":return n=>Pe(a(n),c(n),(u,o)=>u===o);case"and":return n=>a(n)&c(n);case"or":return n=>a(n)|c(n)}}function Pe(e,t,r){return Se(e),Se(t),r(e,t)?1:0}var k=124,mt=125,U=127,S=64,p=32,L=33,G=34,ee=16,C=11,Qt=15,H=0,Fe=2,Oe=3,W=4,st=5,_e=12,Ue=13,X=27,N=65,ut=69,Xt=78,Le=106,Ne=113,Be=114,yt=97,ye=98,bt=99,Jt=100,it=102,qe=160,de=161,er=166,he=183,ve={abs:153,ceiling:155,floor:156,sqrt:159},tr={add:qe,subtract:de,multiply:162,divide:163},ct={lt:bt,gt:Jt,equals:yt},rr=187,nr=182,or=91,ft=92,lt={abs:139,ceiling:141,floor:142,sqrt:145},pt={add:146,subtract:147,multiply:148,divide:149},ar=71,Ge=72,dt=107,gt=115,sr=111,ur=112,ir={add:Le,subtract:dt,multiply:108},cr={i32:{lt:Ge,gt:74,equals:70},u32:{lt:73,gt:75,equals:70}},fr={and:Ne,or:Be,xor:gt,left:116},lr=153,xe=170,pr=171,mr=184,K={num:[],f32:[rr],i32:[he],u32:[mr],bool:[he]},Y={num:[],f32:[nr],i32:[xe],u32:[pr],bool:[xe]},yr=65536;function br({program:e,bindings:t}){let r=[],l=g=>g==="num"?k:g==="f32"?mt:U,a=(g,E,B)=>{let q=r.findIndex(s=>s.name===g);return q>=0?q:r.push({name:g,arity:E,apply:B})-1},c=[...e.functions,e],n=()=>c.map(g=>dr(g,l,a,E=>r.length+E));n();let u=n(),o=r.length+c.length-1,b=t.reduce((g,E)=>typeof E=="object"?Math.max(g,E.arg+1):g,0),m=4+b+e.outer,d=Array.from({length:e.outer},(g,E)=>E),y=[p,1,p,...f(m),he,qe],i=t.flatMap((g,E)=>[...g==="index"?y:g==="item"?[p,2,43,3,0]:[p,...f(4+g.arg)],...Y[e.params[E].type]]),w=(g,E)=>[p,...f(g),N,E,Le,L,...f(g)],A=xt([U],[...d.flatMap(g=>[p,...f(4+b+g),36,...f(1+g)]),Fe,S,Oe,S,p,...f(m),p,0,Xt,Ue,1,p,...f(m),36,0,p,3,...i,ee,...f(o),...K[e.result],57,3,0,...w(2,8),...w(3,8),...w(m,1),_e,0,C,C]),R=[be([k],[k]),be([k,k],[k]),...c.map(({params:g,result:E})=>be(g.map(({type:B})=>l(B)),[l(E)])),be([U,k,U,U,...Array(b+e.outer).fill(k)],[])];return{bytes:new Uint8Array([0,97,115,109,1,0,0,0,...D(1,R),...D(2,r.map(({name:g,arity:E})=>[...J("m"),...J(g),0,E-1])),...D(3,[...c,"map"].map((g,E)=>f(2+E))),...D(5,[[0,1]]),...D(6,[[U,1,N,0,C],...d.map(()=>[k,1,..._(0),C])]),...D(7,[[...J("map"),0,...f(o+1)],[...J("memory"),2,0],[...J("at"),3,0]]),...D(10,[...u,A])]),imports:Object.fromEntries(r.map(({name:g,apply:E})=>[g,E]))}}function dr({params:e,locals:t,body:r},l,a,c){let n=e.length,u=n+t.length,o=u+1,b=u+2,m=u+3,d=u+4,y=u+5,i=0,w=s=>{let x=h(s);return $(s)==="f32"?[...x,G,...f(m),p,...f(m),pt.subtract,...Ie(0),ft,W,S,H,C,p,...f(m)]:$(s)!=="num"?x:[...x,G,...f(u),p,...f(u),de,..._(0),ye,W,S,H,C,p,...f(u)]},A=s=>{let x=h(s);return ge(s)?x:$(s)==="f32"?[...x,L,...f(m),p,...f(m),...Ie(0),p,...f(m),p,...f(m),or,X]:[...x,L,...f(u),p,...f(u),..._(0),p,...f(u),p,...f(u),yt,X]},R=s=>[...A(s),...K[$(s)]];function h(s){switch(s.op){case"const":return s.type==="f32"?Ie(s.value):s.type==="i32"||s.type==="u32"?gr(s.value):_(s.value);case"true":return[N,1];case"false":return[N,0];case"param":return[p,...f(s.index)];case"local":return[p,...f(n+s.index)];case"number":return[...h(s.value),...T($(s))?[]:[he,...Y[$(s)]]];case"convert":return g(s.value,s.type);case"outer":return[35,...f(1+s.index)];case"checked":return[...w(s.value),...s.whole?$(s)==="f32"?[lt.floor,p,...f(m),ft,W,S,H,C,p,...f(m)]:[ve.floor,p,...f(u),ye,W,S,H,C,p,...f(u)]:[]];case"call":return[...s.args.flatMap(h),ee,...f(c(s.index))];case"not":return[...h(s.value),ut];case"and":return[...h(s.left),...h(s.right),Ne];case"or":return[...h(s.left),...h(s.right),Be];case"add":case"subtract":case"multiply":case"divide":return[...A(s.left),...A(s.right),T($(s))&&s.op!=="divide"?ir[s.op]:$(s)==="f32"?pt[s.op]:tr[s.op]];case"mod":{let x=$(s);return x==="u32"?[...h(s.left),...h(s.right),ur]:x==="i32"?[...h(s.left),...h(s.right),G,...f(d),sr,G,...f(y),p,...f(d),Le,p,...f(y),p,...f(y),N,0,ar,p,...f(y),p,...f(d),gt,N,0,Ge,Ne,X]:[...R(s.left),...R(s.right),ee,...f(a("mod",2,z)),...Y[x]]}case"bits":return[...h(s.left),...h(s.right),s.name==="right"?s.type==="i32"?117:118:fr[s.name]];case"math":{let x=$(s);if(T(x))return[N,0,...h(s.value),G,...f(y),dt,p,...f(y),p,...f(y),N,0,Ge,X];let P=(x==="f32"?lt:ve)[s.name];return P!==void 0?[...A(s.value),P]:s.name==="round"?[...R(s.value),G,...f(o),ve.floor,G,...f(b),..._(1),qe,p,...f(b),p,...f(o),p,...f(b),de,..._(.5),it,X,p,...f(o),er,...Y[x]]:[...R(s.value),ee,...f(a(s.name,1,pe[s.name])),...Y[x]]}case"lt":case"gt":case"equals":{let x=$(s.left);if(T(x))return[...h(s.left),...h(s.right),cr[x][s.op]];let P=[...h(s.left),...K[x],...h(s.right),...K[x]];return ge(s.left)&&ge(s.right)?[...P,ct[s.op]]:[...P,L,...f(o),L,...f(u),p,...f(u),p,...f(u),ye,p,...f(o),p,...f(o),ye,Be,W,S,H,C,p,...f(u),p,...f(o),ct[s.op]]}}}function g(s,x){let P=$(s);return T(x)?T(P)?h(s):[...h(s),...K[P],G,...f(u),lr,..._(2**31),bt,W,U,p,...f(u),xe,st,p,...f(u),ee,...f(a("i32",1,F.i32)),xe,C]:P===x?h(s):[...h(s),...K[P],...Y[x]]}let E=s=>s.flatMap(B);function B(s){switch(s.op){case"set":return[...h(s.value),L,...f(n+s.index)];case"if":return[...h(s.condition),W,S,...E(s.then),...s.otherwise.length?[st,...E(s.otherwise)]:[],C];case"until":return[Fe,S,Oe,S,...h(s.condition),Ue,1,...E(s.body),_e,0,C,C];case"repeat":{let x=y+1+i++;return[...A(s.times),L,...f(x),Fe,S,Oe,S,p,...f(x),..._(.5),it,ut,Ue,1,...E(s.body),p,...f(x),..._(1),de,L,...f(x),_e,0,C,C]}case"return":return[...w(s.value),Qt]}}let q=E(r);return xt([...t.map(l),k,k,k,mt,U,U,...Array(i).fill(k)],[...q,H])}function ht(e){let{bytes:t,imports:r}=br(e),{exports:l}=new WebAssembly.Instance(new WebAssembly.Module(t),{m:r}),a=l.memory,c=l.at,n=l.map;return({start:u,count:o,items:b,args:m,outer:d})=>{let y=o*8,i=Math.ceil((y*2-a.buffer.byteLength)/yr);if(i>0&&a.grow(i),e.bindings.includes("item")){let w=new Float64Array(a.buffer,0,o);if(b)w.set(b);else for(let A=0;A<o;A++)w[A]=u+A}try{n(o,u,0,y,...m,...d)}catch(w){if(w instanceof WebAssembly.RuntimeError)return{fault:u+c.value,why:"number"};throw w}return{values:new Float64Array(a.buffer,y,o).slice()}}}function ge(e){return["const","param","number","outer","checked","call"].includes(e.op)?!0:e.op==="convert"?ge(e.value)||T(e.type):T($(e))?!0:e.op==="math"&&["abs","floor","ceiling","round"].includes(e.name)}function f(e){let t=[];do{let r=e&127;e>>>=7,t.push(e?r|128:r)}while(e);return t}var _=e=>[68,...new Uint8Array(new Float64Array([e]).buffer)],Ie=e=>[67,...new Uint8Array(new Float32Array([e]).buffer)];function gr(e){let t=[N];for(e|=0;;){let r=e&127;if(e>>=7,e===(r&64?-1:0))return[...t,r];t.push(r|128)}}var J=e=>{let t=[...e].map(r=>r.charCodeAt(0));return[...f(t.length),...t]},be=(e,t)=>[96,...f(e.length),...e,...f(t.length),...t];function xt(e,t){let r=[...f(e.length),...e.flatMap(l=>[1,l]),...t,C];return[...f(r.length),...r]}function D(e,t){if(t.length===0)return[];let r=[...f(t.length),...t.flat()];return[e,...f(r.length),...r]}function hr(){let e=new Map;return{async run({id:t,prepare:r,range:l}){let a=e.get(t);if(!a){if(!r)throw new Error("The kernel was not sent.");a=xr(r.kernel,r.engine),e.set(t,a)}let c=performance.now(),n;try{n=await a.run(l)}catch(o){if(!(o instanceof I))throw o;n={failed:o.code,message:o.message}}let u={...n,engine:a.engine,ms:performance.now()-c};return"values"in u?Re(u,[u.values.buffer]):u}}}function xr(e,t){if(t==="webgpu")return{engine:"webgpu",run:et(e)};if(t!=="js")try{return{engine:"wasm",run:ht(e)}}catch(r){if(t==="wasm")throw new Error(`WebAssembly cannot be used here: ${String(r)}`)}return{engine:"js",run:nt(e)}}var wt=()=>ie(hr());wt();})();\n/*! Bundled license information:\n\ncomlink/dist/esm/comlink.mjs:\n  (**\n   * @license\n   * Copyright 2019 Google LLC\n   * SPDX-License-Identifier: Apache-2.0\n   *)\n*/\n';

// src/make-worker.ts
function makeWorker() {
  const url = URL.createObjectURL(new Blob([worker_source_default], { type: "text/javascript" }));
  try {
    return new Worker(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// src/single-precision.ts
var LARGEST_WHOLE = 2 ** 24;
var fits = (value) => Number.isInteger(value) ? Math.abs(value) <= LARGEST_WHOLE : Number.isFinite(Math.fround(value));
function checkSinglePrecision(program, input, args, outer, bindings) {
  if (program.double) {
    throw new ComputeError("NOT_CONVERTIBLE", "The function asks for numbers of 64 bits (f64 or the format double), which WebGPU does not have.");
  }
  const plain = (binding) => program.params[bindings.findIndex(binding)]?.type === "num";
  const check = (value, what, item) => {
    if (fits(value)) return;
    throw new ComputeError(
      "INVALID_INPUT",
      `${what} is ${value}. WebGPU works with 32-bit numbers, which hold whole numbers only up to ${LARGEST_WHOLE}.`,
      item === void 0 ? {} : { item }
    );
  };
  args.forEach((value, at) => {
    if (plain((given) => typeof given === "object" && given.arg === at)) check(value, "An argument");
  });
  for (const value of outer) check(value, "A variable");
  if ("items" in input && plain((given) => given === "item")) input.items.forEach((value, index) => check(value, `Item ${index} (from 0)`, index));
  for (const { body } of [...program.functions, program]) {
    JSON.stringify(body, (_, node) => {
      const { op, value, type } = node ?? {};
      if (op === "const" && type === void 0) check(value, "A number in the function");
      return node;
    });
  }
}

// src/extension.ts
var KEPT_TASKS = 100;
var blockDefinitions = block_definitions_default.blocks;
var ComputeExtension = class {
  constructor(scratch, manager) {
    this.scratch = scratch;
    this.tasks = /* @__PURE__ */ new Map();
    this.taskCount = 0;
    this.error = "";
    this.manager = manager ?? new TaskManager({ createWorker: makeWorker });
    this.runtime = scratch.vm?.runtime;
    this.runtime?.on("PROJECT_STOP_ALL", () => this.manager.cancelAll("The project was stopped."));
    this.runtime?.on("RUNTIME_DISPOSED", () => this.manager.release("The project was closed."));
    this.runtime?.on("targetWasRemoved", (target) => {
      for (const task of this.tasks.values()) {
        if (task.targetId === target.id) task.handle?.cancel("The sprite that started the task is gone.");
      }
    });
  }
  getInfo() {
    const japanese = isJapanese(this.scratch.translate);
    const menus = block_definitions_default.menus;
    const menuText = (text) => (japanese ? japaneseMenuTexts[text] : void 0) ?? this.scratch.translate(text);
    return {
      id: extensionConfig.id,
      name: this.scratch.translate(block_definitions_default.extensionName),
      docsURI: extensionConfig.docsURI,
      blockIconURI: extensionConfig.blockIconURI,
      blocks: blockDefinitions.map((block) => ({
        opcode: block.opcode,
        blockType: this.scratch.BlockType[block.blockType],
        text: (japanese ? japaneseLabels[block.opcode] : void 0) ?? this.scratch.translate(block.text),
        arguments: Object.fromEntries(Object.entries(block.arguments).map(([name, { type, ...rest }]) => [name, { type: this.scratch.ArgumentType[type], ...rest }]))
      })),
      menus: Object.fromEntries(Object.entries(menus).map(([name, { acceptReporters, items }]) => [name, {
        acceptReporters,
        items: items.map((item) => {
          const { text, value } = typeof item === "string" ? { text: item, value: item } : item;
          return { text: menuText(text), value };
        })
      }]))
    };
  }
  startItems(args, util) {
    this.startThenCall(args, (rule) => readItems(args.ITEMS, rule), false, util);
  }
  startCount(args, util) {
    this.startThenCall(args, () => readCount(this.scratch.Cast.toNumber(args.COUNT)), true, util);
  }
  promiseItems(args, util) {
    return this.startPromise(args, (rule) => readItems(args.ITEMS, rule), false, util);
  }
  promiseCount(args, util) {
    return this.startPromise(args, () => readCount(this.scratch.Cast.toNumber(args.COUNT)), true, util);
  }
  lastTask() {
    return this.taskCount || "";
  }
  taskInfo({ TASK, INFO }) {
    const task = this.tasks.get(this.scratch.Cast.toNumber(TASK));
    if (!task) return "";
    switch (this.scratch.Cast.toString(INFO)) {
      case "state":
        return task.state;
      case "progress":
        return task.progress;
      case "engine":
        return task.engine;
      case "time":
        return task.ms;
      case "error":
        return task.error;
      default:
        return "";
    }
  }
  cancelTask({ TASK }) {
    this.tasks.get(this.scratch.Cast.toNumber(TASK))?.handle?.cancel();
  }
  canConvert({ FUNCTION }, util) {
    try {
      this.convert(FUNCTION, util.target.id);
      this.error = "";
      return true;
    } catch (error) {
      this.error = describe(error);
      return false;
    }
  }
  convertNumber({ VALUE, TYPE }) {
    return this.into(VALUE, TYPE);
  }
  bitwise({ A, OPERATION, B, TYPE }) {
    const type = this.scratch.Cast.toString(TYPE) === "u32" ? "u32" : "i32";
    const name = BIT_OPERATIONS[this.scratch.Cast.toString(OPERATION)] ?? "and";
    return bitOperation(name, type, this.into(A, type), this.into(B, type));
  }
  /** The same as a converted function does. */
  into(value, type) {
    const name = this.scratch.Cast.toString(type);
    return fit[NUMBER_TYPES[name] ?? "num"](this.scratch.Cast.toNumber(value));
  }
  lastError() {
    return this.error;
  }
  startThenCall(args, input, counted, util) {
    const callee = this.scratch.Cast.toString(args.THEN);
    const targetId = util.target.id;
    void this.start(args, input, counted, targetId, (outcome, task) => {
      if (outcome.state !== "cancelled") this.callBack(callee, targetId, outcome, task);
    });
  }
  startPromise(args, input, counted, util) {
    const port = this.port();
    if (!port) {
      this.error = describe(noPort());
      return "";
    }
    return JSON.stringify(port.adopt(new Promise((resolve, reject) => {
      this.start(args, input, counted, util.target.id, (outcome) => {
        if (outcome.state === "done") resolve(outcome.result);
        else reject(new Error(outcome.error));
      });
    })));
  }
  /** Every start makes a task, also one that cannot run, so that its end is always reported the same way. */
  start(args, input, counted, targetId, settled) {
    const task = { id: ++this.taskCount, targetId, state: "queued", progress: 0, engine: "", ms: 0, error: "" };
    this.tasks.set(task.id, task);
    this.forgetOldTasks();
    const finish = (outcome) => {
      delete task.handle;
      task.state = outcome.state;
      if (outcome.state === "done") task.progress = 100;
      else task.error = outcome.error;
      settled(outcome, task);
    };
    this.error = "";
    try {
      const { source, program, outer: variables } = this.convert(args.FUNCTION, targetId);
      const { bindings, args: values, itemRule } = bindArguments(source, program.params, args.ARGS, counted);
      const engine = readEngine(this.scratch.Cast.toString(args.ENGINE));
      const outer = variables.map((variable) => this.read(variable));
      const items = input(itemRule);
      if (engine === "webgpu") checkSinglePrecision(program, items, values, outer, bindings);
      task.handle = this.manager.submit({ kernel: { program, bindings }, input: items, args: values, outer, engine }, {
        onStarted: () => {
          task.state = "running";
        },
        onProgress: (done, total) => {
          task.progress = Math.floor(done / total * 100);
        },
        onSettled: (outcome) => {
          task.engine = outcome.stats.engine ?? "";
          task.ms = Math.round(outcome.stats.totalMs * 10) / 10;
          finish(outcome.state === "done" ? results(outcome.values, program, source) : { state: outcome.state, error: describe(outcome.error) });
        }
      });
    } catch (error) {
      this.error = describe(error);
      queueMicrotask(() => finish({ state: "failed", error: describe(error) }));
    }
  }
  callBack(callee, targetId, outcome, task) {
    const port = this.port();
    if (!port || !this.runtime?.getTargetById(targetId)) return;
    const all = {
      result: outcome.state === "done" ? outcome.result : [],
      error: outcome.state === "done" ? "" : outcome.error,
      task: task.id
    };
    const declared = port.resolve(callee, targetId)?.parameters.properties ?? {};
    const args = Object.fromEntries(Object.entries(all).filter(([name]) => Object.hasOwn(declared, name)));
    port.call(callee, args, targetId).catch((error) => {
      this.error = `The function to call afterwards failed: ${error instanceof Error ? error.message : String(error)}`;
    });
  }
  convert(name, targetId) {
    const port = this.port();
    if (!port) throw noPort();
    const callee = this.scratch.Cast.toString(name);
    const source = port.resolve(callee, targetId);
    if (!source) throw new ComputeError("INVALID_INPUT", `There is no function ${callee} here.`);
    const calls = this.runtime[CALL_BLOCKS_PORT];
    return { source, ...lowerFunction(source, {
      port,
      callOpcode: calls?.opcode,
      blocksOf: (id) => this.runtime?.getTargetById(id)?.blocks._blocks ?? {}
    }) };
  }
  /** A variable that holds a number, as a number or as typed text. */
  read({ targetId, id, name }) {
    const value = this.runtime?.getTargetById(targetId)?.lookupVariableById(id)?.value;
    const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    if (typeof number !== "number" || !Number.isFinite(number)) {
      throw new ComputeError("INVALID_INPUT", `The variable ${name} must hold a number.`);
    }
    return number;
  }
  port() {
    return this.runtime?.[FUNCTION_CALLS_PORT];
  }
  forgetOldTasks() {
    for (const task of this.tasks.values()) {
      if (this.tasks.size <= KEPT_TASKS) return;
      if (task.state !== "queued" && task.state !== "running") this.tasks.delete(task.id);
    }
  }
};
function results(values, program, source) {
  if (program.result === "bool") return { state: "done", result: Array.from(values, (value) => value === 1) };
  const item = source.returns?.type === "integer" ? values.findIndex((value) => !Number.isInteger(value)) : -1;
  if (item < 0) return { state: "done", result: [...values] };
  return {
    state: "failed",
    error: describe(new ComputeError("NUMERIC", `Item ${item} (from 0) gives ${values[item]}, not a whole number.`, { item }))
  };
}
function readEngine(value) {
  if (value === "auto" || value === "wasm" || value === "js" || value === "webgpu") return value;
  throw new ComputeError("INVALID_INPUT", `There is no engine ${value}.`);
}
var noPort = () => new ComputeError("UNAVAILABLE", "Add TurboWarp-Named-Functions 0.22.0 or newer to the project.");
function describe(error) {
  if (error instanceof ComputeError) return `${error.code}: ${error.message}`;
  return String(error);
}

// src/bundle-module.ts
var bundleModuleMetadata = Object.freeze({
  formatVersion: 1,
  id: extensionConfig.id,
  unsandboxed: extensionConfig.unsandboxed ? "required" : "not-needed"
});
function createExtension(scratch) {
  return new ComputeExtension(scratch);
}
export {
  bundleModuleMetadata,
  createExtension
};
/*! Bundled license information:

comlink/dist/esm/comlink.mjs:
  (**
   * @license
   * Copyright 2019 Google LLC
   * SPDX-License-Identifier: Apache-2.0
   *)
*/
