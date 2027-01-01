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

// node_modules/.pnpm/@kubohiroya+turbowarp-arrays@0.1.0/node_modules/@kubohiroya/turbowarp-arrays/lib-module/errors.js
var ArrayError = class extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "ArrayError";
  }
};

// node_modules/.pnpm/@kubohiroya+turbowarp-arrays@0.1.0/node_modules/@kubohiroya/turbowarp-arrays/lib-module/types.js
var KINDS = {
  f64: Float64Array,
  f32: Float32Array,
  i32: Int32Array,
  u32: Uint32Array,
  i16: Int16Array,
  u16: Uint16Array,
  i8: Int8Array,
  u8: Uint8Array,
  color: Uint8ClampedArray
};
var NAMES = {
  ...Object.fromEntries(Object.entries(KINDS).map(([kind, { name }]) => [name, kind])),
  BigInt64Array: "i64",
  BigUint64Array: "u64"
};
var tagOf = (array) => Object.prototype.toString.call(array).slice(8, -1);
var kindOf = (array) => NAMES[tagOf(array)];
var isNumberArray = (value) => ArrayBuffer.isView(value) && Object.hasOwn(NAMES, tagOf(value));
var isWhole = ({ buffer, byteLength }) => tagOf(buffer) === "ArrayBuffer" && buffer.byteLength === byteLength;
function checkShape(shape, length) {
  const fits2 = shape.length >= 1 && shape.length <= 3 && shape.every((size) => Number.isSafeInteger(size) && size >= 0) && shape.reduce((product, size) => product * size, 1) === length;
  if (!fits2)
    throw new ArrayError("SHAPE", `${length} numbers do not have the shape ${shape.join(" x ")}.`);
  return Object.freeze([...shape]);
}

// node_modules/.pnpm/@kubohiroya+turbowarp-arrays@0.1.0/node_modules/@kubohiroya/turbowarp-arrays/lib-module/table.js
var MAX_BYTES = 256 * 1024 * 1024;
var MAX_ARRAYS = 4096;
var MAX_REMEMBERED = 256;
var PROBLEMS = {
  lent: ["LENT", "is lent to a task"],
  moved: ["MOVED", "was handed over to a task"],
  lost: ["LOST", "was lost together with the task it was lent to"]
};
var ArrayTable = class {
  constructor(maxBytes = MAX_BYTES) {
    this.maxBytes = maxBytes;
    this.version = 1;
    this.all = /* @__PURE__ */ new Map();
    this.gone = /* @__PURE__ */ new Set();
    this.visit = Math.random().toString(36).slice(2, 8).padEnd(6, "0");
    this.used = 0;
    this.nextId = 1;
  }
  /** Bytes of all arrays that are here or lent. */
  get bytes() {
    return this.used;
  }
  get count() {
    return this.all.size - this.gone.size;
  }
  adopt(given, { shape, owner = "", keep = "run" } = {}) {
    if (!isNumberArray(given))
      throw new ArrayError("INVALID_INPUT", "Only typed arrays can be kept.");
    if (this.count >= MAX_ARRAYS)
      throw new ArrayError("LIMIT", `There are ${MAX_ARRAYS} arrays already. Delete some of them.`);
    if (this.used + given.byteLength > this.maxBytes) {
      throw new ArrayError("LIMIT", `All arrays together can take ${this.maxBytes} bytes. Delete some of them.`);
    }
    const checked = checkShape(shape ?? [given.length], given.length);
    const id = `a${this.nextId++}-${this.visit}`;
    this.all.set(id, { owner, keep, state: "ready", ...measured(given, checked) });
    this.used += given.byteLength;
    return Object.freeze({ $array: id });
  }
  read(ref) {
    const { array, shape } = this.ready(ref);
    return { array, shape };
  }
  edit(ref) {
    return this.read(ref);
  }
  reshape(ref, shape) {
    const entry = this.ready(ref);
    entry.shape = checkShape(shape, entry.length);
  }
  info(ref) {
    const entry = this.all.get(ref?.$array);
    if (!entry)
      return void 0;
    const { state, type, shape, length, byteLength } = entry;
    return { state, type, shape, length, byteLength };
  }
  take(ref) {
    const entry = this.ready(ref);
    const { array, shape } = entry;
    this.useUp(ref.$array, entry, "moved");
    return { array, shape };
  }
  lend(ref) {
    const id = ref?.$array;
    const entry = this.ready(ref);
    const { array, shape } = entry;
    entry.array = void 0;
    entry.state = "lent";
    let open = true;
    const end = () => {
      const was = open;
      open = false;
      return was && this.all.get(id) === entry;
    };
    return {
      array,
      shape,
      restore: (given, newShape) => {
        if (!isNumberArray(given))
          throw new ArrayError("INVALID_INPUT", "Only typed arrays can be given back.");
        const checked = checkShape(newShape ?? (given.length === entry.length ? shape : [given.length]), given.length);
        if (!end())
          return;
        this.used += given.byteLength - entry.byteLength;
        Object.assign(entry, { state: "ready" }, measured(given, checked));
      },
      lose: () => {
        if (end())
          this.useUp(id, entry, "lost");
      }
    };
  }
  release(ref) {
    return this.remove(ref?.$array);
  }
  parse(value) {
    let given = value;
    if (typeof value === "string")
      try {
        given = JSON.parse(value);
      } catch {
      }
    const id = typeof given === "object" && given !== null ? given.$array : void 0;
    if (typeof id !== "string")
      throw new ArrayError("INVALID_INPUT", `${value === "" ? "An empty value" : "The value"} is not an array.`);
    return { $array: id };
  }
  releaseOwner(owner) {
    for (const [id, entry] of this.all)
      if (entry.owner === owner)
        this.remove(id);
  }
  endRun() {
    for (const [id, { keep }] of this.all)
      if (keep === "run")
        this.remove(id);
  }
  clear() {
    this.all.clear();
    this.gone.clear();
    this.used = 0;
  }
  ready(ref) {
    const entry = this.all.get(ref?.$array);
    if (!entry)
      throw new ArrayError("NOT_FOUND", `There is no array ${String(ref?.$array)}. It was deleted, or the project was stopped.`);
    if (entry.state !== "ready") {
      const [code, text2] = PROBLEMS[entry.state];
      throw new ArrayError(code, `The array ${ref.$array} ${text2}.`);
    }
    return entry;
  }
  useUp(id, entry, state) {
    this.used -= entry.byteLength;
    entry.array = void 0;
    entry.state = state;
    this.gone.add(id);
    if (this.gone.size > MAX_REMEMBERED)
      this.remove(this.gone.values().next().value);
  }
  remove(id) {
    const entry = this.all.get(id);
    if (!entry)
      return false;
    if (!this.gone.delete(id))
      this.used -= entry.byteLength;
    return this.all.delete(id);
  }
};
function measured(given, shape) {
  const array = isWhole(given) ? given : given.slice();
  return { array, shape, type: kindOf(array), length: array.length, byteLength: array.byteLength };
}

