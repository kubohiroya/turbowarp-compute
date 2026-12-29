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
      description: "Reports the state (queued, running, done, failed or cancelled), the percentage done, the engine that really ran (wasm or js), the time in milliseconds, or the error of a task. The last 100 finished tasks are kept.",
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
function ruleOf(source, name) {
  return String(source.parameters.properties[name]?.type);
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
function lowerFunction(source, blocks, port) {
  return new Lowering(source, blocks, port).run();
}
var Lowering = class {
  constructor(source, blocks, port) {
    this.source = source;
    this.blocks = blocks;
    this.port = port;
    this.locals = /* @__PURE__ */ new Map();
    this.count = 0;
    this.params = parametersOf(source);
  }
  run() {
    const hat = this.blocks[this.source.blockId];
    if (!hat) throw new ComputeError("NOT_CONVERTIBLE", `The script of ${this.source.name} is gone.`);
    const { statements, returns } = this.stack(hat.next, /* @__PURE__ */ new Set(), 0);
    if (!returns || this.result === void 0) {
      this.fail(hat, "Not every way through the function ends in a return block");
    }
    return {
      version: 2,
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
    if (++this.count > MAX_BLOCKS || depth > MAX_DEPTH) this.fail(block, "The function is too large");
    return block;
  }
};
function asNumber(value) {
  return typeOf(value) === "bool" ? { op: "number", value } : value;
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

// src/manager.ts
var DEFAULT_TIMEOUT_MS = 3e4;
var RANGES_PER_WORKER = 4;
var MAX_KERNELS = 64;
var TaskManager = class {
  constructor(options) {
    this.options = options;
    this.tasks = /* @__PURE__ */ new Map();
    this.slots = /* @__PURE__ */ new Set();
    this.kernelIds = /* @__PURE__ */ new Map();
    this.nextId = 1;
    const cores = globalThis.navigator?.hardwareConcurrency ?? 2;
    this.size = Math.max(1, options.workers ?? Math.min(4, cores - 1));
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
    const task = {
      id: this.nextId++,
      request,
      kernelId: this.kernelId(request),
      callbacks,
      total,
      values: new Float64Array(total),
      waiting: ranges(total, this.size * RANGES_PER_WORKER),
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
  /** Gives waiting ranges to free Workers, one task after the other. */
  pump() {
    for (; ; ) {
      const task = [...this.tasks.values()].find(({ waiting }) => waiting.length > 0);
      if (!task) return;
      let slot = [...this.slots].find((candidate) => !candidate.task);
      if (!slot && this.slots.size < this.size) {
        try {
          slot = this.start();
        } catch (error) {
          this.settle(task, new ComputeError("UNAVAILABLE", `A Worker cannot be started here: ${messageOf(error)}`));
          continue;
        }
      }
      if (!slot) return;
      this.tasks.delete(task.id);
      this.tasks.set(task.id, task);
      void this.run(slot, task, task.waiting.shift());
    }
  }
  start() {
    const worker = this.options.createWorker();
    const slot = {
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
    const { kernel, engine, input, args, timeoutMs = DEFAULT_TIMEOUT_MS } = task.request;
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
        range: { start, count, args, ..."items" in input ? { items: input.items.slice(start, start + count) } : {} }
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
    if ("fault" in response) {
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
var worker_source_default = '"use strict";(()=>{var ye=Symbol("Comlink.proxy"),qe=Symbol("Comlink.endpoint"),He=Symbol("Comlink.releaseProxy"),G=Symbol("Comlink.finalizer"),P=Symbol("Comlink.thrown"),de=e=>typeof e=="object"&&e!==null||typeof e=="function",Ge={canHandle:e=>de(e)&&e[ye],serialize(e){let{port1:t,port2:n}=new MessageChannel;return L(e,t),[n,[n]]},deserialize(e){return e.start(),Je(e)}},Be={canHandle:e=>de(e)&&P in e,serialize({value:e}){let t;return e instanceof Error?t={isError:!0,value:{message:e.message,name:e.name,stack:e.stack}}:t={isError:!1,value:e},[t,[]]},deserialize(e){throw e.isError?Object.assign(new Error(e.value.message),e.value):e.value}},be=new Map([["proxy",Ge],["throw",Be]]);function Ke(e,t){for(let n of e)if(t===n||n==="*"||n instanceof RegExp&&n.test(t))return!0;return!1}function L(e,t=globalThis,n=["*"]){t.addEventListener("message",function a(s){if(!s||!s.data)return;if(!Ke(n,s.origin)){console.warn(`Invalid origin \'${s.origin}\' for comlink proxy`);return}let{id:r,type:c,path:u}=Object.assign({path:[]},s.data),l=(s.data.argumentList||[]).map(C),f;try{let g=u.slice(0,-1).reduce((m,y)=>m[y],e),d=u.reduce((m,y)=>m[y],e);switch(c){case"GET":f=d;break;case"SET":g[u.slice(-1)[0]]=C(s.data.value),f=!0;break;case"APPLY":f=d.apply(g,l);break;case"CONSTRUCT":{let m=new d(...l);f=Ze(m)}break;case"ENDPOINT":{let{port1:m,port2:y}=new MessageChannel;L(e,y),f=K(m,[m])}break;case"RELEASE":f=void 0;break;default:return}}catch(g){f={value:g,[P]:0}}Promise.resolve(f).catch(g=>({value:g,[P]:0})).then(g=>{let[d,m]=W(g);t.postMessage(Object.assign(Object.assign({},d),{id:r}),m),c==="RELEASE"&&(t.removeEventListener("message",a),ge(t),G in e&&typeof e[G]=="function"&&e[G]())}).catch(g=>{let[d,m]=W({value:new TypeError("Unserializable return value"),[P]:0});t.postMessage(Object.assign(Object.assign({},d),{id:r}),m)})}),t.start&&t.start()}function Ye(e){return e.constructor.name==="MessagePort"}function ge(e){Ye(e)&&e.close()}function Je(e,t){let n=new Map;return e.addEventListener("message",function(s){let{data:r}=s;if(!r||!r.id)return;let c=n.get(r.id);if(c)try{c(r)}finally{n.delete(r.id)}}),B(e,n,[],t)}function O(e){if(e)throw new Error("Proxy has been released and is not useable")}function he(e){return I(e,new Map,{type:"RELEASE"}).then(()=>{ge(e)})}var v=new WeakMap,_="FinalizationRegistry"in globalThis&&new FinalizationRegistry(e=>{let t=(v.get(e)||0)-1;v.set(e,t),t===0&&he(e)});function Qe(e,t){let n=(v.get(t)||0)+1;v.set(t,n),_&&_.register(e,t,e)}function $e(e){_&&_.unregister(e)}function B(e,t,n=[],a=function(){}){let s=!1,r=new Proxy(a,{get(c,u){if(O(s),u===He)return()=>{$e(r),he(e),t.clear(),s=!0};if(u==="then"){if(n.length===0)return{then:()=>r};let l=I(e,t,{type:"GET",path:n.map(f=>f.toString())}).then(C);return l.then.bind(l)}return B(e,t,[...n,u])},set(c,u,l){O(s);let[f,g]=W(l);return I(e,t,{type:"SET",path:[...n,u].map(d=>d.toString()),value:f},g).then(C)},apply(c,u,l){O(s);let f=n[n.length-1];if(f===qe)return I(e,t,{type:"ENDPOINT"}).then(C);if(f==="bind")return B(e,t,n.slice(0,-1));let[g,d]=pe(l);return I(e,t,{type:"APPLY",path:n.map(m=>m.toString()),argumentList:g},d).then(C)},construct(c,u){O(s);let[l,f]=pe(u);return I(e,t,{type:"CONSTRUCT",path:n.map(g=>g.toString()),argumentList:l},f).then(C)}});return Qe(r,e),r}function Xe(e){return Array.prototype.concat.apply([],e)}function pe(e){let t=e.map(W);return[t.map(n=>n[0]),Xe(t.map(n=>n[1]))]}var xe=new WeakMap;function K(e,t){return xe.set(e,t),e}function Ze(e){return Object.assign(e,{[ye]:!0})}function W(e){for(let[t,n]of be)if(n.canHandle(e)){let[a,s]=n.serialize(e);return[{type:"HANDLER",name:t,value:a},s]}return[{type:"RAW",value:e},xe.get(e)||[]]}function C(e){switch(e.type){case"HANDLER":return be.get(e.name).deserialize(e.value);case"RAW":return e.value}}function I(e,t,n,a){return new Promise(s=>{let r=et();t.set(r,s),e.start&&e.start(),e.postMessage(Object.assign({id:r},n),a)})}function et(){return new Array(4).fill(0).map(()=>Math.floor(Math.random()*Number.MAX_SAFE_INTEGER).toString(16)).join("-")}function V(e,t){let n=e%t;return n/t<0?n+t:n}var Y=e=>Math.PI*e/180,J=e=>Math.round(e*1e10)/1e10,j={abs:Math.abs,floor:Math.floor,ceiling:Math.ceil,sqrt:Math.sqrt,round:Math.round,sin:e=>J(Math.sin(Y(e))),cos:e=>J(Math.cos(Y(e))),tan:e=>{let t=e%360;return t===90||t===-270?1/0:t===-90||t===270?-1/0:J(Math.tan(Y(t)))},asin:e=>Math.asin(e)*180/Math.PI,acos:e=>Math.acos(e)*180/Math.PI,atan:e=>Math.atan(e)*180/Math.PI,ln:Math.log,log:e=>Math.log(e)/Math.LN10,"e ^":Math.exp,"10 ^":e=>Math.pow(10,e)};function we({program:e,bindings:t}){let{params:n,locals:a}=e,s=new Float64Array(n.length+a.length),r=F(e.body,n.length);return({start:c,count:u,items:l,args:f})=>{let g=new Float64Array(u);for(let d=0;d<u;d++){s.fill(0,n.length),t.forEach((m,y)=>{s[y]=m==="index"?c+d:m==="item"?l?l[d]:c+d:f[m.arg]});try{g[d]=tt(r(s))}catch(m){if(m===$)return{fault:c+d};throw m}}return{values:g}}}var $=Symbol("A number that cannot be used"),h=e=>e!==e?0:e;function Ee(e){if(e!==e)throw $;return e}function tt(e){if(!Number.isFinite(e))throw $;return e}function F(e,t){let n=e.map(a=>nt(a,t));return a=>{for(let s of n){let r=s(a);if(r!==void 0)return r}}}function nt(e,t){let n=a=>Me(a,t);switch(e.op){case"set":{let a=n(e.value),s=t+e.index;return r=>{r[s]=a(r)}}case"if":{let a=n(e.condition),s=F(e.then,t),r=F(e.otherwise,t);return c=>a(c)?s(c):r(c)}case"until":{let a=n(e.condition),s=F(e.body,t);return r=>{for(;!a(r);){let c=s(r);if(c!==void 0)return c}}}case"repeat":{let a=n(e.times),s=F(e.body,t);return r=>{for(let c=h(a(r));c>=.5;c--){let u=s(r);if(u!==void 0)return u}}}case"return":return n(e.value)}}function Me(e,t){let n=r=>Me(r,t);switch(e.op){case"const":{let{value:r}=e;return()=>r}case"true":return()=>1;case"false":return()=>0;case"param":{let{index:r}=e;return c=>c[r]}case"local":{let r=t+e.index;return c=>c[r]}case"number":return n(e.value);case"not":{let r=n(e.value);return c=>r(c)^1}case"math":{let r=n(e.value),c=j[e.name];return u=>c(h(r(u)))}}let a=n(e.left),s=n(e.right);switch(e.op){case"add":return r=>h(a(r))+h(s(r));case"subtract":return r=>h(a(r))-h(s(r));case"multiply":return r=>h(a(r))*h(s(r));case"divide":return r=>h(a(r))/h(s(r));case"mod":return r=>V(h(a(r)),h(s(r)));case"lt":return r=>Q(a(r),s(r),(c,u)=>c<u);case"gt":return r=>Q(a(r),s(r),(c,u)=>c>u);case"equals":return r=>Q(a(r),s(r),(c,u)=>c===u);case"and":return r=>a(r)&s(r);case"or":return r=>a(r)|s(r)}}function Q(e,t,n){return Ee(e),Ee(t),n(e,t)?1:0}function Re(e){switch(e.op){case"param":case"local":return e.type;case"true":case"false":case"lt":case"gt":case"equals":case"and":case"or":case"not":return"bool";default:return"num"}}var x=124,A=127,M=64,p=32,T=33,X=34,Z=16,E=11,Ce=15,ee=0,te=2,ne=3,re=4,rt=5,oe=12,se=13,Ae=27,U=65,Te=69,ot=78,st=106,at=113,Se=114,Oe=97,z=98,it=99,ct=100,Ie=102,ce=160,q=161,ut=166,ae=183,Fe={abs:153,ceiling:155,floor:156,sqrt:159},lt={add:ce,subtract:q,multiply:162,divide:163},ke={lt:it,gt:ct,equals:Oe},mt=65536;function ft({program:e,bindings:t}){let n=[],a=o=>o==="bool"?A:x,s=e.params.map(({type:o})=>a(o)),r=e.locals.map(a),c=(o,b,me)=>{let fe=n.findIndex(De=>De.name===o);return fe>=0?fe:n.push({name:o,arity:b,apply:me})-1},u=s.length,l=u+r.length,f=l+1,g=l+2,d=0,m=o=>[...y(o),...ie(o)?[]:[T,...i(l),p,...i(l),...R(0),p,...i(l),p,...i(l),Oe,Ae]];function y(o){switch(o.op){case"const":return R(o.value);case"true":return[U,1];case"false":return[U,0];case"param":return[p,...i(o.index)];case"local":return[p,...i(u+o.index)];case"number":return[...y(o.value),ae];case"not":return[...y(o.value),Te];case"and":return[...y(o.left),...y(o.right),at];case"or":return[...y(o.left),...y(o.right),Se];case"add":case"subtract":case"multiply":case"divide":return[...m(o.left),...m(o.right),lt[o.op]];case"mod":return[...m(o.left),...m(o.right),Z,...i(c("mod",2,V))];case"math":{let b=Fe[o.name];return b!==void 0?[...m(o.value),b]:o.name==="round"?[...m(o.value),X,...i(f),Fe.floor,X,...i(g),...R(1),ce,p,...i(g),p,...i(f),p,...i(g),q,...R(.5),Ie,Ae,p,...i(f),ut]:[...m(o.value),Z,...i(c(o.name,1,j[o.name]))]}case"lt":case"gt":case"equals":{let b=[...y(o.left),...y(o.right)];return ie(o.left)&&ie(o.right)?[...b,ke[o.op]]:[...b,T,...i(f),T,...i(l),p,...i(l),p,...i(l),z,p,...i(f),p,...i(f),z,Se,re,M,ee,E,p,...i(l),p,...i(f),ke[o.op]]}}}let w=o=>o.flatMap(_e);function _e(o){switch(o.op){case"set":return[...y(o.value),T,...i(u+o.index)];case"if":return[...y(o.condition),re,M,...w(o.then),...o.otherwise.length?[rt,...w(o.otherwise)]:[],E];case"until":return[te,M,ne,M,...y(o.condition),se,1,...w(o.body),oe,0,E,E];case"repeat":{let b=g+1+d++;return[...m(o.times),T,...i(b),te,M,ne,M,p,...i(b),...R(.5),Ie,Te,se,1,...w(o.body),p,...i(b),...R(1),q,T,...i(b),oe,0,E,E]}case"return":{let b=y(o.value);return Re(o.value)==="bool"?[...b,Ce]:[...b,X,...i(l),p,...i(l),q,...R(0),z,re,M,ee,E,p,...i(l),Ce]}}}let We=w(e.body),ue=n.length,Le=Ne([...r,x,x,x,...Array(d).fill(x)],[...We,ee]),le=t.reduce((o,b)=>typeof b=="object"?Math.max(o,b.arg+1):o,0),N=4+le,Ve=[p,1,p,...i(N),ae,ce],je=t.flatMap((o,b)=>[...o==="index"?Ve:o==="item"?[p,2,43,3,0]:[p,...i(4+o.arg)],...s[b]===A?[...R(0),z]:[]]),H=(o,b)=>[p,...i(o),U,b,st,T,...i(o)],Ue=Ne([A],[te,M,ne,M,p,...i(N),p,0,ot,se,1,p,...i(N),36,0,p,3,...je,Z,...i(ue),...e.result==="bool"?[ae]:[],57,3,0,...H(2,8),...H(3,8),...H(N,1),oe,0,E,E]),ze=[D(s,[a(e.result)]),D([A,x,A,A,...Array(le).fill(x)],[]),D([x],[x]),D([x,x],[x])];return{bytes:new Uint8Array([0,97,115,109,1,0,0,0,...S(1,ze),...S(2,n.map(({name:o,arity:b})=>[...k("m"),...k(o),0,b+1])),...S(3,[[0],[1]]),...S(5,[[0,1]]),...S(6,[[A,1,U,0,E]]),...S(7,[[...k("map"),0,...i(ue+1)],[...k("memory"),2,0],[...k("at"),3,0]]),...S(10,[Le,Ue])]),imports:Object.fromEntries(n.map(({name:o,apply:b})=>[o,b]))}}function Pe(e){let{bytes:t,imports:n}=ft(e),{exports:a}=new WebAssembly.Instance(new WebAssembly.Module(t),{m:n}),s=a.memory,r=a.at,c=a.map;return({start:u,count:l,items:f,args:g})=>{let d=l*8,m=Math.ceil((d*2-s.buffer.byteLength)/mt);if(m>0&&s.grow(m),e.bindings.includes("item")){let y=new Float64Array(s.buffer,0,l);if(f)y.set(f);else for(let w=0;w<l;w++)y[w]=u+w}try{c(l,u,0,d,...g)}catch(y){if(y instanceof WebAssembly.RuntimeError)return{fault:u+r.value};throw y}return{values:new Float64Array(s.buffer,d,l).slice()}}}function ie(e){return e.op==="const"||e.op==="param"||e.op==="number"?!0:e.op==="math"&&["abs","floor","ceiling","round"].includes(e.name)}function i(e){let t=[];do{let n=e&127;e>>>=7,t.push(e?n|128:n)}while(e);return t}var R=e=>[68,...new Uint8Array(new Float64Array([e]).buffer)],k=e=>{let t=[...e].map(n=>n.charCodeAt(0));return[...i(t.length),...t]},D=(e,t)=>[96,...i(e.length),...e,...i(t.length),...t];function Ne(e,t){let n=[...i(e.length),...e.flatMap(a=>[1,a]),...t,E];return[...i(n.length),...n]}function S(e,t){if(t.length===0)return[];let n=[...i(t.length),...t.flat()];return[e,...i(n.length),...n]}function pt(){let e=new Map;return{run({id:t,prepare:n,range:a}){let s=e.get(t);if(!s){if(!n)throw new Error("The kernel was not sent.");s=yt(n.kernel,n.engine),e.set(t,s)}let r=performance.now(),u={...s.run(a),engine:s.engine,ms:performance.now()-r};return"values"in u?K(u,[u.values.buffer]):u}}}function yt(e,t){if(t!=="js")try{return{engine:"wasm",run:Pe(e)}}catch(n){if(t==="wasm")throw new Error(`WebAssembly cannot be used here: ${String(n)}`)}return{engine:"js",run:we(e)}}var ve=()=>L(pt());ve();})();\n/*! Bundled license information:\n\ncomlink/dist/esm/comlink.mjs:\n  (**\n   * @license\n   * Copyright 2019 Google LLC\n   * SPDX-License-Identifier: Apache-2.0\n   *)\n*/\n';

// src/make-worker.ts
function makeWorker() {
  const url = URL.createObjectURL(new Blob([worker_source_default], { type: "text/javascript" }));
  try {
    return new Worker(url);
  } finally {
    URL.revokeObjectURL(url);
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
      const { source, program } = this.convert(args.FUNCTION, targetId);
      const { bindings, args: values, itemRule } = bindArguments(source, program.params, args.ARGS, counted);
      const engine = readEngine(this.scratch.Cast.toString(args.ENGINE));
      task.handle = this.manager.submit({ kernel: { program, bindings }, input: input(itemRule), args: values, engine }, {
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
    const blocks = this.runtime?.getTargetById(source.targetId)?.blocks._blocks ?? {};
    const program = lowerFunction(source, blocks, port);
    const returns = source.returns?.type;
    if (returns !== void 0 && (program.result === "bool" ? returns !== "boolean" : returns !== "number" && returns !== "integer")) {
      throw new ComputeError(
        "NOT_CONVERTIBLE",
        `${source.name} is defined to return ${JSON.stringify(returns)}, but its blocks return a ${program.result === "bool" ? "boolean" : "number"}.`
      );
    }
    return { source, program };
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
  if (value === "auto" || value === "wasm" || value === "js") return value;
  throw new ComputeError("INVALID_INPUT", `There is no engine ${value}.`);
}
var noPort = () => new ComputeError("UNAVAILABLE", "Add TurboWarp-Named-Functions 0.20.0 or newer to the project.");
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
