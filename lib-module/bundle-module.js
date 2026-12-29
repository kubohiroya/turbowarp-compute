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
    default:
      return "num";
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
var MAX_BLOCKS = 5e3;
var MAX_DEPTH = 200;
var NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/iu;
function parametersOf(source) {
  const properties = source.parameters.properties ?? {};
  return Object.entries(properties).map(([name, rule]) => {
    const type = rule?.type;
    if (type === "boolean") return { name, type: "bool" };
    if (type === "number" || type === "integer") return { name, type: "num" };
    throw new ComputeError("NOT_CONVERTIBLE", `Argument ${name} of ${source.name} must be a number or a boolean.`);
  });
}
function ruleOf(source, name) {
  return String(source.parameters.properties[name]?.type);
}
function lowerFunction(source, project) {
  const shared = { project, functions: [], known: /* @__PURE__ */ new Map(), outer: [], count: 0 };
  const body = new Lowering(source, shared).run();
  return { program: { version: 2, ...body, functions: shared.functions, outer: shared.outer.length }, outer: shared.outer };
}
var Lowering = class _Lowering {
  constructor(source, shared) {
    this.source = source;
    this.shared = shared;
    this.locals = /* @__PURE__ */ new Map();
    this.params = parametersOf(source);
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
        const { index, type } = this.local(block, name, change ? "num" : typeOf(added));
        const value = change ? { op: "add", left: { op: "local", index, type }, right: asNumber(added) } : added;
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
        const times = asNumber(this.input(block, "TIMES", assigned, depth));
        statements.push({ op: "repeat", times, body: this.stack(block.inputs?.SUBSTACK?.block, assigned, depth + 1).statements });
      } else if (block.opcode === this.port.returnOpcode) {
        const value = this.input(block, "VALUE", assigned, depth);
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
      return { op: ARITHMETIC[opcode], left: number("NUM1"), right: number("NUM2") };
    }
    if (Object.hasOwn(COMPARISON, opcode)) {
      return { op: COMPARISON[opcode], left: number("OPERAND1"), right: number("OPERAND2") };
    }
    const bool = (input) => this.condition(block, input, assigned, depth + 1);
    switch (opcode) {
      case "operator_round":
        return { op: "math", name: "round", value: number("NUM") };
      case "operator_mathop": {
        const name = String(block.fields?.OPERATOR?.value);
        if (!MATH_FUNCTIONS.includes(name)) this.fail(block, `Unknown operation ${name}`);
        return { op: "math", name, value: number("NUM") };
      }
      case "operator_and":
        return { op: "and", left: bool("OPERAND1"), right: bool("OPERAND2") };
      case "operator_or":
        return { op: "or", left: bool("OPERAND1"), right: bool("OPERAND2") };
      case "operator_not":
        return { op: "not", value: bool("OPERAND") };
      default:
        return this.fail(block, "This block cannot be converted");
    }
  }
  input(block, name, assigned, depth) {
    const id = block.inputs?.[name]?.block;
    if (!id) this.fail(block, `${name} is empty`);
    return this.expression(id, assigned, depth + 1);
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
      const value = this.input(block, input, assigned, depth);
      if (typeOf(value) === "bool") this.fail(block, `Argument ${name} of ${source.name} must be a number`);
      return { op: "checked", whole: ruleOf(source, name) === "integer", value };
    });
    const called = { op: "call", index, type: result, args };
    return source.returns?.type === "integer" ? { op: "checked", whole: true, value: called } : called;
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
    if (known && known.type !== type) this.fail(block, `The thread variable ${name} holds both numbers and booleans`);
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
  const args = [];
  const free = params.filter(({ name }) => !Object.hasOwn(given, name));
  if (free.length < 1 || free.length > 2) {
    throw invalid(`Leave out one or two arguments of ${source.name} for the item and its number; ${free.length} are left out.`);
  }
  const numbered = counted ? free[0] : free[1];
  if (numbered && numbered.type !== "num") throw invalid(`Argument ${numbered.name} receives a number.`);
  const bindings = params.map((param) => {
    if (param === free[0]) return "item";
    if (param === free[1]) return "index";
    return { arg: args.push(toNumber(given[param.name], ruleOf(source, param.name), `Argument ${param.name}`)) - 1 };
  });
  return { bindings, args, itemRule: ruleOf(source, free[0].name) };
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
function toNumber(value, rule, what, item) {
  if (rule === "boolean") {
    if (typeof value !== "boolean") throw invalid(`${what} must be true or false.`, item);
    return value ? 1 : 0;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) throw invalid(`${what} must be a number.`, item);
  if (rule === "integer" && !Number.isInteger(value)) throw invalid(`${what} must be a whole number.`, item);
  return value;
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
fn num(x: bool) -> f32 { return select(0f, 1f, x); }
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
var worker_source_default = '"use strict";(()=>{var Pe=Symbol("Comlink.proxy"),et=Symbol("Comlink.endpoint"),tt=Symbol("Comlink.releaseProxy"),ie=Symbol("Comlink.finalizer"),q=Symbol("Comlink.thrown"),Se=e=>typeof e=="object"&&e!==null||typeof e=="function",rt={canHandle:e=>Se(e)&&e[Pe],serialize(e){let{port1:t,port2:r}=new MessageChannel;return j(e,t),[r,[r]]},deserialize(e){return e.start(),st(e)}},nt={canHandle:e=>Se(e)&&q in e,serialize({value:e}){let t;return e instanceof Error?t={isError:!0,value:{message:e.message,name:e.name,stack:e.stack}}:t={isError:!1,value:e},[t,[]]},deserialize(e){throw e.isError?Object.assign(new Error(e.value.message),e.value):e.value}},Te=new Map([["proxy",rt],["throw",nt]]);function ot(e,t){for(let r of e)if(t===r||r==="*"||r instanceof RegExp&&r.test(t))return!0;return!1}function j(e,t=globalThis,r=["*"]){t.addEventListener("message",function c(a){if(!a||!a.data)return;if(!ot(r,a.origin)){console.warn(`Invalid origin \'${a.origin}\' for comlink proxy`);return}let{id:u,type:n,path:o}=Object.assign({path:[]},a.data),l=(a.data.argumentList||[]).map(S),d;try{let s=o.slice(0,-1).reduce((y,g)=>y[g],e),m=o.reduce((y,g)=>y[g],e);switch(n){case"GET":d=m;break;case"SET":s[o.slice(-1)[0]]=S(a.data.value),d=!0;break;case"APPLY":d=m.apply(s,l);break;case"CONSTRUCT":{let y=new m(...l);d=lt(y)}break;case"ENDPOINT":{let{port1:y,port2:g}=new MessageChannel;j(e,g),d=le(y,[y])}break;case"RELEASE":d=void 0;break;default:return}}catch(s){d={value:s,[q]:0}}Promise.resolve(d).catch(s=>({value:s,[q]:0})).then(s=>{let[m,y]=D(s);t.postMessage(Object.assign(Object.assign({},m),{id:u}),y),n==="RELEASE"&&(t.removeEventListener("message",c),Fe(t),ie in e&&typeof e[ie]=="function"&&e[ie]())}).catch(s=>{let[m,y]=D({value:new TypeError("Unserializable return value"),[q]:0});t.postMessage(Object.assign(Object.assign({},m),{id:u}),y)})}),t.start&&t.start()}function at(e){return e.constructor.name==="MessagePort"}function Fe(e){at(e)&&e.close()}function st(e,t){let r=new Map;return e.addEventListener("message",function(a){let{data:u}=a;if(!u||!u.id)return;let n=r.get(u.id);if(n)try{n(u)}finally{r.delete(u.id)}}),ce(e,r,[],t)}function N(e){if(e)throw new Error("Proxy has been released and is not useable")}function Ie(e){return U(e,new Map,{type:"RELEASE"}).then(()=>{Fe(e)})}var B=new WeakMap,W="FinalizationRegistry"in globalThis&&new FinalizationRegistry(e=>{let t=(B.get(e)||0)-1;B.set(e,t),t===0&&Ie(e)});function ut(e,t){let r=(B.get(t)||0)+1;B.set(t,r),W&&W.register(e,t,e)}function it(e){W&&W.unregister(e)}function ce(e,t,r=[],c=function(){}){let a=!1,u=new Proxy(c,{get(n,o){if(N(a),o===tt)return()=>{it(u),Ie(e),t.clear(),a=!0};if(o==="then"){if(r.length===0)return{then:()=>u};let l=U(e,t,{type:"GET",path:r.map(d=>d.toString())}).then(S);return l.then.bind(l)}return ce(e,t,[...r,o])},set(n,o,l){N(a);let[d,s]=D(l);return U(e,t,{type:"SET",path:[...r,o].map(m=>m.toString()),value:d},s).then(S)},apply(n,o,l){N(a);let d=r[r.length-1];if(d===et)return U(e,t,{type:"ENDPOINT"}).then(S);if(d==="bind")return ce(e,t,r.slice(0,-1));let[s,m]=$e(l);return U(e,t,{type:"APPLY",path:r.map(y=>y.toString()),argumentList:s},m).then(S)},construct(n,o){N(a);let[l,d]=$e(o);return U(e,t,{type:"CONSTRUCT",path:r.map(s=>s.toString()),argumentList:l},d).then(S)}});return ut(u,e),u}function ct(e){return Array.prototype.concat.apply([],e)}function $e(e){let t=e.map(D);return[t.map(r=>r[0]),ct(t.map(r=>r[1]))]}var Ue=new WeakMap;function le(e,t){return Ue.set(e,t),e}function lt(e){return Object.assign(e,{[Pe]:!0})}function D(e){for(let[t,r]of Te)if(r.canHandle(e)){let[c,a]=r.serialize(e);return[{type:"HANDLER",name:t,value:c},a]}return[{type:"RAW",value:e},Ue.get(e)||[]]}function S(e){switch(e.type){case"HANDLER":return Te.get(e.name).deserialize(e.value);case"RAW":return e.value}}function U(e,t,r,c){return new Promise(a=>{let u=ft();t.set(u,a),e.start&&e.start(),e.postMessage(Object.assign({id:u},r),c)})}function ft(){return new Array(4).fill(0).map(()=>Math.floor(Math.random()*Number.MAX_SAFE_INTEGER).toString(16)).join("-")}function V(e){switch(e.op){case"param":case"local":case"call":return e.type;case"true":case"false":case"lt":case"gt":case"equals":case"and":case"or":case"not":return"bool";default:return"num"}}var pt=1e5,pe=64,mt=`\nvar<private> failed: u32;\nvar<private> rounds: u32;\nfn stop(why: u32) { if (failed == 0u) { failed = why; } }\nfn ok(x: f32) -> f32 { if ((bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u) { stop(1u); } return x; }\nfn whole(x: f32) -> f32 { if (floor(ok(x)) != x) { stop(1u); } return x; }\nfn tired() -> bool { rounds += 1u; if (rounds > ${pt}u) { stop(2u); } return failed != 0u; }\n// A constant that went through a function is no constant any more, so sums of them are not worked out early.\nfn k(x: f32) -> f32 { return x; }\nfn num(x: bool) -> f32 { return select(0f, 1f, x); }\nfn lt(a: f32, b: f32) -> bool { return ok(a) < ok(b); }\nfn gt(a: f32, b: f32) -> bool { return ok(a) > ok(b); }\nfn equals(a: f32, b: f32) -> bool { return ok(a) == ok(b); }\n// A quotient may be a little off, which matters before rounding down. If a whole one fits, it is the right one.\nfn divide(a: f32, b: f32) -> f32 {\n  if (ok(b) == 0f) { stop(1u); return 0f; }\n  let q = a / b;\n  let near = round(q);\n  return select(q, near, near * b == a);\n}\nfn modulo(a: f32, b: f32) -> f32 {\n  var rest = ok(a) - b * floor(divide(a, b));\n  if (b > 0f) {\n    if (rest < 0f) { rest += b; }\n    if (rest >= b) { rest -= b; }\n  } else {\n    if (rest > 0f) { rest += b; }\n    if (rest <= b) { rest -= b; }\n  }\n  return rest;\n}\nfn halves(x: f32) -> f32 { let low = floor(ok(x)); return select(low, low + 1f, x - low >= 0.5f); }\nfn root(x: f32) -> f32 { if (ok(x) < 0f) { stop(1u); return 0f; } return sqrt(x); }\nfn ln(x: f32) -> f32 { if (ok(x) <= 0f) { stop(1u); return 0f; } return log(x); }\n// Sine of x degrees and some quarter turns, exact at every quarter.\nfn wave(x: f32, quarters: f32) -> f32 {\n  let q = round(ok(x) / 90f);\n  let rest = (x - q * 90f) * 0.017453292f;\n  let turn = q + quarters - 4f * floor((q + quarters) * 0.25f);\n  let size = select(sin(rest), cos(rest), turn == 1f || turn == 3f);\n  return select(size, -size, turn >= 2f);\n}\nfn unit(x: f32) -> f32 { if (abs(ok(x)) > 1f) { stop(1u); return 0f; } return x; }\n`,dt={abs:e=>`abs(${e})`,floor:e=>`floor(ok(${e}))`,ceiling:e=>`ceil(ok(${e}))`,round:e=>`halves(${e})`,sqrt:e=>`root(${e})`,sin:e=>`wave(${e}, 0f)`,cos:e=>`wave(${e}, 1f)`,tan:e=>`divide(wave(${e}, 0f), wave(${e}, 1f))`,asin:e=>`(asin(unit(${e})) * 57.29578f)`,acos:e=>`(acos(unit(${e})) * 57.29578f)`,atan:e=>`(atan(ok(${e})) * 57.29578f)`,ln:e=>`ln(${e})`,log:e=>`(ln(${e}) * 0.4342945f)`,"e ^":e=>`ok(exp(ok(${e})))`,"10 ^":e=>`ok(pow(10f, ok(${e})))`},yt={add:"+",subtract:"-",multiply:"*"},fe=e=>e==="bool"?"bool":"f32";function _e({program:e,bindings:t}){let r=t.filter(a=>typeof a=="object").length,c=t.map((a,u)=>{let n=a==="index"?"f32(span.start + id.x)":a==="item"?"items[id.x]":`args[${a.arg}]`;return e.params[u].type==="bool"?`(${n} != 0f)`:n});return`struct Span { start: u32, count: u32 }\n@group(0) @binding(0) var<uniform> span: Span;\n@group(0) @binding(1) var<storage, read> args: array<f32>;\n@group(0) @binding(2) var<storage, read> items: array<f32>;\n@group(0) @binding(3) var<storage, read_write> results: array<f32>;\n@group(0) @binding(4) var<storage, read_write> faults: array<atomic<u32>, 2>;\n${mt}\n${e.functions.map((a,u)=>Oe(`f${u}`,a,r)).join(`\n`)}\n${Oe("kernel",e,r)}\n@compute @workgroup_size(${pe})\nfn main(@builtin(global_invocation_id) id: vec3<u32>) {\n  if (id.x >= span.count) { return; }\n  results[id.x] = ${e.result==="bool"?"num":"ok"}(kernel(${c.join(", ")}));\n  if (failed != 0u) { atomicMin(&faults[failed - 1u], id.x); }\n}\n`}function Oe(e,{params:t,locals:r,result:c,body:a},u){let n=0;function o(s){switch(s.op){case"const":return`k(${bt(s.value)})`;case"true":case"false":return s.op;case"param":return`p${s.index}`;case"local":return`v${s.index}`;case"outer":return`args[${u+s.index}]`;case"number":return`num(${o(s.value)})`;case"checked":return`${s.whole?"whole":"ok"}(${o(s.value)})`;case"call":return`f${s.index}(${s.args.map(o).join(", ")})`;case"not":return`!(${o(s.value)})`;case"and":return`(${o(s.left)} & ${o(s.right)})`;case"or":return`(${o(s.left)} | ${o(s.right)})`;case"add":case"subtract":case"multiply":return`(${o(s.left)} ${yt[s.op]} ${o(s.right)})`;case"divide":return`divide(${o(s.left)}, ${o(s.right)})`;case"mod":return`modulo(${o(s.left)}, ${o(s.right)})`;case"math":return dt[s.name](o(s.value));case"lt":case"gt":case"equals":return`${s.op}(${o(s.left)}, ${o(s.right)})`}}let l=s=>s.map(d).join(`\n`);function d(s){switch(s.op){case"set":return`v${s.index} = ${o(s.value)};`;case"if":return`if (${o(s.condition)}) {\n${l(s.then)}\n} else {\n${l(s.otherwise)}\n}`;case"until":return`loop {\nif (${o(s.condition)}) { break; }\nif (tired()) { break; }\n${l(s.body)}\n}`;case"repeat":{let m=`r${n++}`;return`var ${m} = ok(${o(s.times)});\nloop {\nif (${m} < 0.5f) { break; }\nif (tired()) { break; }\n${m} -= 1f;\n${l(s.body)}\n}`}case"return":{let m=o(s.value);return`return ${V(s.value)==="bool"?m:`ok(${m})`};`}}}return`fn ${e}(${t.map(({type:s},m)=>`p${m}: ${fe(s)}`).join(", ")}) -> ${fe(c)} {\n${r.map((s,m)=>`var v${m}: ${fe(s)};`).join(`\n`)}\n${l(a)}\nreturn ${c==="bool"?"false":"0f"};\n}`}var bt=e=>`${Math.fround(e)}f`;var C=class extends Error{constructor(r,c){super(c);this.code=r}},z=4294967295,K=8,H;function gt(){return H??(H=ht().then(e=>(e.lost.then(()=>{H=void 0}),e),e=>{throw H=void 0,e})),H}async function ht(){let t=await globalThis.navigator?.gpu?.requestAdapter({powerPreference:"high-performance"});if(!t)throw new C("UNAVAILABLE","WebGPU cannot be used here.");try{return await t.requestDevice()}catch(r){throw new C("UNAVAILABLE",`WebGPU cannot be used here: ${me(r)}`)}}function Ge(e){let t=_e(e),r;return async c=>{if(c.count===0)return{values:new Float64Array(0)};let a=await gt();try{return r?.device!==a&&(r=await xt(a,t)),await wt(r,e,c)}catch(u){throw await Et(a)?new C("DEVICE_LOST","The GPU was lost in the middle of the task. Starting it again may work."):u instanceof C?u:new C("UNAVAILABLE",`WebGPU failed: ${me(u)}`)}}}async function xt(e,t){let r=e.createBindGroupLayout({entries:["uniform","read-only-storage","read-only-storage","storage","storage"].map((a,u)=>({binding:u,visibility:GPUShaderStage.COMPUTE,buffer:{type:a}}))}),c=e.createShaderModule({code:t});try{let a=await e.createComputePipelineAsync({layout:e.createPipelineLayout({bindGroupLayouts:[r]}),compute:{module:c,entryPoint:"main"}});return{device:e,layout:r,pipeline:a}}catch(a){let{messages:u}=await c.getCompilationInfo(),n=u.find(({type:o})=>o==="error");throw new C("COMPILE",`The GPU does not take the function: ${n?.message??me(a)}`)}}async function wt({device:e,layout:t,pipeline:r},c,{start:a,count:u,items:n,args:o,outer:l}){let d=[],s=(w,M)=>{let i=typeof M=="number"?M:Math.max(4,M.byteLength),p=e.createBuffer({size:i,usage:w|GPUBufferUsage.COPY_DST});return d.push(p),typeof M!="number"&&e.queue.writeBuffer(p,0,M),p},{STORAGE:m,UNIFORM:y,COPY_SRC:g,MAP_READ:x}=GPUBufferUsage;try{e.pushErrorScope("validation"),e.pushErrorScope("out-of-memory");let w=c.bindings.includes("item")?n?Float32Array.from(n):Float32Array.from({length:u},(I,ue)=>a+ue):new Float32Array(0),M=s(m|g,u*4),i=s(m|g,Uint32Array.of(z,z)),p=s(x,K+u*4),h=[s(y,Uint32Array.of(a,u)),s(m,Float32Array.from([...o,...l])),s(m,w),M,i],v=e.createCommandEncoder(),P=v.beginComputePass();P.setPipeline(r),P.setBindGroup(0,e.createBindGroup({layout:t,entries:h.map((I,ue)=>({binding:ue,resource:{buffer:I}}))})),P.dispatchWorkgroups(Math.ceil(u/pe)),P.end(),v.copyBufferToBuffer(i,0,p,0,K),v.copyBufferToBuffer(M,0,p,K,u*4),e.queue.submit([v.finish()]);let[oe,...Xe]=await Promise.all([p.mapAsync(GPUMapMode.READ).then(()=>{},I=>I),e.popErrorScope(),e.popErrorScope()]),ke=Xe.find(I=>I)??oe;if(ke)throw new Error(ke.message);let ve=p.getMappedRange(),[ae,se]=new Uint32Array(ve,0,2);return ae!==z||se!==z?{fault:a+Math.min(ae,se),why:ae<se?"number":"rounds"}:{values:Float64Array.from(new Float32Array(ve,K,u))}}finally{for(let w of d)w.destroy()}}function Et(e){return Promise.race([e.lost.then(()=>!0),new Promise(t=>{setTimeout(()=>t(!1),100)})])}var me=e=>e instanceof Error?e.message:String(e);function Y(e,t){let r=e%t;return r/t<0?r+t:r}var de=e=>Math.PI*e/180,ye=e=>Math.round(e*1e10)/1e10,Z={abs:Math.abs,floor:Math.floor,ceiling:Math.ceil,sqrt:Math.sqrt,round:Math.round,sin:e=>ye(Math.sin(de(e))),cos:e=>ye(Math.cos(de(e))),tan:e=>{let t=e%360;return t===90||t===-270?1/0:t===-90||t===270?-1/0:ye(Math.tan(de(t)))},asin:e=>Math.asin(e)*180/Math.PI,acos:e=>Math.acos(e)*180/Math.PI,atan:e=>Math.atan(e)*180/Math.PI,ln:Math.log,log:e=>Math.log(e)/Math.LN10,"e ^":Math.exp,"10 ^":e=>Math.pow(10,e)};function qe({program:e,bindings:t}){let r={outer:[],functions:[]};for(let u of e.functions)r.functions.push(Ne(u,r));let c=Ne(e,r),a=[];return({start:u,count:n,items:o,args:l,outer:d})=>{let s=new Float64Array(n);r.outer=d;for(let m=0;m<n;m++){t.forEach((y,g)=>{a[g]=y==="index"?u+m:y==="item"?o?o[m]:u+m:l[y.arg]});try{s[m]=c(a)}catch(y){if(y===J)return{fault:u+m,why:"number"};throw y}}return{values:s}}}var J=Symbol("A number that cannot be used"),R=e=>e!==e?0:e;function Le(e){if(e!==e)throw J;return e}function Be(e){if(!Number.isFinite(e))throw J;return e}function At(e){if(!Number.isInteger(e))throw J;return e}function Ne({params:e,locals:t,body:r},c){let a=new Float64Array(e.length+t.length),u=_(r,e.length,c);return n=>(a.set(n),a.fill(0,e.length),Be(u(a)))}function _(e,t,r){let c=e.map(a=>Mt(a,t,r));return a=>{for(let u of c){let n=u(a);if(n!==void 0)return n}}}function Mt(e,t,r){let c=a=>We(a,t,r);switch(e.op){case"set":{let a=c(e.value),u=t+e.index;return n=>{n[u]=a(n)}}case"if":{let a=c(e.condition),u=_(e.then,t,r),n=_(e.otherwise,t,r);return o=>a(o)?u(o):n(o)}case"until":{let a=c(e.condition),u=_(e.body,t,r);return n=>{for(;!a(n);){let o=u(n);if(o!==void 0)return o}}}case"repeat":{let a=c(e.times),u=_(e.body,t,r);return n=>{for(let o=R(a(n));o>=.5;o--){let l=u(n);if(l!==void 0)return l}}}case"return":return c(e.value)}}function We(e,t,r){let c=n=>We(n,t,r);switch(e.op){case"const":{let{value:n}=e;return()=>n}case"true":return()=>1;case"false":return()=>0;case"param":{let{index:n}=e;return o=>o[n]}case"local":{let n=t+e.index;return o=>o[n]}case"number":return c(e.value);case"outer":{let{index:n}=e;return()=>r.outer[n]}case"checked":{let n=c(e.value);return e.whole?o=>At(n(o)):o=>Be(n(o))}case"call":{let n=r.functions[e.index],o=e.args.map(c);return l=>n(o.map(d=>d(l)))}case"not":{let n=c(e.value);return o=>n(o)^1}case"math":{let n=c(e.value),o=Z[e.name];return l=>o(R(n(l)))}}let a=c(e.left),u=c(e.right);switch(e.op){case"add":return n=>R(a(n))+R(u(n));case"subtract":return n=>R(a(n))-R(u(n));case"multiply":return n=>R(a(n))*R(u(n));case"divide":return n=>R(a(n))/R(u(n));case"mod":return n=>Y(R(a(n)),R(u(n)));case"lt":return n=>be(a(n),u(n),(o,l)=>o<l);case"gt":return n=>be(a(n),u(n),(o,l)=>o>l);case"equals":return n=>be(a(n),u(n),(o,l)=>o===l);case"and":return n=>a(n)&u(n);case"or":return n=>a(n)|u(n)}}function be(e,t,r){return Le(e),Le(t),r(e,t)?1:0}var E=124,O=127,k=64,b=32,F=33,ge=34,te=16,A=11,De=15,Q=0,we=2,Ee=3,X=4,Rt=5,Ae=12,Me=13,je=27,ne=65,Ve=69,Ct=78,kt=106,vt=113,ze=114,Ye=97,L=98,$t=99,Pt=100,Ke=102,Ce=160,re=161,St=166,Re=183,he={abs:153,ceiling:155,floor:156,sqrt:159},Tt={add:Ce,subtract:re,multiply:162,divide:163},He={lt:$t,gt:Pt,equals:Ye},Ft=65536;function It({program:e,bindings:t}){let r=[],c=p=>p==="bool"?O:E,a=(p,h,v)=>{let P=r.findIndex(oe=>oe.name===p);return P>=0?P:r.push({name:p,arity:h,apply:v})-1},u=[...e.functions,e],n=()=>u.map(p=>Ut(p,c,a,h=>r.length+h));n();let o=n(),l=r.length+u.length-1,d=t.reduce((p,h)=>typeof h=="object"?Math.max(p,h.arg+1):p,0),s=4+d+e.outer,m=Array.from({length:e.outer},(p,h)=>h),y=[b,1,b,...f(s),Re,Ce],g=t.flatMap((p,h)=>[...p==="index"?y:p==="item"?[b,2,43,3,0]:[b,...f(4+p.arg)],...e.params[h].type==="bool"?[...$(0),L]:[]]),x=(p,h)=>[b,...f(p),ne,h,kt,F,...f(p)],w=Je([O],[...m.flatMap(p=>[b,...f(4+d+p),36,...f(1+p)]),we,k,Ee,k,b,...f(s),b,0,Ct,Me,1,b,...f(s),36,0,b,3,...g,te,...f(l),...e.result==="bool"?[Re]:[],57,3,0,...x(2,8),...x(3,8),...x(s,1),Ae,0,A,A]),M=[ee([E],[E]),ee([E,E],[E]),...u.map(({params:p,result:h})=>ee(p.map(({type:v})=>c(v)),[c(h)])),ee([O,E,O,O,...Array(d+e.outer).fill(E)],[])];return{bytes:new Uint8Array([0,97,115,109,1,0,0,0,...T(1,M),...T(2,r.map(({name:p,arity:h})=>[...G("m"),...G(p),0,h-1])),...T(3,[...u,"map"].map((p,h)=>f(2+h))),...T(5,[[0,1]]),...T(6,[[O,1,ne,0,A],...m.map(()=>[E,1,...$(0),A])]),...T(7,[[...G("map"),0,...f(l+1)],[...G("memory"),2,0],[...G("at"),3,0]]),...T(10,[...o,w])]),imports:Object.fromEntries(r.map(({name:p,apply:h})=>[p,h]))}}function Ut({params:e,locals:t,body:r},c,a,u){let n=e.length,o=n+t.length,l=o+1,d=o+2,s=0,m=i=>[...i,ge,...f(o),b,...f(o),re,...$(0),L,X,k,Q,A],y=i=>[...g(i),...xe(i)?[]:[F,...f(o),b,...f(o),...$(0),b,...f(o),b,...f(o),Ye,je]];function g(i){switch(i.op){case"const":return $(i.value);case"true":return[ne,1];case"false":return[ne,0];case"param":return[b,...f(i.index)];case"local":return[b,...f(n+i.index)];case"number":return[...g(i.value),Re];case"outer":return[35,...f(1+i.index)];case"checked":return[...m(g(i.value)),...i.whole?[b,...f(o),he.floor,b,...f(o),L,X,k,Q,A]:[],b,...f(o)];case"call":return[...i.args.flatMap(g),te,...f(u(i.index))];case"not":return[...g(i.value),Ve];case"and":return[...g(i.left),...g(i.right),vt];case"or":return[...g(i.left),...g(i.right),ze];case"add":case"subtract":case"multiply":case"divide":return[...y(i.left),...y(i.right),Tt[i.op]];case"mod":return[...y(i.left),...y(i.right),te,...f(a("mod",2,Y))];case"math":{let p=he[i.name];return p!==void 0?[...y(i.value),p]:i.name==="round"?[...y(i.value),ge,...f(l),he.floor,ge,...f(d),...$(1),Ce,b,...f(d),b,...f(l),b,...f(d),re,...$(.5),Ke,je,b,...f(l),St]:[...y(i.value),te,...f(a(i.name,1,Z[i.name]))]}case"lt":case"gt":case"equals":{let p=[...g(i.left),...g(i.right)];return xe(i.left)&&xe(i.right)?[...p,He[i.op]]:[...p,F,...f(l),F,...f(o),b,...f(o),b,...f(o),L,b,...f(l),b,...f(l),L,ze,X,k,Q,A,b,...f(o),b,...f(l),He[i.op]]}}}let x=i=>i.flatMap(w);function w(i){switch(i.op){case"set":return[...g(i.value),F,...f(n+i.index)];case"if":return[...g(i.condition),X,k,...x(i.then),...i.otherwise.length?[Rt,...x(i.otherwise)]:[],A];case"until":return[we,k,Ee,k,...g(i.condition),Me,1,...x(i.body),Ae,0,A,A];case"repeat":{let p=d+1+s++;return[...y(i.times),F,...f(p),we,k,Ee,k,b,...f(p),...$(.5),Ke,Ve,Me,1,...x(i.body),b,...f(p),...$(1),re,F,...f(p),Ae,0,A,A]}case"return":{let p=g(i.value);return V(i.value)==="bool"?[...p,De]:[...m(p),b,...f(o),De]}}}let M=x(r);return Je([...t.map(c),E,E,E,...Array(s).fill(E)],[...M,Q])}function Ze(e){let{bytes:t,imports:r}=It(e),{exports:c}=new WebAssembly.Instance(new WebAssembly.Module(t),{m:r}),a=c.memory,u=c.at,n=c.map;return({start:o,count:l,items:d,args:s,outer:m})=>{let y=l*8,g=Math.ceil((y*2-a.buffer.byteLength)/Ft);if(g>0&&a.grow(g),e.bindings.includes("item")){let x=new Float64Array(a.buffer,0,l);if(d)x.set(d);else for(let w=0;w<l;w++)x[w]=o+w}try{n(l,o,0,y,...s,...m)}catch(x){if(x instanceof WebAssembly.RuntimeError)return{fault:o+u.value,why:"number"};throw x}return{values:new Float64Array(a.buffer,y,l).slice()}}}function xe(e){return["const","param","number","outer","checked","call"].includes(e.op)?!0:e.op==="math"&&["abs","floor","ceiling","round"].includes(e.name)}function f(e){let t=[];do{let r=e&127;e>>>=7,t.push(e?r|128:r)}while(e);return t}var $=e=>[68,...new Uint8Array(new Float64Array([e]).buffer)],G=e=>{let t=[...e].map(r=>r.charCodeAt(0));return[...f(t.length),...t]},ee=(e,t)=>[96,...f(e.length),...e,...f(t.length),...t];function Je(e,t){let r=[...f(e.length),...e.flatMap(c=>[1,c]),...t,A];return[...f(r.length),...r]}function T(e,t){if(t.length===0)return[];let r=[...f(t.length),...t.flat()];return[e,...f(r.length),...r]}function Ot(){let e=new Map;return{async run({id:t,prepare:r,range:c}){let a=e.get(t);if(!a){if(!r)throw new Error("The kernel was not sent.");a=_t(r.kernel,r.engine),e.set(t,a)}let u=performance.now(),n;try{n=await a.run(c)}catch(l){if(!(l instanceof C))throw l;n={failed:l.code,message:l.message}}let o={...n,engine:a.engine,ms:performance.now()-u};return"values"in o?le(o,[o.values.buffer]):o}}}function _t(e,t){if(t==="webgpu")return{engine:"webgpu",run:Ge(e)};if(t!=="js")try{return{engine:"wasm",run:Ze(e)}}catch(r){if(t==="wasm")throw new Error(`WebAssembly cannot be used here: ${String(r)}`)}return{engine:"js",run:qe(e)}}var Qe=()=>j(Ot());Qe();})();\n/*! Bundled license information:\n\ncomlink/dist/esm/comlink.mjs:\n  (**\n   * @license\n   * Copyright 2019 Google LLC\n   * SPDX-License-Identifier: Apache-2.0\n   *)\n*/\n';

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
function checkSinglePrecision(program, input, passed) {
  const check = (value, what, item) => {
    if (fits(value)) return;
    throw new ComputeError(
      "INVALID_INPUT",
      `${what} is ${value}. WebGPU works with 32-bit numbers, which hold whole numbers only up to ${LARGEST_WHOLE}.`,
      item === void 0 ? {} : { item }
    );
  };
  for (const value of passed) check(value, "An argument or variable");
  if ("items" in input) input.items.forEach((value, index) => check(value, `Item ${index} (from 0)`, index));
  for (const { body } of [...program.functions, program]) {
    JSON.stringify(body, (key, value) => {
      if (key === "value" && typeof value === "number") check(value, "A number in the function");
      return value;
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
      if (engine === "webgpu") checkSinglePrecision(program, items, [...values, ...outer]);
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