// node_modules/.pnpm/@kubohiroya+turbowarp-arrays@0.1.0/node_modules/@kubohiroya/turbowarp-arrays/lib-module/port.js
var ARRAYS_PORT = Symbol.for("@kubohiroya/turbowarp-arrays/arrays/v1");
function installArrays(runtime) {
  const existing = Reflect.get(runtime, ARRAYS_PORT);
  if (existing)
    return existing;
  const table = new ArrayTable();
  Object.defineProperty(runtime, ARRAYS_PORT, { value: table, configurable: true });
  runtime.on?.("PROJECT_STOP_ALL", () => table.endRun());
  runtime.on?.("RUNTIME_DISPOSED", () => table.clear());
  runtime.on?.("targetWasRemoved", (target) => {
    if (target)
      table.releaseOwner(target.id);
  });
  return table;
}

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
      opcode: "setTimeLimit",
      blockType: "COMMAND",
      text: "set time limit of tasks to [SECONDS] seconds",
      description: "Tasks that start afterwards, in any sprite, fail with `TIMEOUT` when they take longer, counted from when they begin to run. 0 is no limit. It is 30 seconds when a project is opened.",
      arguments: {
        SECONDS: {
          type: "NUMBER",
          defaultValue: "30"
        }
      }
    },
    {
      opcode: "startInto",
      blockType: "COMMAND",
      text: "start computing [FUNCTION] for [ITEMS] arguments [ARGS] on [ENGINE] into buffer [BUFFER] then call [THEN]",
      description: "Like the other start blocks, but keeps the results in a buffer, for up to 1,048,576 items. The items are a JSON array, `buffer [BUFFER]`, an array of TurboWarp-Arrays, or a count, where every item is its own number from 0. The function to call afterwards gets the name of the buffer as `result`, or empty text after an error. The buffer changes only when the task is done.",
      arguments: {
        FUNCTION: {
          type: "STRING",
          defaultValue: "double"
        },
        ITEMS: {
          type: "STRING",
          defaultValue: "1000"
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
        BUFFER: {
          type: "STRING",
          defaultValue: "results"
        },
        THEN: {
          type: "STRING",
          defaultValue: "show result"
        }
      }
    },
    {
      opcode: "promiseInto",
      blockType: "REPORTER",
      text: "start computing [FUNCTION] for [ITEMS] arguments [ARGS] on [ENGINE] into buffer [BUFFER]",
      description: "Starts the same work and reports a promise for the name of the buffer, to use with the `await` blocks of Named Functions.",
      arguments: {
        FUNCTION: {
          type: "STRING",
          defaultValue: "double"
        },
        ITEMS: {
          type: "STRING",
          defaultValue: "1000"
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
        BUFFER: {
          type: "STRING",
          defaultValue: "results"
        }
      }
    },
    {
      opcode: "setBuffer",
      blockType: "COMMAND",
      text: "set buffer [BUFFER] to [NUMBERS] as [TYPE]",
      description: "Fills a buffer with the numbers of a JSON array, or a copy of another buffer or of an array of TurboWarp-Arrays. Every number has to fit into the type. Buffers are shared by all sprites and are not saved with the project.",
      arguments: {
        BUFFER: {
          type: "STRING",
          defaultValue: "numbers"
        },
        NUMBERS: {
          type: "STRING",
          defaultValue: "[1,2,3]"
        },
        TYPE: {
          type: "STRING",
          defaultValue: "f64",
          menu: "numberTypes"
        }
      }
    },
    {
      opcode: "buffer",
      blockType: "REPORTER",
      text: "buffer [BUFFER]",
      description: "Names a buffer as the items of a start block, so that its numbers never become text.",
      arguments: {
        BUFFER: {
          type: "STRING",
          defaultValue: "numbers"
        }
      }
    },
    {
      opcode: "bufferArray",
      blockType: "REPORTER",
      text: "copy of buffer [BUFFER] as array",
      description: "Makes an array for the blocks of TurboWarp-Arrays and the tasks of TurboWarp-Parallel. The results for the items of a picture or a table have its rows and columns. The copy is deleted when the project stops; the buffer stays.",
      arguments: {
        BUFFER: {
          type: "STRING",
          defaultValue: "results"
        }
      }
    },
    {
      opcode: "bufferItem",
      blockType: "REPORTER",
      text: "number [INDEX] (from 0) of buffer [BUFFER]",
      description: "Reports one number, or true or false. Items are counted from 0, as in the functions. Empty text if there is none.",
      arguments: {
        INDEX: {
          type: "NUMBER",
          defaultValue: "0"
        },
        BUFFER: {
          type: "STRING",
          defaultValue: "results"
        }
      }
    },
    {
      opcode: "bufferLength",
      blockType: "REPORTER",
      text: "length of buffer [BUFFER]",
      description: "Reports how many numbers a buffer has, 0 if there is no such buffer.",
      arguments: {
        BUFFER: {
          type: "STRING",
          defaultValue: "results"
        }
      }
    },
    {
      opcode: "replaceItem",
      blockType: "COMMAND",
      text: "replace number [INDEX] (from 0) of buffer [BUFFER] with [VALUE]",
      description: "Changes one number, converted to the type of the buffer. A task that already started does not see it.",
      arguments: {
        INDEX: {
          type: "NUMBER",
          defaultValue: "0"
        },
        BUFFER: {
          type: "STRING",
          defaultValue: "numbers"
        },
        VALUE: {
          type: "NUMBER",
          defaultValue: "1"
        }
      }
    },
    {
      opcode: "deleteBuffer",
      blockType: "COMMAND",
      text: "delete buffer [BUFFER]",
      description: "Frees the memory of a buffer.",
      arguments: {
        BUFFER: {
          type: "STRING",
          defaultValue: "results"
        }
      }
    },
    {
      opcode: "implement",
      blockType: "COMMAND",
      text: "implement function [FUNCTION] in [LANGUAGE] as [SOURCE]",
      description: "Gives a function a handwritten version: WAT for WebAssembly, WGSL for WebGPU. From then on it is used instead of the blocks by that engine, until the project is closed. Empty text removes it. After an error, which `last compute error` reports with its line, the engine refuses the function.",
      arguments: {
        FUNCTION: {
          type: "STRING",
          defaultValue: "double"
        },
        LANGUAGE: {
          type: "STRING",
          defaultValue: "wat",
          menu: "languages"
        },
        SOURCE: {
          type: "STRING",
          defaultValue: "(func (param $x f64) (result f64) (f64.mul (local.get $x) (f64.const 2)))"
        }
      }
    },
    {
      opcode: "compare",
      blockType: "REPORTER",
      text: "first difference between the blocks of [FUNCTION] and [ENGINE] for [ITEMS] arguments [ARGS] tolerance [TOLERANCE]",
      description: 'Waits while the items are worked out twice: from the blocks in JavaScript, and with the engine, handwritten if there is such a version. Reports empty text if all results agree, otherwise JSON such as `{"item":3,"blocks":5,"engine":6}` or `{"error":"\u2026"}`. The tolerance is relative for results larger than 1; use about 0.00001 for WebGPU with fractions.',
      arguments: {
        FUNCTION: {
          type: "STRING",
          defaultValue: "double"
        },
        ITEMS: {
          type: "STRING",
          defaultValue: "1000"
        },
        ARGS: {
          type: "STRING",
          defaultValue: "{}"
        },
        ENGINE: {
          type: "STRING",
          defaultValue: "wasm",
          menu: "compared"
        },
        TOLERANCE: {
          type: "NUMBER",
          defaultValue: "0"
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
    },
    languages: {
      acceptReporters: true,
      items: [
        {
          text: "WAT",
          value: "wat"
        },
        {
          text: "WGSL",
          value: "wgsl"
        }
      ]
    },
    compared: {
      acceptReporters: true,
      items: [
        {
          text: "WebAssembly",
          value: "wasm"
        },
        {
          text: "WebGPU",
          value: "webgpu"
        }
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
var isHandwritten = (program) => "language" in program;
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
function scratchMod(left, right) {
  const rest = left % right;
  return rest / right < 0 ? rest + right : rest;
}
var degrees = (value) => Math.PI * value / 180;
var tenDigits = (value) => Math.round(value * 1e10) / 1e10;
var scratchMath = {
  abs: Math.abs,
  floor: Math.floor,
  ceiling: Math.ceil,
  sqrt: Math.sqrt,
  round: Math.round,
  sin: (value) => tenDigits(Math.sin(degrees(value))),
  cos: (value) => tenDigits(Math.cos(degrees(value))),
  tan: (value) => {
    const angle = value % 360;
    if (angle === 90 || angle === -270) return Infinity;
    if (angle === -90 || angle === 270) return -Infinity;
    return tenDigits(Math.tan(degrees(angle)));
  },
  asin: (value) => Math.asin(value) * 180 / Math.PI,
  acos: (value) => Math.acos(value) * 180 / Math.PI,
  atan: (value) => Math.atan(value) * 180 / Math.PI,
  ln: Math.log,
  log: (value) => Math.log(value) / Math.LN10,
  "e ^": Math.exp,
  "10 ^": (value) => Math.pow(10, value)
};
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

// src/buffers.ts
var MAX_BUFFER = 1048576;
var MAX_BUFFERED = 16 * MAX_BUFFER;
var ARRAYS = { num: Float64Array, f32: Float32Array, i32: Int32Array, u32: Uint32Array, bool: Uint8Array };
var Buffers = class {
  constructor(arrays) {
    this.arrays = arrays;
    this.all = /* @__PURE__ */ new Map();
  }
  get(name) {
    const entry = this.all.get(name);
    if (!entry) return void 0;
    const { array, shape } = this.arrays.read(entry.ref);
    return { type: entry.type, numbers: array, shape };
  }
  /** What an array of TurboWarp-Arrays holds now. */
  given(value) {
    const { array, shape } = this.arrays.read(this.arrays.parse(value));
    if (array instanceof BigInt64Array || array instanceof BigUint64Array) {
      throw new ComputeError("INVALID_INPUT", "Integers of 64 bits cannot be computed with.");
    }
    return { type: array instanceof Int32Array ? "i32" : array instanceof Uint32Array ? "u32" : void 0, numbers: array, shape };
  }
  /** Copies the numbers, which have to fit into the type. */
  set(name, type, numbers, shape) {
    if (numbers.length > MAX_BUFFER) throw new ComputeError("LIMIT", `${numbers.length} numbers are more than the ${MAX_BUFFER} a buffer can take.`);
    let others = 0;
    for (const [other, { length }] of this.all) if (other !== name) others += length;
    if (others + numbers.length > MAX_BUFFERED) {
      throw new ComputeError("LIMIT", `All buffers together can take ${MAX_BUFFERED} numbers. Delete some of them.`);
    }
    const ref = this.arrays.adopt(ARRAYS[type].from(numbers), { shape, keep: "project" });
    this.delete(name);
    this.all.set(name, { type, ref, length: numbers.length });
  }
  /** A copy for the blocks of TurboWarp-Arrays and other extensions. It ends with the run, as all arrays of blocks do. */
  toArray(name, owner) {
    const buffer = this.get(name);
    if (!buffer) throw noBuffer(name);
    return this.arrays.adopt(buffer.numbers.slice(), { shape: buffer.shape, owner });
  }
  /** Counted from 0. Empty text where there is nothing, as for a list. */
  item(name, index) {
    const buffer = this.get(name);
    const value = buffer?.numbers[index];
    if (value === void 0) return "";
    return buffer.type === "bool" ? value === 1 : value;
  }
  replace(name, index, value) {
    const entry = this.all.get(name);
    if (!entry) return;
    const numbers = this.arrays.edit(entry.ref).array;
    if (numbers[index] === void 0) return;
    const { type } = entry;
    const fitting = type === "bool" ? Number(value !== 0) : fit[type](value);
    if (!isInteger(type) && !Number.isFinite(fitting)) throw new ComputeError("INVALID_INPUT", `${value} does not fit into the buffer ${name}.`);
    numbers[index] = fitting;
  }
  length(name) {
    return this.all.get(name)?.length ?? 0;
  }
  delete(name) {
    const entry = this.all.get(name);
    if (entry) this.arrays.release(entry.ref);
    this.all.delete(name);
  }
  clear() {
    for (const name of [...this.all.keys()]) this.delete(name);
  }
};
var noBuffer = (name) => new ComputeError("INVALID_INPUT", `There is no buffer ${name}.`);

// src/wat.ts
var TYPE_CODES = { i32: 127, i64: 126, f32: 125, f64: 124 };
var WAT_TYPES = { num: "f64", f32: "f32", i32: "i32", u32: "i32", bool: "i32" };
var signatureText = (params, result) => `(${params.join(", ")}) -> ${result || "nothing"}`;
var isList = (item) => item !== void 0 && "items" in item;
function compileError(message, line) {
  return new ComputeError("COMPILE", line === void 0 ? message : `Line ${line}: ${message}`, line === void 0 ? {} : { line });
}
var OPCODES = /* @__PURE__ */ new Map();
function number(first, prefix, names) {
  names.split(" ").forEach((name, index) => OPCODES.set(prefix + name, [first + index]));
}
for (const [type, tests, work] of [["i32", 69, 103], ["i64", 80, 121]]) {
  number(tests, `${type}.`, "eqz eq ne lt_s lt_u gt_s gt_u le_s le_u ge_s ge_u");
  number(work, `${type}.`, "clz ctz popcnt add sub mul div_s div_u rem_s rem_u and or xor shl shr_s shr_u rotl rotr");
}
for (const [type, tests, work] of [["f32", 91, 139], ["f64", 97, 153]]) {
  number(tests, `${type}.`, "eq ne lt gt le ge");
  number(work, `${type}.`, "abs neg ceil floor trunc nearest sqrt add sub mul div min max copysign");
}
number(167, "", "i32.wrap_i64 i32.trunc_f32_s i32.trunc_f32_u i32.trunc_f64_s i32.trunc_f64_u i64.extend_i32_s i64.extend_i32_u i64.trunc_f32_s i64.trunc_f32_u i64.trunc_f64_s i64.trunc_f64_u f32.convert_i32_s f32.convert_i32_u f32.convert_i64_s f32.convert_i64_u f32.demote_f64 f64.convert_i32_s f64.convert_i32_u f64.convert_i64_s f64.convert_i64_u f64.promote_f32 i32.reinterpret_f32 i64.reinterpret_f64 f32.reinterpret_i32 f64.reinterpret_i64 i32.extend8_s i32.extend16_s i64.extend8_s i64.extend16_s i64.extend32_s");
["i32", "i64"].forEach((to, high) => ["f32_s", "f32_u", "f64_s", "f64_u"].forEach((from, low) => OPCODES.set(`${to}.trunc_sat_${from}`, [252, high * 4 + low])));
for (const [name, code] of [["unreachable", 0], ["nop", 1], ["return", 15], ["drop", 26], ["select", 27]]) OPCODES.set(name, [code]);
var WITH_INDEX = {
  br: 12,
  br_if: 13,
  call: 16,
  "local.get": 32,
  "local.set": 33,
  "local.tee": 34
};
var BLOCKS = { block: 2, loop: 3, if: 4 };
var ELSE = 5;
var END = 11;
var VOID = 64;
var BR_TABLE = 14;
var MAX_DEPTH = 500;
function assembleWat(source) {
  let items = parse(source);
  const [first] = items;
  if (items.length === 1 && isList(first) && textOf(first.items[0]) === "module") items = first.items.slice(1);
  const functions = items.map((item) => {
    if (!isList(item) || textOf(item.items[0]) !== "func") {
      const what = isList(item) ? textOf(item.items[0]) ?? "(" : item.text;
      throw compileError(`Only (func \u2026) can stand here, not ${what}.`, item.line);
    }
    return declare(item);
  });
  const names = nameIndex(functions.map(({ made }) => made), "function");
  for (const { made, body, locals } of functions) new Assembler(made, locals, names).run(body);
  return functions.map(({ made }) => made);
}
function parse(source) {
  const top = [];
  const open = [];
  let line = 1;
  const token = /\(;|;;[^\n]*|[()]|"(?:[^"\\\n]|\\.)*"|\n|[^\S\n]+|[^\s()";]+|./gu;
  for (let match = token.exec(source); match; match = token.exec(source)) {
    const [text2] = match;
    if (text2 === "\n") line++;
    else if (text2 === "(;") {
      const start = line;
      let depth = 1;
      while (depth > 0) {
        const next = /\(;|;\)|\n/gu;
        next.lastIndex = token.lastIndex;
        const found = next.exec(source);
        if (!found) throw compileError("This comment has no end.", start);
        if (found[0] === "\n") line++;
        else depth += found[0] === "(;" ? 1 : -1;
        token.lastIndex = next.lastIndex;
      }
    } else if (text2 === "(") {
      const list = { items: [], line };
      (open.at(-1)?.items ?? top).push(list);
      open.push(list);
      if (open.length > MAX_DEPTH) throw compileError("The brackets are nested too deeply.", line);
    } else if (text2 === ")") {
      if (!open.pop()) throw compileError("This ) has no (.", line);
    } else if (!/^(?:\s|;;)/u.test(text2)) (open.at(-1)?.items ?? top).push({ text: text2, line });
  }
  const left = open.at(-1);
  if (left) throw compileError("This ( has no ).", left.line);
  return top;
}
var textOf = (item) => item && "text" in item ? item.text : void 0;
function typeOf2(item) {
  const text2 = textOf(item);
  if (text2 !== void 0 && Object.hasOwn(TYPE_CODES, text2)) return text2;
  throw compileError(`A type must be i32, i64, f32 or f64, not ${text2 ?? "("}.`, item.line);
}
function nameIndex(all, what) {
  const names = /* @__PURE__ */ new Map();
  all.forEach(({ name, line }, index) => {
    if (name === void 0) return;
    if (names.has(name)) throw compileError(`There are two of the ${what} ${name}.`, line);
    names.set(name, index);
  });
  return names;
}
function declare({ items, line }) {
  const rest = items.slice(1);
  const made = { name: void 0, line, params: [], results: [], locals: [], code: [], lines: [] };
  if (textOf(rest[0])?.startsWith("$")) made.name = textOf(rest.shift());
  const names = [];
  const order = ["export", "param", "result", "local"];
  let reached = 0;
  for (; isList(rest[0]); rest.shift()) {
    const [head, ...parts] = rest[0].items;
    const at = order.indexOf(textOf(head) ?? "");
    if (at < 0) break;
    if (at < reached) throw compileError(`(${order[at]} \u2026) must come before (${order[reached]} \u2026).`, rest[0].line);
    reached = at;
    if (at === 0) continue;
    const name = at !== 2 && textOf(parts[0])?.startsWith("$") ? textOf(parts.shift()) : void 0;
    if (name !== void 0 && parts.length !== 1) throw compileError(`${name} needs one type.`, rest[0].line);
    const types = parts.map(typeOf2);
    (at === 1 ? made.params : at === 2 ? made.results : made.locals).push(...types);
    if (at !== 2) names.push(...types.map(() => ({ name, line: rest[0].line })));
  }
  return { made, body: rest, locals: nameIndex(names, "local variable") };
}
var Assembler = class {
  constructor(made, locals, functions) {
    this.made = made;
    this.locals = locals;
    this.functions = functions;
    /** Names of the blocks around, the innermost last. */
    this.labels = [];
    this.items = [];
    this.at = 0;
  }
  run(body) {
    this.sequence(body, this.made.line);
  }
  emit(line, ...code) {
    this.made.lines.push({ at: this.made.code.length, line });
    for (const byte of code) this.made.code.push(byte);
  }
  /** A row of instructions, folded or flat. Flat blocks have to end within the row. */
  sequence(items, line) {
    const outer = [this.items, this.at];
    [this.items, this.at] = [items, 0];
    const open = [];
    while (this.at < items.length) {
      const item = items[this.at++];
      if (isList(item)) {
        this.folded(item);
        continue;
      }
      const { text: text2 } = item;
      if (Object.hasOwn(BLOCKS, text2)) {
        this.begin(item);
        open.push({ line: item.line, canElse: text2 === "if" });
      } else if (text2 === "else" || text2 === "end") {
        const block = open.at(-1);
        if (!block || text2 === "else" && !block.canElse) throw compileError(`This ${text2} belongs to no block.`, item.line);
        if (textOf(items[this.at])?.startsWith("$") && textOf(items[this.at++]) !== this.labels.at(-1)) {
          throw compileError(`This ${text2} names another block.`, item.line);
        }
        if (text2 === "else") {
          block.canElse = false;
          this.emit(item.line, ELSE);
        } else {
          open.pop();
          this.finish(item.line);
        }
      } else this.plain(item, []);
    }
    const left = open.at(-1);
    if (left) throw compileError("This block has no end.", left.line ?? line);
    [this.items, this.at] = outer;
  }
  begin(head) {
    this.labels.push(textOf(this.items[this.at])?.startsWith("$") ? textOf(this.items[this.at++]) : void 0);
    let type = VOID;
    const next = this.items[this.at];
    if (isList(next) && textOf(next.items[0]) === "result") {
      if (next.items.length !== 2) throw compileError("A block has one result at most.", next.line);
      type = TYPE_CODES[typeOf2(next.items[1])];
      this.at++;
    }
    this.emit(head.line, BLOCKS[head.text], type);
  }
  finish(line) {
    this.labels.pop();
    this.emit(line, END);
  }
  folded(list) {
    const [head, ...rest] = list.items;
    if (!head || isList(head)) throw compileError("An instruction must stand after (.", list.line);
    if (!Object.hasOwn(BLOCKS, head.text)) {
      const operands = rest.filter(isList);
      const from = rest.findIndex(isList);
      if (from >= 0 && rest.slice(from).some((item) => !isList(item))) {
        throw compileError(`What ${head.text} works on must be in brackets.`, list.line);
      }
      this.plain(head, operands, rest.filter((item) => !isList(item)));
      return;
    }
    const outer = [this.items, this.at];
    [this.items, this.at] = [rest, 0];
    if (head.text !== "if") {
      this.begin(head);
      this.sequence(rest.slice(this.at), list.line);
    } else {
      const isPart = (item, name) => isList(item) && textOf(item.items[0]) === name;
      const then = rest.findIndex((item) => isPart(item, "then"));
      if (then < 0) throw compileError("This if has no (then \u2026).", list.line);
      const label = textOf(rest[0])?.startsWith("$") ? 1 : 0;
      const start = label + (rest[label] && isPart(rest[label], "result") ? 1 : 0);
      this.sequence(rest.slice(start, then), list.line);
      this.begin(head);
      const otherwise = rest[then + 1];
      if (rest.length > then + 2 || otherwise && !isPart(otherwise, "else")) {
        throw compileError("After (then \u2026) there can only be one (else \u2026).", list.line);
      }
      this.sequence(rest[then].items.slice(1), list.line);
      if (otherwise) {
        this.emit(otherwise.line, ELSE);
        this.sequence(otherwise.items.slice(1), otherwise.line);
      }
    }
    this.finish(list.line);
    [this.items, this.at] = outer;
  }
  /** One instruction. What follows it is given when it is folded, and otherwise read from the row. */
  plain({ text: text2, line }, operands, given) {
    const next = () => {
      const item = given ? given.shift() : this.items[this.at++];
      if (!item || isList(item)) throw compileError(`Something is missing after ${text2}.`, line);
      return item;
    };
    let code;
    const simple = OPCODES.get(text2);
    if (simple) code = simple;
    else if (Object.hasOwn(WITH_INDEX, text2)) code = [WITH_INDEX[text2], ...unsigned(this.index(text2, next()))];
    else if (text2 === "br_table") {
      const isTarget = (item) => /^(?:\$|\d)/u.test(textOf(item) ?? "");
      const targets = [this.index("br", next())];
      while (isTarget(given ? given[0] : this.items[this.at])) targets.push(this.index("br", next()));
      code = [BR_TABLE, ...unsigned(targets.length - 1), ...targets.flatMap(unsigned)];
    } else if (/^[if](?:32|64)\.const$/u.test(text2)) code = constant(text2.slice(0, 3), next());
    else throw compileError(`${text2} cannot be used here.`, line);
    if (given?.length) throw compileError(`${given[0].text} cannot stand after ${text2}.`, line);
    for (const operand of operands) this.folded(operand);
    this.emit(line, ...code);
  }
  index(instruction, { text: text2, line }) {
    if (/^\d+$/u.test(text2)) return Number(text2) >>> 0;
    const found = instruction === "call" ? this.functions.get(text2) : instruction.startsWith("local") ? this.locals.get(text2) : this.labels.includes(text2) ? this.labels.length - 1 - this.labels.lastIndexOf(text2) : void 0;
    if (found === void 0) throw compileError(`There is no ${text2} here.`, line);
    return found;
  }
};
function constant(type, { text: text2, line }) {
  const plain = text2.replace(/(?<=[\da-f])_(?=[\da-f])/giu, "");
  const wrong = () => compileError(`${text2} is not a number of the type ${type}.`, line);
  if (type === "i32" || type === "i64") {
    const match = /^([+-]?)(\d+|0x[\da-f]+)$/iu.exec(plain);
    if (!match) throw wrong();
    const bits = type === "i32" ? 32 : 64;
    const value2 = BigInt(match[2]) * (match[1] === "-" ? -1n : 1n);
    if (value2 < -(1n << BigInt(bits - 1)) || value2 >= 1n << BigInt(bits)) throw wrong();
    return [type === "i32" ? 65 : 66, ...signed(BigInt.asIntN(bits, value2))];
  }
  const special = /^([+-]?)(inf|nan)$/u.exec(plain);
  if (!special && !/^[+-]?(?:\d+\.?\d*(?:e[+-]?\d+)?|0x[\da-f]+)$/iu.test(plain)) throw wrong();
  const size = special ? special[2] === "inf" ? Infinity : NaN : Number(plain.replace(/^[+-]/u, ""));
  const value = plain.startsWith("-") ? -size : size;
  const bytes = type === "f32" ? new Uint8Array(Float32Array.of(value).buffer) : new Uint8Array(Float64Array.of(value).buffer);
  if (!special && !Number.isFinite(type === "f32" ? Math.fround(value) : value)) throw wrong();
  return [type === "f32" ? 67 : 68, ...bytes];
}
function unsigned(value) {
  const bytes = [];
  do {
    const low = value & 127;
    value >>>= 7;
    bytes.push(value ? low | 128 : low);
  } while (value);
  return bytes;
}
function signed(value) {
  const bytes = [];
  for (; ; ) {
    const low = Number(value & 127n);
    value >>= 7n;
    if (value === (low & 64 ? -1n : 0n)) return [...bytes, low];
    bytes.push(low | 128);
  }
}

// src/engine-wasm.ts
var F64 = 124;
var F32 = 125;
var I32 = 127;
var VOID2 = 64;
var GET = 32;
var SET = 33;
var TEE = 34;
var CALL = 16;
var END2 = 11;
var RETURN = 15;
var UNREACHABLE = 0;
var BLOCK = 2;
var LOOP = 3;
var IF = 4;
var ELSE2 = 5;
var BR = 12;
var BR_IF = 13;
var SELECT = 27;
var I32_CONST = 65;
var I32_EQZ = 69;
var I32_GE = 78;
var I32_ADD = 106;
var I32_AND = 113;
var I32_OR = 114;
var F64_EQ = 97;
var F64_NE = 98;
var F64_LT = 99;
var F64_GT = 100;
var F64_GE = 102;
var F64_ADD = 160;
var F64_SUB = 161;
var F64_COPYSIGN = 166;
var F64_OF_I32 = 183;
var NATIVE = { abs: 153, ceiling: 155, floor: 156, sqrt: 159 };
var ARITHMETIC = { add: F64_ADD, subtract: F64_SUB, multiply: 162, divide: 163 };
var COMPARISON = { lt: F64_LT, gt: F64_GT, equals: F64_EQ };
var PROMOTE = 187;
var DEMOTE = 182;
var F32_EQ = 91;
var F32_NE = 92;
var NATIVE32 = { abs: 139, ceiling: 141, floor: 142, sqrt: 145 };
var ARITHMETIC32 = { add: 146, subtract: 147, multiply: 148, divide: 149 };
var I32_NE = 71;
var I32_LT = 72;
var I32_SUB = 107;
var I32_XOR = 115;
var I32_REM = 111;
var U32_REM = 112;
var INTEGER = { add: I32_ADD, subtract: I32_SUB, multiply: 108 };
var INTEGER_COMPARISON = { i32: { lt: I32_LT, gt: 74, equals: 70 }, u32: { lt: 73, gt: 75, equals: 70 } };
var BITS = { and: I32_AND, or: I32_OR, xor: I32_XOR, left: 116 };
var F64_ABS = 153;
var I32_OF_F64 = 170;
var U32_OF_F64 = 171;
var F64_OF_U32 = 184;
var TO_F64 = { num: [], f32: [PROMOTE], i32: [F64_OF_I32], u32: [F64_OF_U32], bool: [F64_OF_I32] };
var OF_F64 = {
  num: [],
  f32: [DEMOTE],
  i32: [I32_OF_F64],
  u32: [U32_OF_F64],
  bool: [I32_OF_F64]
};
function compileWasm(kernel) {
  const { program, bindings } = kernel;
  if (isHandwritten(program)) return compileHandwritten({ program, bindings });
  const imported = [];
  const importIndex = (name, arity, apply) => {
    const found = imported.findIndex((entry) => entry.name === name);
    return found >= 0 ? found : imported.push({ name, arity, apply }) - 1;
  };
  const functions = [...program.functions, program];
  const compileAll = () => functions.map((body) => ({
    params: body.params.map(({ type }) => wasmType(type)),
    results: [wasmType(body.result)],
    body: compileFunction(body, importIndex, (index) => imported.length + index)
  }));
  compileAll();
  const compiled = compileAll();
  return {
    bytes: assemble(kernel, compiled, imported, functions.length - 1, program.outer),
    imports: Object.fromEntries(imported.map(({ name, apply }) => [name, apply]))
  };
}
function compileHandwritten({ program, bindings }) {
  const functions = assembleWat(program.source);
  const at = functions.length === 1 ? 0 : functions.findIndex(({ name }) => name === "$kernel");
  if (at < 0) throw compileError(functions.length ? "One of the functions must have the name $kernel." : "There is no function.");
  const { params, results, line } = functions[at];
  const found = signatureText(params, results.join(" "));
  const expected = signatureText(program.params.map(({ type }) => WAT_TYPES[type]), WAT_TYPES[program.result]);
  if (found !== expected) throw compileError(`The function is ${found}, but its definition needs ${expected}.`, line);
  const compiled = functions.map((made) => ({
    params: made.params.map((type) => TYPE_CODES[type]),
    results: made.results.map((type) => TYPE_CODES[type]),
    body: functionBody(made.locals.map((type) => TYPE_CODES[type]), made.code)
  }));
  const map = { end: 0 };
  const bytes = assemble({ program, bindings }, compiled, [], at, 0, map);
  return {
    bytes,
    imports: {},
    lineAt(offset) {
      let end = map.end;
      for (let index = functions.length - 1; index >= 0; index--) {
        const start = end - compiled[index].body.length;
        const { code, lines, line: first } = functions[index];
        if (offset >= start) return lines.filter(({ at: from }) => end - 1 - code.length + from <= offset).at(-1)?.line ?? first;
        end = start;
      }
      return void 0;
    }
  };
}
function checkWat(program) {
  const { bytes, lineAt } = compileWasm({ program, bindings: program.params.map((_, arg) => ({ arg })) });
  if (WebAssembly.validate(bytes)) return;
  let message = "The function is not valid WebAssembly.";
  try {
    new WebAssembly.Module(bytes);
  } catch (error) {
    message = String(error.message);
  }
  const offset = /@\+(\d+)/u.exec(message)?.[1];
  const detail = message.replace(/^.*?failed: /u, "").replace(/ @\+\d+$/u, "");
  throw compileError(detail, offset === void 0 ? void 0 : lineAt?.(Number(offset)));
}
var wasmType = (type) => type === "num" ? F64 : type === "f32" ? F32 : I32;
function assemble({ program: { params, result }, bindings }, functions, imported, kernel, outerCount, place) {
  const argCount = bindings.reduce((most, binding) => typeof binding === "object" ? Math.max(most, binding.arg + 1) : most, 0);
  const at = 4 + argCount + outerCount;
  const outer = Array.from({ length: outerCount }, (_, index) => index);
  const position = [GET, 1, GET, ...u32(at), F64_OF_I32, F64_ADD];
  const pass = bindings.flatMap((binding, index) => {
    const value = binding === "index" ? position : binding === "item" ? [GET, 2, 43, 3, 0] : [GET, ...u32(4 + binding.arg)];
    return [...value, ...OF_F64[params[index].type]];
  });
  const advance = (local, by) => [GET, ...u32(local), I32_CONST, by, I32_ADD, SET, ...u32(local)];
  const checked = !place || !["num", "f32"].includes(result) ? [] : [
    TEE,
    ...u32(at + 1),
    GET,
    ...u32(at + 1),
    F64_SUB,
    ...f64(0),
    F64_NE,
    IF,
    VOID2,
    UNREACHABLE,
    END2,
    GET,
    ...u32(at + 1)
  ];
  const mapBody = functionBody([I32, F64], [
    ...outer.flatMap((index) => [GET, ...u32(4 + argCount + index), 36, ...u32(1 + index)]),
    BLOCK,
    VOID2,
    LOOP,
    VOID2,
    GET,
    ...u32(at),
    GET,
    0,
    I32_GE,
    BR_IF,
    1,
    GET,
    ...u32(at),
    36,
    0,
    GET,
    3,
    ...pass,
    CALL,
    ...u32(imported.length + kernel),
    ...TO_F64[result],
    ...checked,
    57,
    3,
    0,
    ...advance(2, 8),
    ...advance(3, 8),
    ...advance(at, 1),
    BR,
    0,
    END2,
    END2
  ]);
  const types = [
    functionType([F64], [F64]),
    functionType([F64, F64], [F64]),
    ...functions.map((made) => functionType(made.params, made.results)),
    functionType([I32, F64, I32, I32, ...Array(argCount + outerCount).fill(F64)], [])
  ];
  const bytes = new Uint8Array([
    0,
    97,
    115,
    109,
    1,
    0,
    0,
    0,
    ...section(1, types),
    ...section(2, imported.map(({ name, arity }) => [...text("m"), ...text(name), 0, arity - 1])),
    ...section(3, [...functions, "map"].map((_, index) => u32(2 + index))),
    ...section(5, [[0, 1]]),
    ...section(6, [[I32, 1, I32_CONST, 0, END2], ...outer.map(() => [F64, 1, ...f64(0), END2])]),
    ...section(7, [
      [...text("map"), 0, ...u32(imported.length + functions.length)],
      [...text("memory"), 2, 0],
      [...text("at"), 3, 0]
    ]),
    ...section(10, [...functions.map(({ body }) => body), mapBody])
  ]);
  if (place) place.end = bytes.length - mapBody.length;
  return bytes;
}
function compileFunction({ params, locals, body }, importIndex, functionIndex) {
  const firstLocal = params.length;
  const x = firstLocal + locals.length, y = x + 1, z = x + 2, single = x + 3, m = x + 4, n = x + 5;
  let counters = 0;
  const finite = (node) => {
    const value = expression(node);
    if (typeOf(node) === "f32") {
      return [
        ...value,
        TEE,
        ...u32(single),
        GET,
        ...u32(single),
        ARITHMETIC32.subtract,
        ...f32(0),
        F32_NE,
        IF,
        VOID2,
        UNREACHABLE,
        END2,
        GET,
        ...u32(single)
      ];
    }
    if (typeOf(node) !== "num") return value;
    return [...value, TEE, ...u32(x), GET, ...u32(x), F64_SUB, ...f64(0), F64_NE, IF, VOID2, UNREACHABLE, END2, GET, ...u32(x)];
  };
  const usable = (value) => {
    const code2 = expression(value);
    if (alwaysNumber(value)) return code2;
    if (typeOf(value) === "f32") {
      return [...code2, SET, ...u32(single), GET, ...u32(single), ...f32(0), GET, ...u32(single), GET, ...u32(single), F32_EQ, SELECT];
    }
    return [...code2, SET, ...u32(x), GET, ...u32(x), ...f64(0), GET, ...u32(x), GET, ...u32(x), F64_EQ, SELECT];
  };
  const wide = (value) => [...usable(value), ...TO_F64[typeOf(value)]];
  function expression(node) {
    switch (node.op) {
      case "const":
        return node.type === "f32" ? f32(node.value) : node.type === "i32" || node.type === "u32" ? i32(node.value) : f64(node.value);
      case "true":
        return [I32_CONST, 1];
      case "false":
        return [I32_CONST, 0];
      case "param":
        return [GET, ...u32(node.index)];
      case "local":
        return [GET, ...u32(firstLocal + node.index)];
      case "number":
        return [...expression(node.value), ...isInteger(typeOf(node)) ? [] : [F64_OF_I32, ...OF_F64[typeOf(node)]]];
      case "convert":
        return convert(node.value, node.type);
      case "outer":
        return [35, ...u32(1 + node.index)];
      case "checked":
        return [
          ...finite(node.value),
          ...!node.whole ? [] : typeOf(node) === "f32" ? [NATIVE32.floor, GET, ...u32(single), F32_NE, IF, VOID2, UNREACHABLE, END2, GET, ...u32(single)] : [NATIVE.floor, GET, ...u32(x), F64_NE, IF, VOID2, UNREACHABLE, END2, GET, ...u32(x)]
        ];
      case "call":
        return [...node.args.flatMap(expression), CALL, ...u32(functionIndex(node.index))];
      case "not":
        return [...expression(node.value), I32_EQZ];
      case "and":
        return [...expression(node.left), ...expression(node.right), I32_AND];
      case "or":
        return [...expression(node.left), ...expression(node.right), I32_OR];
      case "add":
      case "subtract":
      case "multiply":
      case "divide":
        return [...usable(node.left), ...usable(node.right), isInteger(typeOf(node)) && node.op !== "divide" ? INTEGER[node.op] : typeOf(node) === "f32" ? ARITHMETIC32[node.op] : ARITHMETIC[node.op]];
      case "mod": {
        const type = typeOf(node);
        if (type === "u32") return [...expression(node.left), ...expression(node.right), U32_REM];
        if (type === "i32") {
          return [
            ...expression(node.left),
            ...expression(node.right),
            TEE,
            ...u32(m),
            I32_REM,
            TEE,
            ...u32(n),
            GET,
            ...u32(m),
            I32_ADD,
            GET,
            ...u32(n),
            GET,
            ...u32(n),
            I32_CONST,
            0,
            I32_NE,
            GET,
            ...u32(n),
            GET,
            ...u32(m),
            I32_XOR,
            I32_CONST,
            0,
            I32_LT,
            I32_AND,
            SELECT
          ];
        }
        return [...wide(node.left), ...wide(node.right), CALL, ...u32(importIndex("mod", 2, scratchMod)), ...OF_F64[type]];
      }
      case "bits":
        return [
          ...expression(node.left),
          ...expression(node.right),
          node.name === "right" ? node.type === "i32" ? 117 : 118 : BITS[node.name]
        ];
      case "math": {
        const type = typeOf(node);
        if (isInteger(type)) {
          return [I32_CONST, 0, ...expression(node.value), TEE, ...u32(n), I32_SUB, GET, ...u32(n), GET, ...u32(n), I32_CONST, 0, I32_LT, SELECT];
        }
        const native = (type === "f32" ? NATIVE32 : NATIVE)[node.name];
        if (native !== void 0) return [...usable(node.value), native];
        if (node.name === "round") {
          return [
            ...wide(node.value),
            TEE,
            ...u32(y),
            NATIVE.floor,
            TEE,
            ...u32(z),
            ...f64(1),
            F64_ADD,
            GET,
            ...u32(z),
            GET,
            ...u32(y),
            GET,
            ...u32(z),
            F64_SUB,
            ...f64(0.5),
            F64_GE,
            SELECT,
            GET,
            ...u32(y),
            F64_COPYSIGN,
            ...OF_F64[type]
          ];
        }
        return [...wide(node.value), CALL, ...u32(importIndex(node.name, 1, scratchMath[node.name])), ...OF_F64[type]];
      }
      case "lt":
      case "gt":
      case "equals": {
        const type = typeOf(node.left);
        if (isInteger(type)) return [...expression(node.left), ...expression(node.right), INTEGER_COMPARISON[type][node.op]];
        const code2 = [...expression(node.left), ...TO_F64[type], ...expression(node.right), ...TO_F64[type]];
        if (alwaysNumber(node.left) && alwaysNumber(node.right)) return [...code2, COMPARISON[node.op]];
        return [
          ...code2,
          SET,
          ...u32(y),
          SET,
          ...u32(x),
          GET,
          ...u32(x),
          GET,
          ...u32(x),
          F64_NE,
          GET,
          ...u32(y),
          GET,
          ...u32(y),
          F64_NE,
          I32_OR,
          IF,
          VOID2,
          UNREACHABLE,
          END2,
          GET,
          ...u32(x),
          GET,
          ...u32(y),
          COMPARISON[node.op]
        ];
      }
    }
  }
  function convert(value, type) {
    const from = typeOf(value);
    if (isInteger(type)) {
      if (isInteger(from)) return expression(value);
      return [
        ...expression(value),
        ...TO_F64[from],
        TEE,
        ...u32(x),
        F64_ABS,
        ...f64(2 ** 31),
        F64_LT,
        IF,
        I32,
        GET,
        ...u32(x),
        I32_OF_F64,
        ELSE2,
        GET,
        ...u32(x),
        CALL,
        ...u32(importIndex("i32", 1, fit.i32)),
        I32_OF_F64,
        END2
      ];
    }
    return from === type ? expression(value) : [...expression(value), ...TO_F64[from], ...OF_F64[type]];
  }
  const stack = (statements) => statements.flatMap(statement);
  function statement(node) {
    switch (node.op) {
      case "set":
        return [...expression(node.value), SET, ...u32(firstLocal + node.index)];
      case "if":
        return [
          ...expression(node.condition),
          IF,
          VOID2,
          ...stack(node.then),
          ...node.otherwise.length ? [ELSE2, ...stack(node.otherwise)] : [],
          END2
        ];
      case "until":
        return [
          BLOCK,
          VOID2,
          LOOP,
          VOID2,
          ...expression(node.condition),
          BR_IF,
          1,
          ...stack(node.body),
          BR,
          0,
          END2,
          END2
        ];
      case "repeat": {
        const left = n + 1 + counters++;
        return [
          ...usable(node.times),
          SET,
          ...u32(left),
          BLOCK,
          VOID2,
          LOOP,
          VOID2,
          GET,
          ...u32(left),
          ...f64(0.5),
          F64_GE,
          I32_EQZ,
          BR_IF,
          1,
          ...stack(node.body),
          GET,
          ...u32(left),
          ...f64(1),
          F64_SUB,
          SET,
          ...u32(left),
          BR,
          0,
          END2,
          END2
        ];
      }
      case "return":
        return [...finite(node.value), RETURN];
    }
  }
  const code = stack(body);
  return functionBody([...locals.map(wasmType), F64, F64, F64, F32, I32, I32, ...Array(counters).fill(F64)], [...code, UNREACHABLE]);
}
function alwaysNumber(value) {
  if (["const", "param", "number", "outer", "checked", "call"].includes(value.op)) return true;
  if (value.op === "convert") return alwaysNumber(value.value) || isInteger(value.type);
  if (isInteger(typeOf(value))) return true;
  return value.op === "math" && ["abs", "floor", "ceiling", "round"].includes(value.name);
}
function u32(value) {
  const bytes = [];
  do {
    const low = value & 127;
    value >>>= 7;
    bytes.push(value ? low | 128 : low);
  } while (value);
  return bytes;
}
var f64 = (value) => [68, ...new Uint8Array(new Float64Array([value]).buffer)];
var f32 = (value) => [67, ...new Uint8Array(new Float32Array([value]).buffer)];
function i32(value) {
  const bytes = [I32_CONST];
  value |= 0;
  for (; ; ) {
    const low = value & 127;
    value >>= 7;
    if (value === (low & 64 ? -1 : 0)) return [...bytes, low];
    bytes.push(low | 128);
  }
}
var text = (value) => {
  const bytes = [...value].map((character) => character.charCodeAt(0));
  return [...u32(bytes.length), ...bytes];
};
var functionType = (params, results) => [96, ...u32(params.length), ...params, ...u32(results.length), ...results];
function functionBody(locals, code) {
  const content = [...u32(locals.length), ...locals.flatMap((type) => [1, type]), ...code, END2];
  return [...u32(content.length), ...content];
}
function section(id, entries) {
  if (entries.length === 0) return [];
  const content = [...u32(entries.length), ...entries.flat()];
  return [id, ...u32(content.length), ...content];
}

// src/handwritten-wgsl.ts
var WGSL_TYPES = { num: "f32", f32: "f32", i32: "i32", u32: "u32", bool: "bool" };
var RESERVED = "compute_";
function readWgsl(source) {
  const tokens = tokenize(source);
  const text2 = (index) => tokens[index]?.text;
  tokens.forEach(({ text: word, line }, index) => {
    if (word === "@") throw compileError("Attributes (@\u2026) cannot be used here.", line);
    if (["enable", "requires", "diagnostic", "override"].includes(word)) throw compileError(`${word} cannot be used here.`, line);
    if (word.startsWith(RESERVED)) throw compileError(`Names cannot begin with ${RESERVED}.`, line);
    if (word === "var" && text2(index + 1) === "<" && !["private", "function"].includes(text2(index + 2) ?? "")) {
      throw compileError(`Memory of the kind ${text2(index + 2)} cannot be used here.`, line);
    }
  });
  const start = tokens.findIndex(({ text: word }, index) => word === "fn" && text2(index + 1) === "kernel");
  if (start < 0) throw compileError("There is no fn kernel.");
  const end = tokens.findIndex(({ text: word }, index) => index > start && word === "{");
  if (end < 0) throw compileError("This fn has no {.", tokens[start].line);
  const close = tokens.findIndex(({ text: word }, index) => index > start && word === ")");
  const words = (from, to) => tokens.slice(from, to).map((token) => token.text);
  const params = words(start + 3, close).join(" ").split(",").map((param) => param.split(":")[1]?.trim() ?? "").filter(Boolean);
  return { params, result: text2(close + 1) === "->" ? words(close + 2, end).join("") : "" };
}
function tokenize(source) {
  const tokens = [];
  let line = 1;
  const token = /\/\*|\/\/[^\n]*|\n|[^\S\n]+|[\p{L}_][\p{L}\p{N}_]*|[\d.][\w.]*|->|./gu;
  for (let match = token.exec(source); match; match = token.exec(source)) {
    const [text2] = match;
    if (text2 === "\n") line++;
    else if (text2 === "/*") {
      const start = line;
      for (let depth = 1; depth > 0; ) {
        const next = /\/\*|\*\/|\n/gu;
        next.lastIndex = token.lastIndex;
        const found = next.exec(source);
        if (!found) throw compileError("This comment has no end.", start);
        if (found[0] === "\n") line++;
        else depth += found[0] === "/*" ? 1 : -1;
        token.lastIndex = next.lastIndex;
      }
    } else if (!/^(?:\s|\/\/)/u.test(text2)) tokens.push({ text: text2, line });
  }
  return tokens;
}

// src/engine-wgsl.ts
var wgslType = (type) => WGSL_TYPES[type];
function writtenText({ source, params, result }) {
  const written = readWgsl(source);
  const found = signatureText(written.params, written.result);
  const expected = signatureText(params.map(({ type }) => wgslType(type)), wgslType(result));
  if (found !== expected) throw compileError(`kernel is ${found}, but the definition of the function needs ${expected}.`);
  return source;
}
function checkWgsl(program) {
  writtenText(program);
}

// src/conversion-notes.ts
var CONVERSION_NOTES_PORT = Symbol.for("@kubohiroya/turbowarp-compute/conversion-notes/v1");
var STARTS = /* @__PURE__ */ new Set(["startItems", "startCount", "startInto", "promiseItems", "promiseCount", "promiseInto"]);
function typed(block, name, blocks) {
  const inside = blocks[block.inputs?.[name]?.block ?? ""];
  if (!inside || inside.opcode !== "text" && !inside.shadow) return void 0;
  return String(Object.values(inside.fields ?? {})[0]?.value ?? "");
}
function readUses(targets, extensionId) {
  const starts = [];
  const written = /* @__PURE__ */ new Set();
  const key = ({ callee, targetId }, language = "") => JSON.stringify([callee, targetId, language]);
  for (const { id: targetId, blocks: { _blocks: blocks } } of targets) {
    for (const block of Object.values(blocks)) {
      if (!block.opcode.startsWith(`${extensionId}_`)) continue;
      const name = block.opcode.slice(extensionId.length + 1);
      const starting = STARTS.has(name);
      if (!starting && name !== "compare" && name !== "implement") continue;
      const callee = typed(block, "FUNCTION", blocks);
      if (!callee) continue;
      if (name === "implement") {
        const language = typed(block, "LANGUAGE", blocks);
        if (typed(block, "SOURCE", blocks)?.trim() === "") continue;
        for (const each of language === void 0 ? ["wat", "wgsl"] : [language]) written.add(key({ callee, targetId }, each));
        continue;
      }
      const engine = starting ? typed(block, "ENGINE", blocks) : "js";
      starts.push({ callee, targetId, language: engine === "js" ? void 0 : engine === "webgpu" ? "wgsl" : "wat" });
    }
  }
  const uses = /* @__PURE__ */ new Map();
  for (const { language, ...use } of starts) {
    if (language === void 0 || !written.has(key(use, language))) uses.set(key(use), use);
  }
  return [...uses.values()];
}
function noteText(callee, error, locale) {
  const { reason, japanese } = error.place;
  return /^ja(?:-|$)/iu.test(locale) ? `\u95A2\u6570 ${callee} \u3092\u8A08\u7B97\u7528\u306B\u5909\u63DB\u3067\u304D\u307E\u305B\u3093\uFF1A${japanese ?? error.message}` : `${callee} cannot be converted for computing: ${reason ?? error.message}`;
}

// src/function-port.ts
var FUNCTION_CALLS_PORT = Symbol.for("@kubohiroya/turbowarp-named-functions/function-calls/v1");
var CALL_BLOCKS_PORT = Symbol.for("@kubohiroya/turbowarp-named-functions/call-blocks/v1");
async function callFunction(port, callee, args, targetId) {
  try {
    if (!port.callResult) {
      if (!port.call) throw new Error("This version of TurboWarp-Named-Functions offers no way to call it.");
      await port.call(callee, args, targetId);
      return void 0;
    }
    const result = await port.callResult(callee, args, targetId);
    return result.ok || result.code === "CANCELLED" ? void 0 : result.message;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

// src/lower.ts
var ARITHMETIC2 = {
  operator_add: "add",
  operator_subtract: "subtract",
  operator_multiply: "multiply",
  operator_divide: "divide",
  operator_mod: "mod"
};
var COMPARISON2 = { operator_lt: "lt", operator_gt: "gt", operator_equals: "equals" };
var LITERALS = /* @__PURE__ */ new Set(["math_number", "math_integer", "math_whole_number", "math_positive_number", "math_angle", "text"]);
var LOCAL = {
  set: "lmsTempVars2_setThreadVariable",
  change: "lmsTempVars2_changeThreadVariable",
  get: "lmsTempVars2_getThreadVariable"
};
var CONVERT = `${extensionConfig.id}_convertNumber`;
var BITS2 = `${extensionConfig.id}_bitwise`;
var BIT_OPERATIONS = { AND: "and", OR: "or", XOR: "xor", "<<": "left", ">>": "right" };
var NUMBER_TYPES = { i32: "i32", u32: "u32", f32: "f32", f64: "num" };
var FORMATS = {
  integer: { int32: "i32", uint32: "u32" },
  number: { float: "f32", double: "f64" }
};
var MAX_BLOCKS = 5e3;
var MAX_DEPTH2 = 200;
var NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/iu;
function formatOf(rule, what, japanese) {
  if (rule?.format === void 0) return void 0;
  const formats = FORMATS[String(rule.type)] ?? {};
  const found = Object.hasOwn(formats, String(rule.format)) ? formats[String(rule.format)] : void 0;
  if (found) return found;
  const format = JSON.stringify(rule.format);
  throw new ComputeError("NOT_CONVERTIBLE", `${what} has the format ${format}, but an integer can only be int32 or uint32, and a number float or double.`, {
    japanese: `${japanese}\u306E format \u306F ${format} \u3067\u3059\u304C\u3001\u4F7F\u3048\u308B\u306E\u306F integer \u306A\u3089 int32\u30FBuint32\u3001number \u306A\u3089 float\u30FBdouble \u3060\u3051\u3067\u3059`
  });
}
function parametersOf(source) {
  const properties = source.parameters.properties ?? {};
  return Object.entries(properties).map(([name, rule]) => {
    const type = rule?.type;
    if (type === "boolean") return { name, type: "bool" };
    if (type === "number" || type === "integer") return { name, type: NUMBER_TYPES[formatOf(rule, `Argument ${name} of ${source.name}`, `${source.name} \u306E\u5F15\u6570 ${name}`) ?? "f64"] };
    throw new ComputeError("NOT_CONVERTIBLE", `Argument ${name} of ${source.name} must be a number or a boolean.`, {
      japanese: `${source.name} \u306E\u5F15\u6570 ${name} \u306F\u3001\u6570\u304B\u771F\u507D\u5024\u3067\u306A\u3051\u308C\u3070\u306A\u308A\u307E\u305B\u3093`
    });
  });
}
function returnTypeOf(source) {
  const returned = formatOf(source.returns, `The result of ${source.name}`, `${source.name} \u306E\u623B\u308A\u5024`);
  return returned && NUMBER_TYPES[returned];
}
function wantsDouble({ parameters, returns }) {
  const rules = Object.values(parameters.properties ?? {});
  return [...rules, returns].some((rule) => rule?.format === "double");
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
    this.promised = returnTypeOf(source);
    if (wantsDouble(source)) shared.double = true;
    this.blocks = shared.project.blocksOf(source.targetId);
    this.port = shared.project.port;
  }
  run() {
    const key = keyOf(this.source);
    this.shared.known.set(key, "converting");
    const hat = this.blocks[this.source.blockId];
    if (!hat) throw new ComputeError("NOT_CONVERTIBLE", `The script of ${this.source.name} is gone.`, { japanese: `${this.source.name} \u306E\u30B9\u30AF\u30EA\u30D7\u30C8\u304C\u3042\u308A\u307E\u305B\u3093` });
    const { statements, returns } = this.stack(hat.next, /* @__PURE__ */ new Set(), 0);
    if (!returns || this.result === void 0) {
      this.fail(hat, "Not every way through the function ends in a return block", "\u300C\u8FD4\u3059\u300D\u306B\u7740\u304B\u305A\u306B\u7D42\u308F\u308B\u9053\u7B4B\u304C\u3042\u308A\u307E\u3059");
    }
    const returned = this.source.returns?.type;
    if (returned !== void 0 && (this.result === "bool" ? returned !== "boolean" : returned !== "number" && returned !== "integer")) {
      throw new ComputeError("NOT_CONVERTIBLE", `${this.source.name} is defined to return ${JSON.stringify(returned)}, but its blocks return a ${this.result === "bool" ? "boolean" : "number"}.`, {
        japanese: `${this.source.name} \u306E\u623B\u308A\u5024\u306E\u578B\u306F ${JSON.stringify(returned)} \u3067\u3059\u304C\u3001\u30D6\u30ED\u30C3\u30AF\u306F${this.result === "bool" ? "\u771F\u507D\u5024" : "\u6570"}\u3092\u8FD4\u3057\u3066\u3044\u307E\u3059`
      });
    }
    return {
      params: this.params,
      locals: [...this.locals.values()].map(({ type }) => type),
      result: this.result,
      body: statements
    };
  }
  fail(block, reason, japanese) {
    throw new ComputeError("NOT_CONVERTIBLE", `${reason} (block ${block.id}, ${block.opcode}).`, {
      targetId: this.source.targetId,
      blockId: block.id,
      reason,
      japanese
    });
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
        if (known && known !== "bool" && typeOf(value) !== "bool") value = this.bring(block, value, known, [`The thread variable ${name}`, `\u30B9\u30EC\u30C3\u30C9\u5909\u6570 ${name} `]);
        const { index, type } = this.local(block, name, typeOf(value));
        if (change) value = { op: "add", ...typed2(type), left: { op: "local", index, type }, right: value };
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
        if (wanted && wanted !== "bool" && typeOf(value) !== "bool") value = this.bring(block, value, wanted, [`The result of ${this.source.name}`, `${this.source.name} \u306E\u623B\u308A\u5024`]);
        const type = typeOf(value);
        if (this.result !== void 0 && this.result !== type) {
          this.fail(block, "The function returns a number in one place and a boolean in another", "\u6570\u3092\u8FD4\u3059\u6240\u3068\u771F\u507D\u5024\u3092\u8FD4\u3059\u6240\u304C\u3042\u308A\u307E\u3059");
        }
        this.result = type;
        statements.push({ op: "return", value });
        return { statements, assigned, returns: true };
      } else {
        this.fail(block, "This block cannot be converted", "\u3053\u306E\u30D6\u30ED\u30C3\u30AF\u306F\u5909\u63DB\u3067\u304D\u307E\u305B\u3093");
      }
      id = block.next;
    }
    return { statements, assigned, returns: false };
  }
  expression(id, assigned, depth) {
    const block = this.enter(id, depth);
    const { opcode } = block;
    const number2 = (input) => asNumber(this.input(block, input, assigned, depth + 1));
    const argument = this.port.argumentName(block, this.blocks);
    if (argument !== void 0) {
      const index = this.params.findIndex(({ name }) => name === argument);
      const param = this.params[index];
      if (!param) this.fail(block, `The function has no argument ${argument}`, `\u95A2\u6570\u306B\u5F15\u6570 ${argument} \u304C\u3042\u308A\u307E\u305B\u3093`);
      return { op: "param", index, type: param.type };
    }
    if (LITERALS.has(opcode)) {
      const text2 = String(Object.values(block.fields ?? {})[0]?.value ?? "").trim();
      if (text2 === "" && opcode !== "text") return { op: "const", value: 0 };
      if (!NUMBER.test(text2) || !Number.isFinite(Number(text2))) this.fail(block, `${JSON.stringify(text2)} is not a number`, `${JSON.stringify(text2)} \u306F\u6570\u3067\u306F\u3042\u308A\u307E\u305B\u3093`);
      return { op: "const", value: Number(text2) };
    }
    if (opcode === "data_variable") return this.variable(block);
    if (opcode === this.shared.project.callOpcode) return this.call(block, assigned, depth);
    if (opcode === LOCAL.get) {
      const name = this.literal(block, "VAR");
      const local = this.locals.get(name);
      if (!local || !assigned.has(name)) this.fail(block, `The thread variable ${name} may be read before it is set`, `\u30B9\u30EC\u30C3\u30C9\u5909\u6570 ${name} \u3092\u3001\u5024\u3092\u5165\u308C\u308B\u524D\u306B\u8AAD\u3080\u3053\u3068\u304C\u3042\u308A\u307E\u3059`);
      return { op: "local", ...local };
    }
    if (Object.hasOwn(ARITHMETIC2, opcode)) {
      const op = ARITHMETIC2[opcode];
      const { type, left, right } = this.pair(block, number2("NUM1"), number2("NUM2"));
      if (op === "divide" && isInteger(type)) return { op, left: into(left, "num"), right: into(right, "num") };
      return { op, ...typed2(type), left, right };
    }
    if (Object.hasOwn(COMPARISON2, opcode)) {
      const { left, right } = this.pair(block, number2("OPERAND1"), number2("OPERAND2"));
      return { op: COMPARISON2[opcode], left, right };
    }
    const bool = (input) => this.condition(block, input, assigned, depth + 1);
    switch (opcode) {
      case "operator_round":
        return this.math(block, "round", number2("NUM"));
      case "operator_mathop": {
        const name = String(block.fields?.OPERATOR?.value);
        if (!MATH_FUNCTIONS.includes(name)) this.fail(block, `Unknown operation ${name}`, `${name} \u3068\u3044\u3046\u8A08\u7B97\u306F\u3042\u308A\u307E\u305B\u3093`);
        return this.math(block, name, number2("NUM"));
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
        return into(number2("VALUE"), NUMBER_TYPES[name]);
      }
      case BITS2: {
        const type = this.choice(block, "TYPE", { i32: 0, u32: 0 });
        return {
          op: "bits",
          name: BIT_OPERATIONS[this.choice(block, "OPERATION", BIT_OPERATIONS)],
          type,
          left: into(number2("A"), type),
          right: into(number2("B"), type)
        };
      }
      default:
        return this.fail(block, "This block cannot be converted", "\u3053\u306E\u30D6\u30ED\u30C3\u30AF\u306F\u5909\u63DB\u3067\u304D\u307E\u305B\u3093");
    }
  }
  input(block, name, assigned, depth) {
    const id = block.inputs?.[name]?.block;
    if (!id) this.fail(block, `${name} is empty`, `${name} \u304C\u7A7A\u3067\u3059`);
    return this.expression(id, assigned, depth + 1);
  }
  choice(block, name, choices) {
    const value = String(block.fields?.[name]?.value);
    if (!Object.hasOwn(choices, value)) this.fail(block, `Unknown choice ${value}`, `${value} \u3068\u3044\u3046\u9078\u629E\u80A2\u306F\u3042\u308A\u307E\u305B\u3093`);
    return value;
  }
  /** Rounding leaves an integer as it is; the other functions give fractions. */
  math(block, name, value) {
    const type = typeOf(value);
    if (isInteger(type)) {
      if (["floor", "ceiling", "round"].includes(name) || name === "abs" && type === "u32") return value;
      if (name !== "abs") this.fail(
        block,
        `${name} does not take ${NAMES2[type]}; convert it to f32 or f64 first`,
        `${name} \u306F ${NAMES2[type]} \u3092\u53D7\u3051\u53D6\u308C\u307E\u305B\u3093\u3002\u5148\u306B f32 \u304B f64 \u306B\u5909\u63DB\u3057\u3066\u304F\u3060\u3055\u3044`
      );
    }
    return { op: "math", name, ...typed2(type), value };
  }
  /** Gives both sides one type. Only typed numbers and booleans follow the other side. */
  pair(block, left, right) {
    const types = [typeOf(left), typeOf(right)];
    if (types[0] === types[1]) return { type: types[0], left, right };
    if (follows(left)) return { type: types[1], left: this.bring(block, left, types[1], OTHER_SIDE), right };
    if (follows(right)) return { type: types[0], left, right: this.bring(block, right, types[0], OTHER_SIDE) };
    return this.fail(
      block,
      `${NAMES2[types[0]]} and ${NAMES2[types[1]]} cannot be mixed; convert one of them first`,
      `${JAPANESE_NAMES[types[0]]}\u3068${JAPANESE_NAMES[types[1]]}\u306F\u6DF7\u305C\u3089\u308C\u307E\u305B\u3093\u3002\u5148\u306B\u7247\u65B9\u3092\u5909\u63DB\u3057\u3066\u304F\u3060\u3055\u3044`
    );
  }
  bring(block, value, type, whats) {
    if (typeOf(value) === type) return value;
    const [what, japanese] = whats;
    if (!follows(value)) {
      this.fail(
        block,
        `${what} is ${NAMES2[type]}, but the value is ${NAMES2[typeOf(value)]}; convert it first`,
        `${japanese}\u306F${JAPANESE_NAMES[type]}\u3067\u3059\u304C\u3001\u5024\u306F${JAPANESE_NAMES[typeOf(value)]}\u3067\u3059\u3002\u5148\u306B\u5909\u63DB\u3057\u3066\u304F\u3060\u3055\u3044`
      );
    }
    if (value.op === "const" && (isInteger(type) ? fit[type](value.value) !== value.value : !Number.isFinite(fit[type](value.value)))) {
      this.fail(
        block,
        `${what} is ${NAMES2[type]}, which cannot hold ${value.value}`,
        `${japanese}\u306F${JAPANESE_NAMES[type]}\u306A\u306E\u3067\u3001${value.value} \u3092\u5165\u308C\u3089\u308C\u307E\u305B\u3093`
      );
    }
    return into(value, type);
  }
  variable(block) {
    const { id, value } = block.fields?.VARIABLE ?? {};
    if (typeof id !== "string") this.fail(block, "The variable is missing", "\u5909\u6570\u304C\u3042\u308A\u307E\u305B\u3093");
    const { targetId } = this.source;
    const { outer } = this.shared;
    const found = outer.findIndex((other) => other.id === id && other.targetId === targetId);
    return { op: "outer", index: found >= 0 ? found : outer.push({ targetId, id, name: String(value) }) - 1 };
  }
  /** The block carries the name of the function and which input holds which argument. */
  call(block, assigned, depth) {
    const saved = block.mutation?.blockInfo?.namedFunction;
    if (typeof saved?.name !== "string" || !Array.isArray(saved.parameters)) this.fail(block, "The function to call is missing", "\u547C\u3073\u51FA\u3059\u95A2\u6570\u304C\u3042\u308A\u307E\u305B\u3093");
    const source = this.port.resolve(saved.name, this.source.targetId);
    if (!source) this.fail(block, `There is no function ${saved.name} here`, `\u3053\u3053\u304B\u3089\u547C\u3079\u308B\u95A2\u6570 ${saved.name} \u304C\u3042\u308A\u307E\u305B\u3093`);
    const inputs = new Map(saved.parameters.map(({ input, name }) => [name, input]));
    const { shared } = this;
    const key = keyOf(source);
    if (shared.known.get(key) === "converting") this.fail(block, `${source.name} calls itself`, `${source.name} \u304C\u81EA\u5206\u81EA\u8EAB\u3092\u547C\u3093\u3067\u3044\u307E\u3059`);
    let index = shared.known.get(key);
    if (index === void 0) {
      const body = new _Lowering(source, shared).run();
      index = shared.functions.push(body) - 1;
      shared.known.set(key, index);
    }
    const { params, result } = shared.functions[index];
    if (inputs.size !== params.length || params.some(({ name }) => !inputs.has(name))) {
      this.fail(
        block,
        `The arguments of ${source.name} have changed since this block was made`,
        `\u3053\u306E\u30D6\u30ED\u30C3\u30AF\u3092\u4F5C\u3063\u305F\u5F8C\u306B\u3001${source.name} \u306E\u5F15\u6570\u304C\u5909\u308F\u3063\u3066\u3044\u307E\u3059`
      );
    }
    const args = params.map(({ name, type }) => {
      const input = inputs.get(name);
      if (type === "bool") return this.condition(block, input, assigned, depth);
      const given = this.input(block, input, assigned, depth);
      if (typeOf(given) === "bool") this.fail(block, `Argument ${name} of ${source.name} must be a number`, `${source.name} \u306E\u5F15\u6570 ${name} \u306F\u6570\u3067\u306A\u3051\u308C\u3070\u306A\u308A\u307E\u305B\u3093`);
      const value = this.bring(block, given, type, [`Argument ${name} of ${source.name}`, `${source.name} \u306E\u5F15\u6570 ${name} `]);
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
    if (typeOf(value) !== "bool") this.fail(block, `${name} must be a boolean`, `${name} \u306F\u771F\u507D\u5024\u3067\u306A\u3051\u308C\u3070\u306A\u308A\u307E\u305B\u3093`);
    return value;
  }
  literal(block, name) {
    const text2 = this.blocks[block.inputs?.[name]?.block ?? ""];
    if (text2?.opcode !== "text") this.fail(block, `${name} must be typed text`, `${name} \u306B\u306F\u3001\u30D6\u30ED\u30C3\u30AF\u3067\u306F\u306A\u304F\u6587\u5B57\u3092\u76F4\u63A5\u5165\u308C\u3066\u304F\u3060\u3055\u3044`);
    return String(text2.fields?.TEXT?.value ?? "");
  }
  local(block, name, type) {
    const known = this.locals.get(name);
    if (known && known.type !== type) {
      const [both, japanese] = known.type === "bool" || type === "bool" ? ["numbers and booleans", "\u6570\u3068\u771F\u507D\u5024"] : [`${NAMES2[known.type]} and ${NAMES2[type]}`, `${JAPANESE_NAMES[known.type]}\u3068${JAPANESE_NAMES[type]}`];
      this.fail(block, `The thread variable ${name} holds both ${both}`, `\u30B9\u30EC\u30C3\u30C9\u5909\u6570 ${name} \u306B${japanese}\u306E\u4E21\u65B9\u3092\u5165\u308C\u3066\u3044\u307E\u3059`);
    }
    const local = known ?? { index: this.locals.size, type };
    this.locals.set(name, local);
    return local;
  }
  enter(id, depth) {
    const block = this.blocks[id];
    if (!block) throw new ComputeError("NOT_CONVERTIBLE", `Block ${id} is missing.`, { japanese: "\u7D9A\u304D\u306E\u30D6\u30ED\u30C3\u30AF\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093" });
    if (++this.shared.count > MAX_BLOCKS || depth > MAX_DEPTH2) this.fail(block, "The function is too large", "\u95A2\u6570\u304C\u5927\u304D\u3059\u304E\u307E\u3059");
    return block;
  }
};
var keyOf = ({ targetId, blockId }) => JSON.stringify([targetId, blockId]);
var NAMES2 = { num: "a number without a type", f32: "f32", i32: "i32", u32: "u32" };
var JAPANESE_NAMES = { num: "\u578B\u3092\u6307\u5B9A\u3057\u306A\u3044\u6570", f32: " f32 ", i32: " i32 ", u32: " u32 " };
var OTHER_SIDE = ["The other side", "\u3082\u3046\u4E00\u65B9"];
var typed2 = (type) => type === "num" ? {} : { type };
var follows = (value) => (value.op === "const" || value.op === "number") && value.type === void 0;
function into(value, type) {
  if (typeOf(value) === type) return value;
  if (value.op === "const") return { op: "const", value: fit[type](value.value), ...typed2(type) };
  if (value.op === "number") return { op: "number", value: value.value, ...typed2(type) };
  return { op: "convert", type, value };
}
function asNumber(value) {
  return typeOf(value) === "bool" ? { op: "number", value } : value;
}

// src/input.ts
var MAX_ITEMS = 1e5;
var invalid = (message, item) => new ComputeError("INVALID_INPUT", message, item === void 0 ? {} : { item });
function parse2(value, what) {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    throw invalid(`${what} must be JSON.`);
  }
}
function bindArguments(source, params, text2, counted) {
  const values = parse2(text2, "The arguments");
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
function readGiven(value, buffers) {
  const given = parse2(value, "The items");
  if (Array.isArray(given)) {
    limit(given.length, MAX_ITEMS);
    return { list: given };
  }
  if (typeof given === "number") return readCount(given);
  if (typeof given?.$array === "string") return { buffer: buffers.given(given) };
  const name = given?.$buffer;
  if (typeof name !== "string") throw invalid("The items must be a JSON array or a buffer.");
  const buffer = buffers.get(name);
  if (!buffer) throw noBuffer(name);
  return { buffer };
}
function readCount(value) {
  if (!Number.isInteger(value) || value < 0) throw invalid("The count must be a whole number, 0 or more.");
  return { count: value };
}
function readItems(given, rule, max) {
  if ("count" in given) {
    limit(given.count, max);
    return given;
  }
  const what = (index) => `Item ${index} (from 0)`;
  if ("list" in given) return { items: Float64Array.from(given.list, (item, index) => toNumber(item, rule, what(index), index)) };
  const { type, numbers } = given.buffer;
  limit(numbers.length, max);
  if (type === rule.type && (rule.rule !== "integer" || type !== "num")) return { items: Float64Array.from(numbers) };
  return { items: Float64Array.from(numbers, (item, index) => toNumber(type === "bool" ? item === 1 : item, rule, what(index), index)) };
}
function limit(count, max) {
  if (count > max) throw new ComputeError("LIMIT", `${count} items are more than the ${max} a task ${max === MAX_ITEMS ? "without a buffer " : ""}can take.`);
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
  startInto: "\u8A08\u7B97\u3092\u958B\u59CB \u95A2\u6570 [FUNCTION] \u3092 [ITEMS] \u306B \u5F15\u6570 [ARGS] \u5B9F\u884C\u5148 [ENGINE] \u7D50\u679C\u3092\u30D0\u30C3\u30D5\u30A1\u30FC [BUFFER] \u306B\u5165\u308C \u7D42\u308F\u3063\u305F\u3089 [THEN] \u3092\u547C\u3076",
  promiseInto: "\u8A08\u7B97\u3092\u958B\u59CB \u95A2\u6570 [FUNCTION] \u3092 [ITEMS] \u306B \u5F15\u6570 [ARGS] \u5B9F\u884C\u5148 [ENGINE] \u7D50\u679C\u3092\u30D0\u30C3\u30D5\u30A1\u30FC [BUFFER] \u306B\u5165\u308C\u308B",
  setBuffer: "\u30D0\u30C3\u30D5\u30A1\u30FC [BUFFER] \u3092 [NUMBERS] \u306B\u3059\u308B\uFF08[TYPE]\uFF09",
  buffer: "\u30D0\u30C3\u30D5\u30A1\u30FC [BUFFER]",
  bufferArray: "\u30D0\u30C3\u30D5\u30A1\u30FC [BUFFER] \u3092\u914D\u5217\u30C7\u30FC\u30BF\u306B\u5199\u3059",
  bufferItem: "\u30D0\u30C3\u30D5\u30A1\u30FC [BUFFER] \u306E [INDEX] \u756A\uFF080\u304B\u3089\uFF09",
  bufferLength: "\u30D0\u30C3\u30D5\u30A1\u30FC [BUFFER] \u306E\u9577\u3055",
  replaceItem: "\u30D0\u30C3\u30D5\u30A1\u30FC [BUFFER] \u306E [INDEX] \u756A\uFF080\u304B\u3089\uFF09\u3092 [VALUE] \u306B\u3059\u308B",
  deleteBuffer: "\u30D0\u30C3\u30D5\u30A1\u30FC [BUFFER] \u3092\u6D88\u3059",
  implement: "\u95A2\u6570 [FUNCTION] \u3092 [LANGUAGE] \u3067\u5B9F\u88C5 [SOURCE]",
  compare: "\u95A2\u6570 [FUNCTION] \u3092 [ITEMS] \u306B \u5F15\u6570 [ARGS] \u30D6\u30ED\u30C3\u30AF\u3068\u5B9F\u884C\u5148 [ENGINE] \u306E\u6700\u521D\u306E\u9055\u3044 \u8A31\u3059\u5DEE [TOLERANCE]",
  setTimeLimit: "\u8A08\u7B97\u306E\u671F\u9650\u3092 [SECONDS] \u79D2\u306B\u3059\u308B",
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

// src/manager.ts
var DEFAULT_TIMEOUT_MS = 3e4;
var GRACE_MS = 1e3;
var MAX_TIMEOUT_MS = 2 ** 31 - 1 - GRACE_MS;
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
      started: void 0,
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
    const { kernel, engine, input, args, outer = [] } = task.request;
    const limit2 = limitOf(task);
    if (task.started === void 0) {
      task.started = this.now();
      if (limit2) task.timer = setTimeout(() => this.settle(task, timeout(limit2)), limit2 + (task.lane === "gpu" ? GRACE_MS : 0));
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
        ...limit2 && task.lane === "gpu" ? { limitMs: Math.max(1, limit2 - (this.now() - task.started)) } : {},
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
      this.settle(task, response.failed === "TIMEOUT" ? timeout(limitOf(task)) : new ComputeError(response.failed, response.message));
      return;
    }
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
var limitOf = ({ request: { timeoutMs = DEFAULT_TIMEOUT_MS } }) => Math.min(timeoutMs, MAX_TIMEOUT_MS);
var timeout = (ms) => new ComputeError("TIMEOUT", `The task did not finish within ${ms / 1e3} seconds.`);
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
var worker_source_default = '"use strict";(()=>{var st=Symbol("Comlink.proxy"),zt=Symbol("Comlink.endpoint"),Kt=Symbol("Comlink.releaseProxy"),Ie=Symbol("Comlink.finalizer"),pe=Symbol("Comlink.thrown"),it=e=>typeof e=="object"&&e!==null||typeof e=="function",Yt={canHandle:e=>it(e)&&e[st],serialize(e){let{port1:t,port2:n}=new MessageChannel;return ye(e,t),[n,[n]]},deserialize(e){return e.start(),Jt(e)}},Qt={canHandle:e=>it(e)&&pe in e,serialize({value:e}){let t;return e instanceof Error?t={isError:!0,value:{message:e.message,name:e.name,stack:e.stack}}:t={isError:!1,value:e},[t,[]]},deserialize(e){throw e.isError?Object.assign(new Error(e.value.message),e.value):e.value}},at=new Map([["proxy",Yt],["throw",Qt]]);function Xt(e,t){for(let n of e)if(t===n||n==="*"||n instanceof RegExp&&n.test(t))return!0;return!1}function ye(e,t=globalThis,n=["*"]){t.addEventListener("message",function s(a){if(!a||!a.data)return;if(!Xt(n,a.origin)){console.warn(`Invalid origin \'${a.origin}\' for comlink proxy`);return}let{id:i,type:r,path:u}=Object.assign({path:[]},a.data),o=(a.data.argumentList||[]).map(j),c;try{let p=u.slice(0,-1).reduce((y,l)=>y[l],e),d=u.reduce((y,l)=>y[l],e);switch(r){case"GET":c=d;break;case"SET":p[u.slice(-1)[0]]=j(a.data.value),c=!0;break;case"APPLY":c=d.apply(p,o);break;case"CONSTRUCT":{let y=new d(...o);c=rn(y)}break;case"ENDPOINT":{let{port1:y,port2:l}=new MessageChannel;ye(e,l),c=Me(y,[y])}break;case"RELEASE":c=void 0;break;default:return}}catch(p){c={value:p,[pe]:0}}Promise.resolve(c).catch(p=>({value:p,[pe]:0})).then(p=>{let[d,y]=be(p);t.postMessage(Object.assign(Object.assign({},d),{id:i}),y),r==="RELEASE"&&(t.removeEventListener("message",s),ut(t),Ie in e&&typeof e[Ie]=="function"&&e[Ie]())}).catch(p=>{let[d,y]=be({value:new TypeError("Unserializable return value"),[pe]:0});t.postMessage(Object.assign(Object.assign({},d),{id:i}),y)})}),t.start&&t.start()}function Zt(e){return e.constructor.name==="MessagePort"}function ut(e){Zt(e)&&e.close()}function Jt(e,t){let n=new Map;return e.addEventListener("message",function(a){let{data:i}=a;if(!i||!i.id)return;let r=n.get(i.id);if(r)try{r(i)}finally{n.delete(i.id)}}),Ce(e,n,[],t)}function me(e){if(e)throw new Error("Proxy has been released and is not useable")}function ct(e){return K(e,new Map,{type:"RELEASE"}).then(()=>{ut(e)})}var de=new WeakMap,he="FinalizationRegistry"in globalThis&&new FinalizationRegistry(e=>{let t=(de.get(e)||0)-1;de.set(e,t),t===0&&ct(e)});function en(e,t){let n=(de.get(t)||0)+1;de.set(t,n),he&&he.register(e,t,e)}function tn(e){he&&he.unregister(e)}function Ce(e,t,n=[],s=function(){}){let a=!1,i=new Proxy(s,{get(r,u){if(me(a),u===Kt)return()=>{tn(i),ct(e),t.clear(),a=!0};if(u==="then"){if(n.length===0)return{then:()=>i};let o=K(e,t,{type:"GET",path:n.map(c=>c.toString())}).then(j);return o.then.bind(o)}return Ce(e,t,[...n,u])},set(r,u,o){me(a);let[c,p]=be(o);return K(e,t,{type:"SET",path:[...n,u].map(d=>d.toString()),value:c},p).then(j)},apply(r,u,o){me(a);let c=n[n.length-1];if(c===zt)return K(e,t,{type:"ENDPOINT"}).then(j);if(c==="bind")return Ce(e,t,n.slice(0,-1));let[p,d]=ot(o);return K(e,t,{type:"APPLY",path:n.map(y=>y.toString()),argumentList:p},d).then(j)},construct(r,u){me(a);let[o,c]=ot(u);return K(e,t,{type:"CONSTRUCT",path:n.map(p=>p.toString()),argumentList:o},c).then(j)}});return en(i,e),i}function nn(e){return Array.prototype.concat.apply([],e)}function ot(e){let t=e.map(be);return[t.map(n=>n[0]),nn(t.map(n=>n[1]))]}var lt=new WeakMap;function Me(e,t){return lt.set(e,t),e}function rn(e){return Object.assign(e,{[st]:!0})}function be(e){for(let[t,n]of at)if(n.canHandle(e)){let[s,a]=n.serialize(e);return[{type:"HANDLER",name:t,value:s},a]}return[{type:"RAW",value:e},lt.get(e)||[]]}function j(e){switch(e.type){case"HANDLER":return at.get(e.name).deserialize(e.value);case"RAW":return e.value}}function K(e,t,n,s){return new Promise(a=>{let i=on();t.set(i,a),e.start&&e.start(),e.postMessage(Object.assign({id:i},n),s)})}function on(){return new Array(4).fill(0).map(()=>Math.floor(Math.random()*Number.MAX_SAFE_INTEGER).toString(16)).join("-")}var C=e=>e==="i32"||e==="u32";var G=e=>"language"in e;function T(e){switch(e.op){case"param":case"local":case"call":case"convert":case"bits":return e.type;case"true":case"false":case"lt":case"gt":case"equals":case"and":case"or":case"not":return"bool";case"outer":return"num";case"checked":return T(e.value);default:return e.type??"num"}}var ge=class extends Error{constructor(n,s,a={}){super(s);this.code=n;this.place=a;this.name="ComputeError"}};var Y={i32:127,i64:126,f32:125,f64:124},Se={num:"f64",f32:"f32",i32:"i32",u32:"i32",bool:"i32"},Q=(e,t)=>`(${e.join(", ")}) -> ${t||"nothing"}`,P=e=>e!==void 0&&"items"in e;function w(e,t){return new ge("COMPILE",t===void 0?e:`Line ${t}: ${e}`,t===void 0?{}:{line:t})}var xe=new Map;function ne(e,t,n){n.split(" ").forEach((s,a)=>xe.set(t+s,[e+a]))}for(let[e,t,n]of[["i32",69,103],["i64",80,121]])ne(t,`${e}.`,"eqz eq ne lt_s lt_u gt_s gt_u le_s le_u ge_s ge_u"),ne(n,`${e}.`,"clz ctz popcnt add sub mul div_s div_u rem_s rem_u and or xor shl shr_s shr_u rotl rotr");for(let[e,t,n]of[["f32",91,139],["f64",97,153]])ne(t,`${e}.`,"eq ne lt gt le ge"),ne(n,`${e}.`,"abs neg ceil floor trunc nearest sqrt add sub mul div min max copysign");ne(167,"","i32.wrap_i64 i32.trunc_f32_s i32.trunc_f32_u i32.trunc_f64_s i32.trunc_f64_u i64.extend_i32_s i64.extend_i32_u i64.trunc_f32_s i64.trunc_f32_u i64.trunc_f64_s i64.trunc_f64_u f32.convert_i32_s f32.convert_i32_u f32.convert_i64_s f32.convert_i64_u f32.demote_f64 f64.convert_i32_s f64.convert_i32_u f64.convert_i64_s f64.convert_i64_u f64.promote_f32 i32.reinterpret_f32 i64.reinterpret_f64 f32.reinterpret_i32 f64.reinterpret_i64 i32.extend8_s i32.extend16_s i64.extend8_s i64.extend16_s i64.extend32_s");["i32","i64"].forEach((e,t)=>["f32_s","f32_u","f64_s","f64_u"].forEach((n,s)=>xe.set(`${e}.trunc_sat_${n}`,[252,t*4+s])));for(let[e,t]of[["unreachable",0],["nop",1],["return",15],["drop",26],["select",27]])xe.set(e,[t]);var ft={br:12,br_if:13,call:16,"local.get":32,"local.set":33,"local.tee":34},ve={block:2,loop:3,if:4},mt=5,sn=11,an=64,un=14,cn=500;function pt(e){let t=ln(e),[n]=t;t.length===1&&P(n)&&R(n.items[0])==="module"&&(t=n.items.slice(1));let s=t.map(i=>{if(!P(i)||R(i.items[0])!=="func"){let r=P(i)?R(i.items[0])??"(":i.text;throw w(`Only (func \\u2026) can stand here, not ${r}.`,i.line)}return fn(i)}),a=ht(s.map(({made:i})=>i),"function");for(let{made:i,body:r,locals:u}of s)new Pe(i,u,a).run(r);return s.map(({made:i})=>i)}function ln(e){let t=[],n=[],s=1,a=/\\(;|;;[^\\n]*|[()]|"(?:[^"\\\\\\n]|\\\\.)*"|\\n|[^\\S\\n]+|[^\\s()";]+|./gu;for(let r=a.exec(e);r;r=a.exec(e)){let[u]=r;if(u===`\n`)s++;else if(u==="(;"){let o=s,c=1;for(;c>0;){let p=/\\(;|;\\)|\\n/gu;p.lastIndex=a.lastIndex;let d=p.exec(e);if(!d)throw w("This comment has no end.",o);d[0]===`\n`?s++:c+=d[0]==="(;"?1:-1,a.lastIndex=p.lastIndex}}else if(u==="("){let o={items:[],line:s};if((n.at(-1)?.items??t).push(o),n.push(o),n.length>cn)throw w("The brackets are nested too deeply.",s)}else if(u===")"){if(!n.pop())throw w("This ) has no (.",s)}else/^(?:\\s|;;)/u.test(u)||(n.at(-1)?.items??t).push({text:u,line:s})}let i=n.at(-1);if(i)throw w("This ( has no ).",i.line);return t}var R=e=>e&&"text"in e?e.text:void 0;function dt(e){let t=R(e);if(t!==void 0&&Object.hasOwn(Y,t))return t;throw w(`A type must be i32, i64, f32 or f64, not ${t??"("}.`,e.line)}function ht(e,t){let n=new Map;return e.forEach(({name:s,line:a},i)=>{if(s!==void 0){if(n.has(s))throw w(`There are two of the ${t} ${s}.`,a);n.set(s,i)}}),n}function fn({items:e,line:t}){let n=e.slice(1),s={name:void 0,line:t,params:[],results:[],locals:[],code:[],lines:[]};R(n[0])?.startsWith("$")&&(s.name=R(n.shift()));let a=[],i=["export","param","result","local"],r=0;for(;P(n[0]);n.shift()){let[u,...o]=n[0].items,c=i.indexOf(R(u)??"");if(c<0)break;if(c<r)throw w(`(${i[c]} \\u2026) must come before (${i[r]} \\u2026).`,n[0].line);if(r=c,c===0)continue;let p=c!==2&&R(o[0])?.startsWith("$")?R(o.shift()):void 0;if(p!==void 0&&o.length!==1)throw w(`${p} needs one type.`,n[0].line);let d=o.map(dt);(c===1?s.params:c===2?s.results:s.locals).push(...d),c!==2&&a.push(...d.map(()=>({name:p,line:n[0].line})))}return{made:s,body:n,locals:ht(a,"local variable")}}var Pe=class{constructor(t,n,s){this.made=t;this.locals=n;this.functions=s;this.labels=[];this.items=[];this.at=0}run(t){this.sequence(t,this.made.line)}emit(t,...n){this.made.lines.push({at:this.made.code.length,line:t});for(let s of n)this.made.code.push(s)}sequence(t,n){let s=[this.items,this.at];[this.items,this.at]=[t,0];let a=[];for(;this.at<t.length;){let r=t[this.at++];if(P(r)){this.folded(r);continue}let{text:u}=r;if(Object.hasOwn(ve,u))this.begin(r),a.push({line:r.line,canElse:u==="if"});else if(u==="else"||u==="end"){let o=a.at(-1);if(!o||u==="else"&&!o.canElse)throw w(`This ${u} belongs to no block.`,r.line);if(R(t[this.at])?.startsWith("$")&&R(t[this.at++])!==this.labels.at(-1))throw w(`This ${u} names another block.`,r.line);u==="else"?(o.canElse=!1,this.emit(r.line,mt)):(a.pop(),this.finish(r.line))}else this.plain(r,[])}let i=a.at(-1);if(i)throw w("This block has no end.",i.line??n);[this.items,this.at]=s}begin(t){this.labels.push(R(this.items[this.at])?.startsWith("$")?R(this.items[this.at++]):void 0);let n=an,s=this.items[this.at];if(P(s)&&R(s.items[0])==="result"){if(s.items.length!==2)throw w("A block has one result at most.",s.line);n=Y[dt(s.items[1])],this.at++}this.emit(t.line,ve[t.text],n)}finish(t){this.labels.pop(),this.emit(t,sn)}folded(t){let[n,...s]=t.items;if(!n||P(n))throw w("An instruction must stand after (.",t.line);if(!Object.hasOwn(ve,n.text)){let i=s.filter(P),r=s.findIndex(P);if(r>=0&&s.slice(r).some(u=>!P(u)))throw w(`What ${n.text} works on must be in brackets.`,t.line);this.plain(n,i,s.filter(u=>!P(u)));return}let a=[this.items,this.at];if([this.items,this.at]=[s,0],n.text!=="if")this.begin(n),this.sequence(s.slice(this.at),t.line);else{let i=(p,d)=>P(p)&&R(p.items[0])===d,r=s.findIndex(p=>i(p,"then"));if(r<0)throw w("This if has no (then \\u2026).",t.line);let u=R(s[0])?.startsWith("$")?1:0,o=u+(s[u]&&i(s[u],"result")?1:0);this.sequence(s.slice(o,r),t.line),this.begin(n);let c=s[r+1];if(s.length>r+2||c&&!i(c,"else"))throw w("After (then \\u2026) there can only be one (else \\u2026).",t.line);this.sequence(s[r].items.slice(1),t.line),c&&(this.emit(c.line,mt),this.sequence(c.items.slice(1),c.line))}this.finish(t.line),[this.items,this.at]=a}plain({text:t,line:n},s,a){let i=()=>{let o=a?a.shift():this.items[this.at++];if(!o||P(o))throw w(`Something is missing after ${t}.`,n);return o},r,u=xe.get(t);if(u)r=u;else if(Object.hasOwn(ft,t))r=[ft[t],...ke(this.index(t,i()))];else if(t==="br_table"){let o=p=>/^(?:\\$|\\d)/u.test(R(p)??""),c=[this.index("br",i())];for(;o(a?a[0]:this.items[this.at]);)c.push(this.index("br",i()));r=[un,...ke(c.length-1),...c.flatMap(ke)]}else if(/^[if](?:32|64)\\.const$/u.test(t))r=mn(t.slice(0,3),i());else throw w(`${t} cannot be used here.`,n);if(a?.length)throw w(`${a[0].text} cannot stand after ${t}.`,n);for(let o of s)this.folded(o);this.emit(n,...r)}index(t,{text:n,line:s}){if(/^\\d+$/u.test(n))return Number(n)>>>0;let a=t==="call"?this.functions.get(n):t.startsWith("local")?this.locals.get(n):this.labels.includes(n)?this.labels.length-1-this.labels.lastIndexOf(n):void 0;if(a===void 0)throw w(`There is no ${n} here.`,s);return a}};function mn(e,{text:t,line:n}){let s=t.replace(/(?<=[\\da-f])_(?=[\\da-f])/giu,""),a=()=>w(`${t} is not a number of the type ${e}.`,n);if(e==="i32"||e==="i64"){let c=/^([+-]?)(\\d+|0x[\\da-f]+)$/iu.exec(s);if(!c)throw a();let p=e==="i32"?32:64,d=BigInt(c[2])*(c[1]==="-"?-1n:1n);if(d<-(1n<<BigInt(p-1))||d>=1n<<BigInt(p))throw a();return[e==="i32"?65:66,...pn(BigInt.asIntN(p,d))]}let i=/^([+-]?)(inf|nan)$/u.exec(s);if(!i&&!/^[+-]?(?:\\d+\\.?\\d*(?:e[+-]?\\d+)?|0x[\\da-f]+)$/iu.test(s))throw a();let r=i?i[2]==="inf"?1/0:NaN:Number(s.replace(/^[+-]/u,"")),u=s.startsWith("-")?-r:r,o=e==="f32"?new Uint8Array(Float32Array.of(u).buffer):new Uint8Array(Float64Array.of(u).buffer);if(!i&&!Number.isFinite(e==="f32"?Math.fround(u):u))throw a();return[e==="f32"?67:68,...o]}function ke(e){let t=[];do{let n=e&127;e>>>=7,t.push(e?n|128:n)}while(e);return t}function pn(e){let t=[];for(;;){let n=Number(e&127n);if(e>>=7n,e===(n&64?-1n:0n))return[...t,n];t.push(n|128)}}var yt={num:"f32",f32:"f32",i32:"i32",u32:"u32",bool:"bool"},bt="compute_";function gt(e){let t=dn(e),n=o=>t[o]?.text;t.forEach(({text:o,line:c},p)=>{if(o==="@")throw w("Attributes (@\\u2026) cannot be used here.",c);if(["enable","requires","diagnostic","override"].includes(o))throw w(`${o} cannot be used here.`,c);if(o.startsWith(bt))throw w(`Names cannot begin with ${bt}.`,c);if(o==="var"&&n(p+1)==="<"&&!["private","function"].includes(n(p+2)??""))throw w(`Memory of the kind ${n(p+2)} cannot be used here.`,c)});let s=t.findIndex(({text:o},c)=>o==="fn"&&n(c+1)==="kernel");if(s<0)throw w("There is no fn kernel.");let a=t.findIndex(({text:o},c)=>c>s&&o==="{");if(a<0)throw w("This fn has no {.",t[s].line);let i=t.findIndex(({text:o},c)=>c>s&&o===")"),r=(o,c)=>t.slice(o,c).map(p=>p.text);return{params:r(s+3,i).join(" ").split(",").map(o=>o.split(":")[1]?.trim()??"").filter(Boolean),result:n(i+1)==="->"?r(i+2,a).join(""):""}}function dn(e){let t=[],n=1,s=/\\/\\*|\\/\\/[^\\n]*|\\n|[^\\S\\n]+|[\\p{L}_][\\p{L}\\p{N}_]*|[\\d.][\\w.]*|->|./gu;for(let a=s.exec(e);a;a=s.exec(e)){let[i]=a;if(i===`\n`)n++;else if(i==="/*"){let r=n;for(let u=1;u>0;){let o=/\\/\\*|\\*\\/|\\n/gu;o.lastIndex=s.lastIndex;let c=o.exec(e);if(!c)throw w("This comment has no end.",r);c[0]===`\n`?n++:u+=c[0]==="/*"?1:-1,s.lastIndex=o.lastIndex}}else/^(?:\\s|\\/\\/)/u.test(i)||t.push({text:i,line:n})}return t}var Oe=64,hn=`\nstruct compute_Span { start: u32, count: u32 }\n@group(0) @binding(0) var<uniform> compute_span: compute_Span;\n@group(0) @binding(1) var<storage, read> compute_args: array<u32>;\n@group(0) @binding(2) var<storage, read> compute_items: array<u32>;\n@group(0) @binding(3) var<storage, read_write> compute_results: array<u32>;\n@group(0) @binding(4) var<storage, read_write> compute_fault: atomic<u32>;\nvar<private> compute_failed: bool;\nfn compute_stop() { compute_failed = true; }\n`,bn=`\nfn ok(x: f32) -> f32 { if ((bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u) { compute_stop(); } return x; }\nfn whole(x: f32) -> f32 { if (floor(ok(x)) != x) { compute_stop(); } return x; }\n// A constant that went through a function is no constant any more, so sums of them are not worked out early.\nfn k(x: f32) -> f32 { return x; }\nfn ki(x: i32) -> i32 { return x; }\nfn ku(x: u32) -> u32 { return x; }\nfn lt(a: f32, b: f32) -> bool { return ok(a) < ok(b); }\nfn gt(a: f32, b: f32) -> bool { return ok(a) > ok(b); }\nfn equals(a: f32, b: f32) -> bool { return ok(a) == ok(b); }\n// A quotient may be a little off, which matters before rounding down. If a whole one fits, it is the right one.\nfn divide(a: f32, b: f32) -> f32 {\n  if (ok(b) == 0f) { compute_stop(); return 0f; }\n  let q = a / b;\n  let near = round(q);\n  return select(q, near, near * b == a);\n}\nfn modulo(a: f32, b: f32) -> f32 {\n  var rest = ok(a) - b * floor(divide(a, b));\n  if (b > 0f) {\n    if (rest < 0f) { rest += b; }\n    if (rest >= b) { rest -= b; }\n  } else {\n    if (rest > 0f) { rest += b; }\n    if (rest <= b) { rest -= b; }\n  }\n  return rest;\n}\nfn moduloi(a: i32, b: i32) -> i32 {\n  if (b == 0) { compute_stop(); return 0; }\n  let rest = a % b;\n  return select(rest, rest + b, rest != 0 && (rest ^ b) < 0);\n}\nfn modulou(a: u32, b: u32) -> u32 { if (b == 0u) { compute_stop(); return 0u; } return a % b; }\n// Cuts off the fraction and wraps around. A number this large is a multiple of 256, so nothing is rounded.\nfn integer(x: f32) -> i32 {\n  let cut = trunc(ok(x));\n  if (abs(cut) < 2147483648f) { return i32(cut); }\n  return bitcast<i32>(u32(cut - floor(cut * 2.3283064365386963e-10f) * 4294967296f));\n}\nfn halves(x: f32) -> f32 { let low = floor(ok(x)); return select(low, low + 1f, x - low >= 0.5f); }\nfn root(x: f32) -> f32 { if (ok(x) < 0f) { compute_stop(); return 0f; } return sqrt(x); }\nfn ln(x: f32) -> f32 { if (ok(x) <= 0f) { compute_stop(); return 0f; } return log(x); }\n// Sine of x degrees and some quarter turns, exact at every quarter.\nfn wave(x: f32, quarters: f32) -> f32 {\n  let q = round(ok(x) / 90f);\n  let rest = (x - q * 90f) * 0.017453292f;\n  let turn = q + quarters - 4f * floor((q + quarters) * 0.25f);\n  let size = select(sin(rest), cos(rest), turn == 1f || turn == 3f);\n  return select(size, -size, turn >= 2f);\n}\nfn unit(x: f32) -> f32 { if (abs(ok(x)) > 1f) { compute_stop(); return 0f; } return x; }\n`,yn={abs:e=>`abs(${e})`,floor:e=>`floor(ok(${e}))`,ceiling:e=>`ceil(ok(${e}))`,round:e=>`halves(${e})`,sqrt:e=>`root(${e})`,sin:e=>`wave(${e}, 0f)`,cos:e=>`wave(${e}, 1f)`,tan:e=>`divide(wave(${e}, 0f), wave(${e}, 1f))`,asin:e=>`(asin(unit(${e})) * 57.29578f)`,acos:e=>`(acos(unit(${e})) * 57.29578f)`,atan:e=>`(atan(ok(${e})) * 57.29578f)`,ln:e=>`ln(${e})`,log:e=>`(ln(${e}) * 0.4342945f)`,"e ^":e=>`ok(exp(ok(${e})))`,"10 ^":e=>`ok(pow(10f, ok(${e})))`},gn={lt:"<",gt:">",equals:"=="},xn={and:"&",or:"|",xor:"^"},wn={add:"+",subtract:"-",multiply:"*"},xt="if (compute_failed) { break; }",O=e=>yt[e],En=e=>`${O(e)}()`;function Et({program:e,bindings:t}){let n=t.map((a,i)=>{let r=e.params[i].type;if(a==="index")return`${O(r)}(compute_span.start + id.x)`;let u=a==="item"?"compute_items[id.x]":`compute_args[${a.arg}]`;return r==="bool"?`(${u} != 0u)`:`bitcast<${O(r)}>(${u})`}),s=t.filter(a=>typeof a=="object").length;return`${G(e)?_n(e):`${bn}\n${e.functions.map((a,i)=>wt(`f${i}`,a,s)).join(`\n`)}\n${wt("kernel",e,s)}`}\n${hn}\n@compute @workgroup_size(${Oe})\nfn compute_main(@builtin(global_invocation_id) id: vec3<u32>) {\n  if (id.x >= compute_span.count) { return; }\n  let result = kernel(${n.join(", ")});\n  let bits = ${e.result==="bool"?"u32(result)":"bitcast<u32>(result)"};\n  compute_results[id.x] = bits;${O(e.result)==="f32"?`\n  if ((bits & 0x7f800000u) == 0x7f800000u) { compute_stop(); }`:""}\n  if (compute_failed) { atomicMin(&compute_fault, id.x); }\n}\n`}function _n({source:e,params:t,result:n}){let s=gt(e),a=Q(s.params,s.result),i=Q(t.map(({type:r})=>O(r)),O(n));if(a!==i)throw w(`kernel is ${a}, but the definition of the function needs ${i}.`);return e}function wt(e,{params:t,locals:n,result:s,body:a},i){let r=0,u=l=>["num","f32"].includes(T(l))?`ok(${o(l)})`:o(l);function o(l){switch(l.op){case"const":return C(T(l))?`${l.type==="i32"?"ki(i32":"ku(u32"}(${l.value}))`:`k(${Tn(l.value)})`;case"true":case"false":return l.op;case"param":return`p${l.index}`;case"local":return`v${l.index}`;case"outer":return`bitcast<f32>(compute_args[${i+l.index}])`;case"number":return`${O(T(l))}(${o(l.value)})`;case"convert":return c(l.value,l.type);case"bits":return p(l);case"checked":return`${l.whole?"whole":"ok"}(${o(l.value)})`;case"call":return`f${l.index}(${l.args.map(o).join(", ")})`;case"not":return`!(${o(l.value)})`;case"and":return`(${o(l.left)} & ${o(l.right)})`;case"or":return`(${o(l.left)} | ${o(l.right)})`;case"add":case"subtract":case"multiply":return`(${o(l.left)} ${wn[l.op]} ${o(l.right)})`;case"divide":return`divide(${o(l.left)}, ${o(l.right)})`;case"mod":return`modulo${T(l)==="i32"?"i":T(l)==="u32"?"u":""}(${o(l.left)}, ${o(l.right)})`;case"math":return C(T(l))?`abs(${o(l.value)})`:yn[l.name](o(l.value));case"lt":case"gt":case"equals":return C(T(l.left))?`(${o(l.left)} ${gn[l.op]} ${o(l.right)})`:`${l.op}(${o(l.left)}, ${o(l.right)})`}}function c(l,g){let _=T(l),h=o(l);return O(_)===O(g)?h:g==="num"||g==="f32"?`f32(${h})`:C(_)?`bitcast<${g}>(${h})`:g==="i32"?`integer(${h})`:`bitcast<u32>(integer(${h}))`}function p({name:l,type:g,left:_,right:h}){if(l==="left"||l==="right"){let k=g==="i32"?`bitcast<u32>(${o(h)})`:o(h);return`(${o(_)} ${l==="left"?"<<":">>"} (${k} & 31u))`}return`(${o(_)} ${xn[l]} ${o(h)})`}let d=l=>l.map(y).join(`\n`);function y(l){switch(l.op){case"set":return`v${l.index} = ${o(l.value)};`;case"if":return`if (${o(l.condition)}) {\n${d(l.then)}\n} else {\n${d(l.otherwise)}\n}`;case"until":return`loop {\nif (${o(l.condition)}) { break; }\n${xt}\n${d(l.body)}\n}`;case"repeat":{let g=`r${r++}`;return`var ${g} = u32(max(0f, halves(${o(l.times)})));\nloop {\nif (${g} == 0u) { break; }\n${xt}\n${g} -= 1u;\n${d(l.body)}\n}`}case"return":return`return ${u(l.value)};`}}return`fn ${e}(${t.map(({type:l},g)=>`p${g}: ${O(l)}`).join(", ")}) -> ${O(s)} {\n${n.map((l,g)=>`var v${g}: ${O(l)};`).join(`\n`)}\n${d(a)}\nreturn ${En(s)};\n}`}var Tn=e=>`${Math.fround(e)}f`;var N=class extends Error{constructor(n,s){super(s);this.code=n}},_t=4294967295,we=4,X;function $n(){X??(X=An().then(t=>(t.lost.then(()=>Fe(e)),t),t=>{throw Fe(e),t}));let e=X;return X}function Fe(e){X===e&&(X=void 0)}async function An(){let t=await globalThis.navigator?.gpu?.requestAdapter({powerPreference:"high-performance"});if(!t)throw new N("UNAVAILABLE","WebGPU cannot be used here.");try{return await t.requestDevice()}catch(n){throw new N("UNAVAILABLE",`WebGPU cannot be used here: ${Ne(n)}`)}}function $t(e){let t=Et(e),n,s=async a=>{if(a.count===0)return{values:new Float64Array(0)};let i=await $n();try{return n?.device!==i&&(n=await Rn(i,t,G(e.program)?e.program.source.split(`\n`).length:0)),await Cn(n,e,a)}catch(r){throw await vn(i)?new N("DEVICE_LOST","The GPU was lost in the middle of the task. Starting it again may work."):r instanceof N?r:new N("UNAVAILABLE",`WebGPU failed: ${Ne(r)}`)}};return(a,i)=>i===void 0?s(a):In(i,s(a))}async function Rn(e,t,n){let s=e.createBindGroupLayout({entries:["uniform","read-only-storage","read-only-storage","storage","storage"].map((i,r)=>({binding:r,visibility:GPUShaderStage.COMPUTE,buffer:{type:i}}))}),a=e.createShaderModule({code:t});try{let i=await e.createComputePipelineAsync({layout:e.createPipelineLayout({bindGroupLayouts:[s]}),compute:{module:a,entryPoint:"compute_main"}});return{device:e,layout:s,pipeline:i}}catch(i){let{messages:r}=await a.getCompilationInfo(),u=r.find(({type:o})=>o==="error");throw new N("COMPILE",`${u&&u.lineNum<=n?`Line ${u.lineNum}`:"The GPU does not take the function"}: ${u?.message??Ne(i)}`)}}async function In(e,t){let n=X,s,a=new Promise((i,r)=>{s=setTimeout(()=>{Fe(n),n?.then(u=>u.destroy(),()=>{}),r(new N("TIMEOUT","The GPU did not finish in time."))},e)});try{return await Promise.race([t,a])}finally{clearTimeout(s)}}async function Cn({device:e,layout:t,pipeline:n},s,{start:a,count:i,items:r,args:u,outer:o}){let c=[],p=(_,h)=>{let k=typeof h=="number"?h:Math.max(4,h.byteLength),x=e.createBuffer({size:k,usage:_|GPUBufferUsage.COPY_DST});return c.push(x),typeof h!="number"&&e.queue.writeBuffer(x,0,h),x},{STORAGE:d,UNIFORM:y,COPY_SRC:l,MAP_READ:g}=GPUBufferUsage;try{e.pushErrorScope("validation"),e.pushErrorScope("out-of-memory");let{program:{params:_,result:h},bindings:k}=s,x=_[k.indexOf("item")]?.type,A=x?Tt(r??Array.from({length:i},(F,te)=>a+te),()=>x):new Uint32Array(0),ce=_.filter((F,te)=>typeof k[te]=="object").map(({type:F})=>F),f=p(d|l,i*4),E=p(d|l,Uint32Array.of(_t)),M=p(g,we+i*4),Dt=[p(y,Uint32Array.of(a,i)),p(d,Tt([...u,...o],F=>ce[F]??"num")),p(d,A),f,E],le=e.createCommandEncoder(),fe=le.beginComputePass();fe.setPipeline(n),fe.setBindGroup(0,e.createBindGroup({layout:t,entries:Dt.map((F,te)=>({binding:te,resource:{buffer:F}}))})),fe.dispatchWorkgroups(Math.ceil(i/Oe)),fe.end(),le.copyBufferToBuffer(E,0,M,0,we),le.copyBufferToBuffer(f,0,M,we,i*4),e.queue.submit([le.finish()]);let[jt,...Ht]=await Promise.all([M.mapAsync(GPUMapMode.READ).then(()=>{},F=>F),e.popErrorScope(),e.popErrorScope()]),tt=Ht.find(F=>F)??jt;if(tt)throw new Error(tt.message);let nt=M.getMappedRange(),[rt]=new Uint32Array(nt,0,1);return rt!==_t?{fault:a+rt}:{values:Float64Array.from(new Mn[h](nt,we,i))}}finally{for(let _ of c)_.destroy()}}var Mn={num:Float32Array,f32:Float32Array,i32:Int32Array,u32:Uint32Array,bool:Uint32Array};function Tt(e,t){let n=new Uint32Array(e.length),s={num:new Float32Array(n.buffer),i32:new Int32Array(n.buffer),u32:n};for(let a=0;a<e.length;a++){let i=t(a);s[i==="f32"?"num":i==="bool"?"u32":i][a]=e[a]}return n}function vn(e){return Promise.race([e.lost.then(()=>!0),new Promise(t=>{setTimeout(()=>t(!1),100)})])}var Ne=e=>e instanceof Error?e.message:String(e);function Z(e,t){let n=e%t;return n/t<0?n+t:n}var Le=e=>Math.PI*e/180,Ue=e=>Math.round(e*1e10)/1e10,Ee={abs:Math.abs,floor:Math.floor,ceiling:Math.ceil,sqrt:Math.sqrt,round:Math.round,sin:e=>Ue(Math.sin(Le(e))),cos:e=>Ue(Math.cos(Le(e))),tan:e=>{let t=e%360;return t===90||t===-270?1/0:t===-90||t===270?-1/0:Ue(Math.tan(Le(t)))},asin:e=>Math.asin(e)*180/Math.PI,acos:e=>Math.acos(e)*180/Math.PI,atan:e=>Math.atan(e)*180/Math.PI,ln:Math.log,log:e=>Math.log(e)/Math.LN10,"e ^":Math.exp,"10 ^":e=>Math.pow(10,e)},L={num:e=>e,f32:Math.fround,i32:e=>e|0,u32:e=>e>>>0};function At(e,t,n,s){switch(e){case"and":return L[t](n&s);case"or":return L[t](n|s);case"xor":return L[t](n^s);case"left":return L[t](n<<s);case"right":return t==="i32"?n>>s:n>>>s}}function It({program:e,bindings:t}){let n={outer:[],functions:[]};for(let i of e.functions)n.functions.push(Rt(i,n));let s=Rt(e,n),a=[];return({start:i,count:r,items:u,args:o,outer:c})=>{let p=new Float64Array(r);n.outer=c;for(let d=0;d<r;d++){t.forEach((y,l)=>{a[l]=y==="index"?i+d:y==="item"?u?u[d]:i+d:o[y.arg]});try{p[d]=s(a)}catch(y){if(y===_e)return{fault:i+d};throw y}}return{values:p}}}var _e=Symbol("A number that cannot be used"),$=e=>e!==e?0:e;function Be(e){if(e!==e)throw _e;return e}function Ct(e){if(!Number.isFinite(e))throw _e;return e}function kn(e){if(!Number.isInteger(e))throw _e;return e}function Rt({params:e,locals:t,body:n},s){let a=new Float64Array(e.length+t.length),i=re(n,e.length,s);return r=>(a.set(r),a.fill(0,e.length),Ct(i(a)))}function re(e,t,n){let s=e.map(a=>Pn(a,t,n));return a=>{for(let i of s){let r=i(a);if(r!==void 0)return r}}}function Pn(e,t,n){let s=a=>Mt(a,t,n);switch(e.op){case"set":{let a=s(e.value),i=t+e.index;return r=>{r[i]=a(r)}}case"if":{let a=s(e.condition),i=re(e.then,t,n),r=re(e.otherwise,t,n);return u=>a(u)?i(u):r(u)}case"until":{let a=s(e.condition),i=re(e.body,t,n);return r=>{for(;!a(r);){let u=i(r);if(u!==void 0)return u}}}case"repeat":{let a=s(e.times),i=re(e.body,t,n);return r=>{for(let u=$(a(r));u>=.5;u--){let o=i(r);if(o!==void 0)return o}}}case"return":return s(e.value)}}function Mt(e,t,n){let s=r=>Mt(r,t,n);switch(e.op){case"const":{let{value:r}=e;return()=>r}case"true":return()=>1;case"false":return()=>0;case"param":{let{index:r}=e;return u=>u[r]}case"local":{let r=t+e.index;return u=>u[r]}case"number":return s(e.value);case"convert":{let r=s(e.value),u=L[e.type];return o=>u(r(o))}case"outer":{let{index:r}=e;return()=>n.outer[r]}case"checked":{let r=s(e.value);return e.whole?u=>kn(r(u)):u=>Ct(r(u))}case"call":{let r=n.functions[e.index],u=e.args.map(s);return o=>r(u.map(c=>c(o)))}case"not":{let r=s(e.value);return u=>r(u)^1}case"math":{let r=s(e.value),u=Ee[e.name],o=L[e.type??"num"];return c=>o(u($(r(c))))}}let a=s(e.left),i=s(e.right);if(e.op==="bits"){let{name:r,type:u}=e;return o=>At(r,u,a(o),i(o))}if("type"in e&&e.type){let r=L[e.type],u=C(e.type);switch(e.op){case"add":return o=>r($(a(o))+$(i(o)));case"subtract":return o=>r($(a(o))-$(i(o)));case"multiply":return u?o=>r(Math.imul(a(o),i(o))):o=>r($(a(o))*$(i(o)));case"divide":return o=>r($(a(o))/$(i(o)));case"mod":return u?o=>r(Be(Z(a(o),i(o)))):o=>r(Z($(a(o)),$(i(o))))}}switch(e.op){case"add":return r=>$(a(r))+$(i(r));case"subtract":return r=>$(a(r))-$(i(r));case"multiply":return r=>$(a(r))*$(i(r));case"divide":return r=>$(a(r))/$(i(r));case"mod":return r=>Z($(a(r)),$(i(r)));case"lt":return r=>We(a(r),i(r),(u,o)=>u<o);case"gt":return r=>We(a(r),i(r),(u,o)=>u>o);case"equals":return r=>We(a(r),i(r),(u,o)=>u===o);case"and":return r=>a(r)&i(r);case"or":return r=>a(r)|i(r)}}function We(e,t,n){return Be(e),Be(t),n(e,t)?1:0}var v=124,Lt=125,q=127,S=64,b=32,V=33,W=34,ie=16,I=11,Sn=15,z=0,Ve=2,De=3,D=4,vt=5,je=12,He=13,oe=27,B=65,kt=69,On=78,Xe=106,ze=113,Ke=114,Ut=97,ae=98,Wt=99,Fn=100,Pt=102,Ze=160,ue=161,Nn=166,Ae=183,qe={abs:153,ceiling:155,floor:156,sqrt:159},Ln={add:Ze,subtract:ue,multiply:162,divide:163},St={lt:Wt,gt:Fn,equals:Ut},Un=187,Wn=182,Bn=91,Ot=92,Ft={abs:139,ceiling:141,floor:142,sqrt:145},Nt={add:146,subtract:147,multiply:148,divide:149},qn=71,Ye=72,Bt=107,qt=115,Gn=111,Vn=112,Dn={add:Xe,subtract:Bt,multiply:108},jn={i32:{lt:Ye,gt:74,equals:70},u32:{lt:73,gt:75,equals:70}},Hn={and:ze,or:Ke,xor:qt,left:116},zn=153,Re=170,Kn=171,Yn=184,J={num:[],f32:[Un],i32:[Ae],u32:[Yn],bool:[Ae]},ee={num:[],f32:[Wn],i32:[Re],u32:[Kn],bool:[Re]},Qn=65536;function Xn(e){let{program:t,bindings:n}=e;if(G(t))return Zn({program:t,bindings:n});let s=[],a=(o,c,p)=>{let d=s.findIndex(y=>y.name===o);return d>=0?d:s.push({name:o,arity:c,apply:p})-1},i=[...t.functions,t],r=()=>i.map(o=>({params:o.params.map(({type:c})=>Qe(c)),results:[Qe(o.result)],body:Jn(o,a,c=>s.length+c)}));r();let u=r();return{bytes:Gt(e,u,s,i.length-1,t.outer),imports:Object.fromEntries(s.map(({name:o,apply:c})=>[o,c]))}}function Zn({program:e,bindings:t}){let n=pt(e.source),s=n.length===1?0:n.findIndex(({name:y})=>y==="$kernel");if(s<0)throw w(n.length?"One of the functions must have the name $kernel.":"There is no function.");let{params:a,results:i,line:r}=n[s],u=Q(a,i.join(" ")),o=Q(e.params.map(({type:y})=>Se[y]),Se[e.result]);if(u!==o)throw w(`The function is ${u}, but its definition needs ${o}.`,r);let c=n.map(y=>({params:y.params.map(l=>Y[l]),results:y.results.map(l=>Y[l]),body:et(y.locals.map(l=>Y[l]),y.code)})),p={end:0};return{bytes:Gt({program:e,bindings:t},c,[],s,0,p),imports:{},lineAt(y){let l=p.end;for(let g=n.length-1;g>=0;g--){let _=l-c[g].body.length,{code:h,lines:k,line:x}=n[g];if(y>=_)return k.filter(({at:A})=>l-1-h.length+A<=y).at(-1)?.line??x;l=_}}}}var Qe=e=>e==="num"?v:e==="f32"?Lt:q;function Gt({program:{params:e,result:t},bindings:n},s,a,i,r,u){let o=n.reduce((x,A)=>typeof A=="object"?Math.max(x,A.arg+1):x,0),c=4+o+r,p=Array.from({length:r},(x,A)=>A),d=[b,1,b,...m(c),Ae,Ze],y=n.flatMap((x,A)=>[...x==="index"?d:x==="item"?[b,2,43,3,0]:[b,...m(4+x.arg)],...ee[e[A].type]]),l=(x,A)=>[b,...m(x),B,A,Xe,V,...m(x)],g=!u||!["num","f32"].includes(t)?[]:[W,...m(c+1),b,...m(c+1),ue,...U(0),ae,D,S,z,I,b,...m(c+1)],_=et([q,v],[...p.flatMap(x=>[b,...m(4+o+x),36,...m(1+x)]),Ve,S,De,S,b,...m(c),b,0,On,He,1,b,...m(c),36,0,b,3,...y,ie,...m(a.length+i),...J[t],...g,57,3,0,...l(2,8),...l(3,8),...l(c,1),je,0,I,I]),h=[Te([v],[v]),Te([v,v],[v]),...s.map(x=>Te(x.params,x.results)),Te([q,v,q,q,...Array(o+r).fill(v)],[])],k=new Uint8Array([0,97,115,109,1,0,0,0,...H(1,h),...H(2,a.map(({name:x,arity:A})=>[...se("m"),...se(x),0,A-1])),...H(3,[...s,"map"].map((x,A)=>m(2+A))),...H(5,[[0,1]]),...H(6,[[q,1,B,0,I],...p.map(()=>[v,1,...U(0),I])]),...H(7,[[...se("map"),0,...m(a.length+s.length)],[...se("memory"),2,0],[...se("at"),3,0]]),...H(10,[...s.map(({body:x})=>x),_])]);return u&&(u.end=k.length-_.length),k}function Jn({params:e,locals:t,body:n},s,a){let i=e.length,r=i+t.length,u=r+1,o=r+2,c=r+3,p=r+4,d=r+5,y=0,l=f=>{let E=h(f);return T(f)==="f32"?[...E,W,...m(c),b,...m(c),Nt.subtract,...Ge(0),Ot,D,S,z,I,b,...m(c)]:T(f)!=="num"?E:[...E,W,...m(r),b,...m(r),ue,...U(0),ae,D,S,z,I,b,...m(r)]},g=f=>{let E=h(f);return $e(f)?E:T(f)==="f32"?[...E,V,...m(c),b,...m(c),...Ge(0),b,...m(c),b,...m(c),Bn,oe]:[...E,V,...m(r),b,...m(r),...U(0),b,...m(r),b,...m(r),Ut,oe]},_=f=>[...g(f),...J[T(f)]];function h(f){switch(f.op){case"const":return f.type==="f32"?Ge(f.value):f.type==="i32"||f.type==="u32"?er(f.value):U(f.value);case"true":return[B,1];case"false":return[B,0];case"param":return[b,...m(f.index)];case"local":return[b,...m(i+f.index)];case"number":return[...h(f.value),...C(T(f))?[]:[Ae,...ee[T(f)]]];case"convert":return k(f.value,f.type);case"outer":return[35,...m(1+f.index)];case"checked":return[...l(f.value),...f.whole?T(f)==="f32"?[Ft.floor,b,...m(c),Ot,D,S,z,I,b,...m(c)]:[qe.floor,b,...m(r),ae,D,S,z,I,b,...m(r)]:[]];case"call":return[...f.args.flatMap(h),ie,...m(a(f.index))];case"not":return[...h(f.value),kt];case"and":return[...h(f.left),...h(f.right),ze];case"or":return[...h(f.left),...h(f.right),Ke];case"add":case"subtract":case"multiply":case"divide":return[...g(f.left),...g(f.right),C(T(f))&&f.op!=="divide"?Dn[f.op]:T(f)==="f32"?Nt[f.op]:Ln[f.op]];case"mod":{let E=T(f);return E==="u32"?[...h(f.left),...h(f.right),Vn]:E==="i32"?[...h(f.left),...h(f.right),W,...m(p),Gn,W,...m(d),b,...m(p),Xe,b,...m(d),b,...m(d),B,0,qn,b,...m(d),b,...m(p),qt,B,0,Ye,ze,oe]:[..._(f.left),..._(f.right),ie,...m(s("mod",2,Z)),...ee[E]]}case"bits":return[...h(f.left),...h(f.right),f.name==="right"?f.type==="i32"?117:118:Hn[f.name]];case"math":{let E=T(f);if(C(E))return[B,0,...h(f.value),W,...m(d),Bt,b,...m(d),b,...m(d),B,0,Ye,oe];let M=(E==="f32"?Ft:qe)[f.name];return M!==void 0?[...g(f.value),M]:f.name==="round"?[..._(f.value),W,...m(u),qe.floor,W,...m(o),...U(1),Ze,b,...m(o),b,...m(u),b,...m(o),ue,...U(.5),Pt,oe,b,...m(u),Nn,...ee[E]]:[..._(f.value),ie,...m(s(f.name,1,Ee[f.name])),...ee[E]]}case"lt":case"gt":case"equals":{let E=T(f.left);if(C(E))return[...h(f.left),...h(f.right),jn[E][f.op]];let M=[...h(f.left),...J[E],...h(f.right),...J[E]];return $e(f.left)&&$e(f.right)?[...M,St[f.op]]:[...M,V,...m(u),V,...m(r),b,...m(r),b,...m(r),ae,b,...m(u),b,...m(u),ae,Ke,D,S,z,I,b,...m(r),b,...m(u),St[f.op]]}}}function k(f,E){let M=T(f);return C(E)?C(M)?h(f):[...h(f),...J[M],W,...m(r),zn,...U(2**31),Wt,D,q,b,...m(r),Re,vt,b,...m(r),ie,...m(s("i32",1,L.i32)),Re,I]:M===E?h(f):[...h(f),...J[M],...ee[E]]}let x=f=>f.flatMap(A);function A(f){switch(f.op){case"set":return[...h(f.value),V,...m(i+f.index)];case"if":return[...h(f.condition),D,S,...x(f.then),...f.otherwise.length?[vt,...x(f.otherwise)]:[],I];case"until":return[Ve,S,De,S,...h(f.condition),He,1,...x(f.body),je,0,I,I];case"repeat":{let E=d+1+y++;return[...g(f.times),V,...m(E),Ve,S,De,S,b,...m(E),...U(.5),Pt,kt,He,1,...x(f.body),b,...m(E),...U(1),ue,V,...m(E),je,0,I,I]}case"return":return[...l(f.value),Sn]}}let ce=x(n);return et([...t.map(Qe),v,v,v,Lt,q,q,...Array(y).fill(v)],[...ce,z])}function Je(e){let{bytes:t,imports:n}=Xn(e),{exports:s}=new WebAssembly.Instance(new WebAssembly.Module(t),{m:n}),a=s.memory,i=s.at,r=s.map;return({start:u,count:o,items:c,args:p,outer:d})=>{let y=o*8,l=Math.ceil((y*2-a.buffer.byteLength)/Qn);if(l>0&&a.grow(l),e.bindings.includes("item")){let g=new Float64Array(a.buffer,0,o);if(c)g.set(c);else for(let _=0;_<o;_++)g[_]=u+_}try{r(o,u,0,y,...p,...d)}catch(g){if(g instanceof WebAssembly.RuntimeError)return{fault:u+i.value};throw g}return{values:new Float64Array(a.buffer,y,o).slice()}}}function $e(e){return["const","param","number","outer","checked","call"].includes(e.op)?!0:e.op==="convert"?$e(e.value)||C(e.type):C(T(e))?!0:e.op==="math"&&["abs","floor","ceiling","round"].includes(e.name)}function m(e){let t=[];do{let n=e&127;e>>>=7,t.push(e?n|128:n)}while(e);return t}var U=e=>[68,...new Uint8Array(new Float64Array([e]).buffer)],Ge=e=>[67,...new Uint8Array(new Float32Array([e]).buffer)];function er(e){let t=[B];for(e|=0;;){let n=e&127;if(e>>=7,e===(n&64?-1:0))return[...t,n];t.push(n|128)}}var se=e=>{let t=[...e].map(n=>n.charCodeAt(0));return[...m(t.length),...t]},Te=(e,t)=>[96,...m(e.length),...e,...m(t.length),...t];function et(e,t){let n=[...m(e.length),...e.flatMap(s=>[1,s]),...t,I];return[...m(n.length),...n]}function H(e,t){if(t.length===0)return[];let n=[...m(t.length),...t.flat()];return[e,...m(n.length),...n]}function tr(){let e=new Map;return{async run({id:t,prepare:n,range:s,limitMs:a}){let i=e.get(t);if(!i){if(!n)throw new Error("The kernel was not sent.");i=nr(n.kernel,n.engine),e.set(t,i)}let r=performance.now(),u;try{u=await i.run(s,a)}catch(c){if(!(c instanceof N))throw c;u={failed:c.code,message:c.message}}let o={...u,engine:i.engine,ms:performance.now()-r};return"values"in o?Me(o,[o.values.buffer]):o}}}function nr(e,t){if(t==="webgpu")return{engine:"webgpu",run:$t(e)};if(G(e.program))return{engine:"wasm",run:Je(e)};if(t!=="js")try{return{engine:"wasm",run:Je(e)}}catch(n){if(t==="wasm")throw new Error(`WebAssembly cannot be used here: ${String(n)}`)}return{engine:"js",run:It(e)}}var Vt=()=>ye(tr());Vt();})();\n/*! Bundled license information:\n\ncomlink/dist/esm/comlink.mjs:\n  (**\n   * @license\n   * Copyright 2019 Google LLC\n   * SPDX-License-Identifier: Apache-2.0\n   *)\n*/\n';

// src/make-worker.ts
function makeWorker() {
  const url = URL.createObjectURL(new Blob([worker_source_default], { type: "text/javascript" }));
  try {
    return new Worker(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// src/signature.ts
function handwritten(source, language, text2) {
  const returned = source.returns?.type;
  if (returned !== void 0 && !["number", "integer", "boolean"].includes(String(returned))) {
    throw new ComputeError("NOT_CONVERTIBLE", `${source.name} is defined to return ${JSON.stringify(returned)}, not a number or a boolean.`);
  }
  return {
    language,
    source: text2,
    params: parametersOf(source),
    result: returned === "boolean" ? "bool" : returnTypeOf(source) ?? "num",
    ...wantsDouble(source) ? { double: true } : {}
  };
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
  if (isHandwritten(program)) return;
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
    /** By the hat of the function and the language. */
    this.implementations = /* @__PURE__ */ new Map();
    this.timeoutMs = DEFAULT_TIMEOUT_MS;
    this.taskCount = 0;
    this.error = "";
    this.manager = manager ?? new TaskManager({ createWorker: makeWorker });
    this.runtime = scratch.vm?.runtime;
    this.buffers = new Buffers(installArrays(this.runtime ?? {}));
    if (this.runtime) {
      const notes = { notes: (targetId, locale) => this.conversionNotes(targetId, locale) };
      this.runtime[CONVERSION_NOTES_PORT] = notes;
    }
    this.runtime?.on("PROJECT_STOP_ALL", () => this.manager.cancelAll("The project was stopped."));
    this.runtime?.on("RUNTIME_DISPOSED", () => {
      this.manager.release("The project was closed.");
      this.buffers.clear();
      this.implementations.clear();
      this.timeoutMs = DEFAULT_TIMEOUT_MS;
    });
    this.runtime?.on("targetWasRemoved", (target) => {
      for (const task of this.tasks.values()) {
        if (task.targetId === target.id) task.handle?.cancel("The sprite that started the task is gone.");
      }
    });
  }
  getInfo() {
    const japanese = isJapanese(this.scratch.translate);
    const menus = block_definitions_default.menus;
    const menuText = (text2) => (japanese ? japaneseMenuTexts[text2] : void 0) ?? this.scratch.translate(text2);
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
          const { text: text2, value } = typeof item === "string" ? { text: item, value: item } : item;
          return { text: menuText(text2), value };
        })
      }]))
    };
  }
  startItems(args, util) {
    this.startThenCall(args, () => this.itemsOf(args), util);
  }
  startCount(args, util) {
    this.startThenCall(args, () => this.countOf(args), util);
  }
  startInto(args, util) {
    this.startThenCall(args, () => readGiven(args.ITEMS, this.buffers), util, this.scratch.Cast.toString(args.BUFFER));
  }
  promiseItems(args, util) {
    return this.startPromise(args, () => this.itemsOf(args), util);
  }
  promiseCount(args, util) {
    return this.startPromise(args, () => this.countOf(args), util);
  }
  promiseInto(args, util) {
    return this.startPromise(args, () => readGiven(args.ITEMS, this.buffers), util, this.scratch.Cast.toString(args.BUFFER));
  }
  itemsOf({ ITEMS }) {
    const given = readGiven(ITEMS, this.buffers);
    if ("count" in given) throw new ComputeError("INVALID_INPUT", "The items must be a JSON array or a buffer.");
    return given;
  }
  countOf({ COUNT }) {
    return readCount(this.scratch.Cast.toNumber(COUNT));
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
  implement({ FUNCTION, LANGUAGE, SOURCE }, util) {
    this.attempt(() => {
      const language = this.scratch.Cast.toString(LANGUAGE);
      if (language !== "wat" && language !== "wgsl") throw new ComputeError("INVALID_INPUT", `There is no language ${language}.`);
      const source = this.sourceOf(FUNCTION, util.target.id);
      const text2 = this.scratch.Cast.toString(SOURCE);
      const key = implementationKey(source, language);
      this.implementations.delete(key);
      if (text2.trim() === "") return;
      try {
        const program = handwritten(source, language, text2);
        if (language === "wat") checkWat(program);
        else checkWgsl(program);
        this.implementations.set(key, { source: text2 });
      } catch (error) {
        if (error instanceof ComputeError) this.implementations.set(key, { error });
        throw error;
      }
    });
  }
  /** Works the items out twice, from the blocks in JavaScript and with the engine, and reports where they differ first. */
  async compare(args, util) {
    this.error = "";
    const handles = [];
    try {
      const engine = readEngine(this.scratch.Cast.toString(args.ENGINE));
      const given = readGiven(args.ITEMS, this.buffers);
      const requests = ["js", engine].map((choice) => this.request({ ...args, ENGINE: choice }, given, util.target.id, MAX_BUFFER));
      const [blocks, found] = await Promise.all(requests.map(({ request }) => new Promise((resolve, reject) => {
        handles.push(this.manager.submit(request, { onSettled: (outcome) => {
          if (outcome.state === "done") resolve(outcome.values);
          else reject(new ComputeError(outcome.error.code, `${request.engine === "js" ? "Blocks" : "Engine"}: ${outcome.error.message}`));
        } }));
      })));
      const tolerance = Math.max(0, this.scratch.Cast.toNumber(args.TOLERANCE));
      const item = blocks.findIndex((value, index) => Math.abs(value - found[index]) > tolerance * Math.max(1, Math.abs(value)));
      if (item < 0) return "";
      const shown = (value) => requests[0].program.result === "bool" ? value === 1 : value;
      return JSON.stringify({ item, blocks: shown(blocks[item]), engine: shown(found[item]) });
    } catch (error) {
      for (const handle of handles) handle.cancel();
      this.error = describe(error);
      return JSON.stringify({ error: this.error });
    }
  }
  /** For the tasks that start from now on. */
  setTimeLimit({ SECONDS }) {
    this.attempt(() => {
      const seconds = this.scratch.Cast.toNumber(SECONDS);
      if (seconds < 0) throw new ComputeError("INVALID_INPUT", "The time limit must be 0 or more seconds.");
      this.timeoutMs = seconds * 1e3;
    });
  }
  setBuffer({ BUFFER, NUMBERS, TYPE }) {
    this.attempt(() => {
      const type = NUMBER_TYPES[this.scratch.Cast.toString(TYPE)] ?? "num";
      const given = this.itemsOf({ ITEMS: NUMBERS });
      const input = readItems(given, { rule: "number", type }, MAX_BUFFER);
      if ("items" in input) this.buffers.set(this.scratch.Cast.toString(BUFFER), type, input.items, shapeOf(given));
    });
  }
  buffer({ BUFFER }) {
    return JSON.stringify({ $buffer: this.scratch.Cast.toString(BUFFER) });
  }
  /** For the blocks of TurboWarp-Arrays and the tasks of TurboWarp-Parallel. */
  bufferArray({ BUFFER }, util) {
    let array = "";
    this.attempt(() => {
      array = JSON.stringify(this.buffers.toArray(this.scratch.Cast.toString(BUFFER), util.target.id));
    });
    return array;
  }
  bufferItem({ BUFFER, INDEX }) {
    return this.buffers.item(this.scratch.Cast.toString(BUFFER), this.scratch.Cast.toNumber(INDEX));
  }
  bufferLength({ BUFFER }) {
    return this.buffers.length(this.scratch.Cast.toString(BUFFER));
  }
  replaceItem({ BUFFER, INDEX, VALUE }) {
    this.attempt(() => this.buffers.replace(
      this.scratch.Cast.toString(BUFFER),
      this.scratch.Cast.toNumber(INDEX),
      this.scratch.Cast.toNumber(VALUE)
    ));
  }
  deleteBuffer({ BUFFER }) {
    this.buffers.delete(this.scratch.Cast.toString(BUFFER));
  }
  attempt(work) {
    this.error = "";
    try {
      work();
    } catch (error) {
      this.error = describe(error);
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
  startThenCall(args, input, util, into2) {
    const callee = this.scratch.Cast.toString(args.THEN);
    const targetId = util.target.id;
    this.start(args, input, into2, targetId, (outcome, task) => {
      if (outcome.state !== "cancelled") this.callBack(callee, targetId, outcome, task, into2);
    });
  }
  startPromise(args, input, util, into2) {
    const port = this.port();
    if (!port) {
      this.error = describe(noPort());
      return "";
    }
    return JSON.stringify(port.adopt(new Promise((resolve, reject) => {
      this.start(args, input, into2, util.target.id, (outcome) => {
        if (outcome.state === "done") resolve(outcome.result);
        else reject(new Error(outcome.error));
      });
    })));
  }
  /** Every start makes a task, also one that cannot run, so that its end is always reported the same way. */
  start(args, input, into2, targetId, settled) {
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
      const given = input();
      const { request, program, source } = this.request(args, given, targetId, into2 === void 0 ? MAX_ITEMS : MAX_BUFFER);
      task.handle = this.manager.submit(request, {
        onStarted: () => {
          task.state = "running";
        },
        onProgress: (done, total) => {
          task.progress = Math.floor(done / total * 100);
        },
        onSettled: (outcome) => {
          task.engine = outcome.stats.engine ?? "";
          task.ms = Math.round(outcome.stats.totalMs * 10) / 10;
          finish(outcome.state === "done" ? this.keep(outcome.values, program, source, into2, shapeOf(given)) : { state: outcome.state, error: describe(outcome.error) });
        }
      });
    } catch (error) {
      this.error = describe(error);
      queueMicrotask(() => finish({ state: "failed", error: describe(error) }));
    }
  }
  request(args, given, targetId, max) {
    const engine = readEngine(this.scratch.Cast.toString(args.ENGINE));
    const { source, program, outer: variables } = this.programFor(args.FUNCTION, engine, targetId);
    const { bindings, args: values, itemRule } = bindArguments(source, program.params, args.ARGS, "count" in given);
    const outer = variables.map((variable) => this.read(variable));
    const input = readItems(given, itemRule, max);
    if (engine === "webgpu") checkSinglePrecision(program, input, values, outer, bindings);
    return { request: { kernel: { program, bindings }, input, args: values, outer, engine, timeoutMs: this.timeoutMs }, program, source };
  }
  /** What was written by hand for the engine comes before the blocks. */
  programFor(name, engine, targetId) {
    const source = this.sourceOf(name, targetId);
    const language = engine === "webgpu" ? "wgsl" : "wat";
    const written = engine === "js" ? void 0 : this.implementations.get(implementationKey(source, language));
    if (!written) return this.convert(name, targetId);
    if ("error" in written) throw written.error;
    return { source, program: handwritten(source, language, written.source), outer: [] };
  }
  /** The outcome of a task that is done, in the buffer if there is one. */
  keep(values, program, source, into2, shape) {
    const item = program.result !== "bool" && source.returns?.type === "integer" ? values.findIndex((value) => !Number.isInteger(value)) : -1;
    if (item >= 0) {
      return { state: "failed", error: describe(new ComputeError("NUMERIC", `Item ${item} (from 0) gives ${values[item]}, not a whole number.`, { item })) };
    }
    if (into2 === void 0) return { state: "done", result: program.result === "bool" ? Array.from(values, (value) => value === 1) : [...values] };
    try {
      this.buffers.set(into2, program.result, values, shape);
      return { state: "done", result: into2 };
    } catch (error) {
      return { state: "failed", error: describe(error) };
    }
  }
  callBack(callee, targetId, outcome, task, into2) {
    const port = this.port();
    if (!port || !this.runtime?.getTargetById(targetId)) return;
    const all = {
      result: outcome.state === "done" ? outcome.result : into2 === void 0 ? [] : "",
      error: outcome.state === "done" ? "" : outcome.error,
      task: task.id
    };
    const declared = port.resolve(callee, targetId)?.parameters.properties ?? {};
    const args = Object.fromEntries(Object.entries(all).filter(([name]) => Object.hasOwn(declared, name)));
    void callFunction(port, callee, args, targetId).then((failure) => {
      if (failure !== void 0) this.error = `The function to call afterwards failed: ${failure}`;
    });
  }
  conversionNotes(targetId, locale) {
    const notes = /* @__PURE__ */ new Map();
    if (!this.runtime || !this.port()) return [];
    const originals = this.runtime.targets.filter(({ isOriginal }) => isOriginal !== false);
    for (const { callee, targetId: from } of readUses(originals, extensionConfig.id)) {
      let source;
      try {
        source = this.port()?.resolve(callee, from);
        if (source) this.convert(callee, from);
      } catch (error) {
        if (!source || !(error instanceof ComputeError)) continue;
        const place = error.place.blockId && error.place.targetId ? error.place : source;
        if (place.targetId === targetId && !notes.has(place.blockId)) {
          notes.set(place.blockId, { blockId: place.blockId, message: noteText(callee, error, locale) });
        }
      }
    }
    return [...notes.values()];
  }
  sourceOf(name, targetId) {
    const port = this.port();
    if (!port) throw noPort();
    const callee = this.scratch.Cast.toString(name);
    const source = port.resolve(callee, targetId);
    if (!source) throw new ComputeError("INVALID_INPUT", `There is no function ${callee} here.`);
    return source;
  }
  convert(name, targetId) {
    const source = this.sourceOf(name, targetId);
    const port = this.port();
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
    const number2 = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    if (typeof number2 !== "number" || !Number.isFinite(number2)) {
      throw new ComputeError("INVALID_INPUT", `The variable ${name} must hold a number.`);
    }
    return number2;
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
var shapeOf = (given) => "buffer" in given ? given.buffer.shape : void 0;
var implementationKey = ({ blockId }, language) => `${language} ${blockId}`;
function readEngine(value) {
  if (value === "auto" || value === "wasm" || value === "js" || value === "webgpu") return value;
  throw new ComputeError("INVALID_INPUT", `There is no engine ${value}.`);
}
var noPort = () => new ComputeError("UNAVAILABLE", "Add TurboWarp-Named-Functions 0.22.0 or newer to the project.");
function describe(error) {
  if (error instanceof Error && "code" in error) return `${String(error.code)}: ${error.message}`;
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
