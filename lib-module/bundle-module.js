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

// node_modules/.pnpm/@kubohiroya+turbowarp-runtime-adapter@0.8.4/node_modules/@kubohiroya/turbowarp-runtime-adapter/dist/ports.js
var SYMBOLS_PORT = Symbol.for("@kubohiroya/turbowarp-named-values/symbols/v1");
var FUNCTION_CALLS_PORT = Symbol.for("@kubohiroya/turbowarp-named-functions/function-calls/v1");
var ERRORS_PORT = Symbol.for("@kubohiroya/turbowarp-named-functions/errors/v1");
function catchesErrors(runtime, thread) {
  const port = runtime && Reflect.get(runtime, ERRORS_PORT);
  return thread !== void 0 && port?.catches?.(thread) === true;
}

// node_modules/.pnpm/@kubohiroya+turbowarp-arrays@0.1.2/node_modules/@kubohiroya/turbowarp-arrays/lib-module/errors.js
var ArrayError = class extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "ArrayError";
  }
};

// node_modules/.pnpm/@kubohiroya+turbowarp-arrays@0.1.2/node_modules/@kubohiroya/turbowarp-arrays/lib-module/types.js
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

// node_modules/.pnpm/@kubohiroya+turbowarp-arrays@0.1.2/node_modules/@kubohiroya/turbowarp-arrays/lib-module/table.js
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

// node_modules/.pnpm/@kubohiroya+turbowarp-arrays@0.1.2/node_modules/@kubohiroya/turbowarp-arrays/lib-module/port.js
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
      description: "Reports the state (queued, running, done, failed or cancelled), the percentage done, the engine that really ran (wasm, js or webgpu), the time in milliseconds, how many steps through a table were done, or the error of a task. The last 100 finished tasks are kept.",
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
      description: "Like the other start blocks, but keeps the results in a buffer, for up to 16,777,216 items. The items are a JSON array, `buffer [BUFFER]`, an array of TurboWarp-Arrays, or a count, where every item is its own number from 0. The function to call afterwards gets the name of the buffer as `result`, or empty text after an error. The buffer changes only when the task is done.",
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
      opcode: "startCollect",
      blockType: "COMMAND",
      text: "collect numbers of [ITEMS] where [FUNCTION] is true arguments [ARGS] on [ENGINE] into buffer [BUFFER] then call [THEN]",
      description: "Looks at every item and puts the numbers of those for which the function returns true into a buffer. They count from 0 and come in rising order, as integers of the type u32. The length of the buffer says how many there are; it is 0 if there is none. The items are the same as for the other buffer blocks. In a table or picture, a number counts through all rows.",
      arguments: {
        FUNCTION: {
          type: "STRING",
          defaultValue: "wanted"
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
          defaultValue: "found"
        },
        THEN: {
          type: "STRING",
          defaultValue: "show result"
        }
      }
    },
    {
      opcode: "promiseCollect",
      blockType: "REPORTER",
      text: "collect numbers of [ITEMS] where [FUNCTION] is true arguments [ARGS] on [ENGINE] into buffer [BUFFER]",
      description: "Starts the same work and reports a promise for the name of the buffer, to use with the `await` blocks of Named Functions.",
      arguments: {
        FUNCTION: {
          type: "STRING",
          defaultValue: "wanted"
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
          defaultValue: "found"
        }
      }
    },
    {
      opcode: "startSteps",
      blockType: "COMMAND",
      text: "step all cells of [ITEMS] with [FUNCTION] [TIMES] times around [AROUND] beyond the edge [EDGE] arguments [ARGS] on [ENGINE] into buffer [BUFFER] then call [THEN]",
      description: "Works out every cell of a table from the cells around it, and does so again with the results, as often as it says: the Game of Life, heat that spreads, and so on. The table is an array of TurboWarp-Arrays with rows and columns, or a buffer made from one. The function gets the cell, then its number, and reads others with `cell around`, up to AROUND cells far (0 to 15). All cells of a step see the cells as they were before it. What it returns has the type of the cell. Only the last step goes into the buffer. With WebGPU the cells stay on the GPU in between, and those around are read from a ring buffer. With WebAssembly and JavaScript one Worker does it all.",
      arguments: {
        FUNCTION: {
          type: "STRING",
          defaultValue: "next"
        },
        ITEMS: {
          type: "STRING",
          defaultValue: "cells"
        },
        TIMES: {
          type: "NUMBER",
          defaultValue: "1"
        },
        AROUND: {
          type: "NUMBER",
          defaultValue: "1"
        },
        EDGE: {
          type: "STRING",
          defaultValue: "wrap",
          menu: "edges"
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
          defaultValue: "cells"
        },
        THEN: {
          type: "STRING",
          defaultValue: "show result"
        }
      }
    },
    {
      opcode: "promiseSteps",
      blockType: "REPORTER",
      text: "step all cells of [ITEMS] with [FUNCTION] [TIMES] times around [AROUND] beyond the edge [EDGE] arguments [ARGS] on [ENGINE] into buffer [BUFFER]",
      description: "Starts the same work and reports a promise for the name of the buffer, to use with the `await` blocks of Named Functions.",
      arguments: {
        FUNCTION: {
          type: "STRING",
          defaultValue: "next"
        },
        ITEMS: {
          type: "STRING",
          defaultValue: "cells"
        },
        TIMES: {
          type: "NUMBER",
          defaultValue: "1"
        },
        AROUND: {
          type: "NUMBER",
          defaultValue: "1"
        },
        EDGE: {
          type: "STRING",
          defaultValue: "wrap",
          menu: "edges"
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
          defaultValue: "cells"
        }
      }
    },
    {
      opcode: "startSettle",
      blockType: "COMMAND",
      text: "step all cells of [ITEMS] with [FUNCTION] until they settle, at most [TIMES] times, when no cell differs from [BACK] by more than [WITHIN] around [AROUND] beyond the edge [EDGE] arguments [ARGS] on [ENGINE] into buffer [BUFFER] then call [THEN]",
      description: "Steps through a table like the block above, but ends after the first step in which no cell differs by more than WITHIN from what it was one step ago, or two steps ago: then cells that only blink, as in the Game of Life, have settled as well. It ends after TIMES steps in any case. `steps` of the task tells how many were done. A small difference does not mean that the cells are close to where they would end up: what changes slowly can still go far. Fractions are rounded differently on WebGPU, so the number of steps can differ a little between engines.",
      arguments: {
        FUNCTION: {
          type: "STRING",
          defaultValue: "next"
        },
        ITEMS: {
          type: "STRING",
          defaultValue: "cells"
        },
        TIMES: {
          type: "NUMBER",
          defaultValue: "1000"
        },
        BACK: {
          type: "STRING",
          defaultValue: "previous",
          menu: "backs"
        },
        WITHIN: {
          type: "NUMBER",
          defaultValue: "0"
        },
        AROUND: {
          type: "NUMBER",
          defaultValue: "1"
        },
        EDGE: {
          type: "STRING",
          defaultValue: "wrap",
          menu: "edges"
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
          defaultValue: "cells"
        },
        THEN: {
          type: "STRING",
          defaultValue: "show result"
        }
      }
    },
    {
      opcode: "promiseSettle",
      blockType: "REPORTER",
      text: "step all cells of [ITEMS] with [FUNCTION] until they settle, at most [TIMES] times, when no cell differs from [BACK] by more than [WITHIN] around [AROUND] beyond the edge [EDGE] arguments [ARGS] on [ENGINE] into buffer [BUFFER]",
      description: "Starts the same work and reports a promise for the name of the buffer, to use with the `await` blocks of Named Functions.",
      arguments: {
        FUNCTION: {
          type: "STRING",
          defaultValue: "next"
        },
        ITEMS: {
          type: "STRING",
          defaultValue: "cells"
        },
        TIMES: {
          type: "NUMBER",
          defaultValue: "1000"
        },
        BACK: {
          type: "STRING",
          defaultValue: "previous",
          menu: "backs"
        },
        WITHIN: {
          type: "NUMBER",
          defaultValue: "0"
        },
        AROUND: {
          type: "NUMBER",
          defaultValue: "1"
        },
        EDGE: {
          type: "STRING",
          defaultValue: "wrap",
          menu: "edges"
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
          defaultValue: "cells"
        }
      }
    },
    {
      opcode: "startReduce",
      blockType: "COMMAND",
      text: "reduce [FUNCTION] of [ITEMS] arguments [ARGS] with [COMBINE] from [INITIAL] on [ENGINE] then call [THEN]",
      description: "Calls a named function for every item, as `start computing` does, and combines the results to one value, without keeping them. COMBINE is a function of two arguments, the result so far and a value, as `reduce` of TurboWarp-Collections takes it. It may be called for parts of the items first and for what these gave afterwards, so it has to give the same however the items are grouped: adding, the largest, or `and`, but not subtracting. All of its types and the one that FUNCTION returns are the same. INITIAL is combined once, with the value of all items, and is the result if there are none. ITEMS can also be a count, up to 4,294,967,295. THEN gets the value as `result`.",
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
        COMBINE: {
          type: "STRING",
          defaultValue: "add"
        },
        INITIAL: {
          type: "STRING",
          defaultValue: "0"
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
      opcode: "promiseReduce",
      blockType: "REPORTER",
      text: "reduce [FUNCTION] of [ITEMS] arguments [ARGS] with [COMBINE] from [INITIAL] on [ENGINE]",
      description: "Starts the same work and reports a promise for the value, to use with the `await` blocks of Named Functions.",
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
        COMBINE: {
          type: "STRING",
          defaultValue: "add"
        },
        INITIAL: {
          type: "STRING",
          defaultValue: "0"
        },
        ENGINE: {
          type: "STRING",
          defaultValue: "auto",
          menu: "engines"
        }
      }
    },
    {
      opcode: "neighbor",
      blockType: "REPORTER",
      text: "cell around: right [RIGHT] down [DOWN]",
      description: "In a function that steps through a table, reports a cell by how far it is from the own one; negative numbers are to the left and up, and 0 and 0 is the cell itself. true and false are 1 and 0. Farther away than the start block says, the task fails with `OUTSIDE`. Anywhere else it reports empty text.",
      arguments: {
        RIGHT: {
          type: "NUMBER",
          defaultValue: "1"
        },
        DOWN: {
          type: "NUMBER",
          defaultValue: "0"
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
      description: "Reports why the last start or conversion check failed, or empty text. In `try` of Named Functions, a block that fails goes to `if it fails` instead.",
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
        "steps",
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
    },
    edges: {
      acceptReporters: true,
      items: [
        {
          text: "opposite edge",
          value: "wrap"
        },
        {
          text: "0",
          value: "zero"
        }
      ]
    },
    backs: {
      acceptReporters: true,
      items: [
        {
          text: "the step before",
          value: "previous"
        },
        {
          text: "two steps ago",
          value: "two ago"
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
    case "size":
    case "neighbor":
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
var MAX_BUFFER = 2 ** 24;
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
    const made = new ARRAYS[type](numbers);
    const old = this.all.get(name);
    const before = old && this.arrays.read(old.ref);
    this.delete(name);
    try {
      this.all.set(name, { type, ref: this.arrays.adopt(made, { shape, keep: "project" }), length: made.length });
    } catch (error) {
      if (before) this.all.set(name, { ...old, ref: this.arrays.adopt(before.array, { shape: before.shape, keep: "project" }) });
      throw error;
    }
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

// src/grid.ts
var MAX_AROUND = 15;

// src/read-arrays.ts
var GPU_LENGTH = 2 ** 24;
var GPU_BYTES = 128 * 1024 * 1024;
var KINDS2 = {
  Float64Array: "f64",
  Float32Array: "f32",
  Int32Array: "i32",
  Uint32Array: "u32",
  Int16Array: "i16",
  Uint16Array: "u16",
  Int8Array: "i8",
  Uint8Array: "u8",
  Uint8ClampedArray: "u8"
};
function snapshot({ name, table, picture }, { numbers, shape }, gpu, copied) {
  const invalid3 = (reason) => new ComputeError("INVALID_INPUT", `The array ${name} ${reason}`);
  const size = (wanted) => wanted.join(" x ");
  if (table && shape.length !== 2) throw invalid3(`has ${size(shape)} numbers, and so no rows and columns.`);
  if (picture && (shape.length !== 3 || shape[2] !== 4)) throw invalid3(`has ${size(shape)} numbers, which is not a picture.`);
  if (copied) return copied;
  const kind = KINDS2[Object.prototype.toString.call(numbers).slice(8, -1)];
  if (gpu && numbers.length > GPU_LENGTH) throw new ComputeError("LIMIT", `The array ${name} has more than the ${GPU_LENGTH} numbers that WebGPU can count.`);
  if (["f64", "f32", "i32", "u32"].includes(kind)) {
    const whole = gpu ? GPU_LENGTH : Infinity;
    for (let index = 0; index < numbers.length; index++) {
      const value = numbers[index];
      if (!Number.isFinite(value)) throw invalid3(`holds ${value} at ${index} (from 0), which is not a finite number.`);
      if (gpu && (Number.isInteger(value) ? Math.abs(value) > whole : !Number.isFinite(Math.fround(value)))) {
        throw invalid3(`holds ${value} at ${index} (from 0). WebGPU works with 32-bit numbers, which hold whole numbers only up to ${GPU_LENGTH}.`);
      }
    }
  }
  return { kind, numbers: numbers.slice(), rows: shape[0], columns: shape[1] ?? 1 };
}
function layOut(arrays, sizeOf) {
  const known = /* @__PURE__ */ new Map();
  let size = 0;
  const addresses = arrays.map((array) => {
    const found = known.get(array.numbers);
    if (found !== void 0) return found;
    const address = size;
    known.set(array.numbers, address);
    size += sizeOf(array);
    return address;
  });
  return { addresses, size };
}
function checkGpuBytes(arrays) {
  const bytes = layOut(arrays, gpuWords).size * 4;
  if (bytes > GPU_BYTES) throw new ComputeError("LIMIT", `The arrays that the function reads take ${bytes} bytes, more than the ${GPU_BYTES} for WebGPU.`);
}
var perWord = (kind) => kind === "u8" || kind === "i8" ? 4 : kind === "u16" || kind === "i16" ? 2 : 1;
var gpuWords = ({ kind, numbers }) => Math.ceil(numbers.length / perWord(kind));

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
var F64_LE = 101;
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
var LOADS = {
  f64: { size: 3, code: [43, 3, 0] },
  f32: { size: 2, code: [42, 2, 0, PROMOTE] },
  i32: { size: 2, code: [40, 2, 0, F64_OF_I32] },
  u32: { size: 2, code: [40, 2, 0, F64_OF_U32] },
  i16: { size: 1, code: [46, 1, 0, F64_OF_I32] },
  u16: { size: 1, code: [47, 1, 0, F64_OF_I32] },
  i8: { size: 0, code: [44, 0, 0, F64_OF_I32] },
  u8: { size: 0, code: [45, 0, 0, F64_OF_I32] }
};
var ARRAY_GLOBALS = ["address", "length", "rows", "columns"];
function compileWasm(kernel) {
  const { program, bindings, arrays = [] } = kernel;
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
    body: compileFunction(body, importIndex, (index) => imported.length + index, program.outer, arrays, kernel.grid?.around)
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
function assemble({ program: { params, result }, bindings, arrays = [], grid }, functions, imported, kernel, outerCount, place) {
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
    ...grid ? [GET, 2, 36, ...u32(arrayGlobal(outerCount, arrays.length, 0))] : [],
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
    ...section(6, [
      [I32, 1, I32_CONST, 0, END2],
      ...outer.map(() => [F64, 1, ...f64(0), END2]),
      ...Array.from({ length: 1 + arrays.length * ARRAY_GLOBALS.length + (grid ? 2 : 0) }, () => [I32, 1, I32_CONST, 0, END2])
    ]),
    ...section(7, [
      [...text("map"), 0, ...u32(imported.length + functions.length)],
      [...text("memory"), 2, 0],
      [...text("at"), 3, 0],
      [...text("outside"), 3, ...u32(1 + outerCount)],
      ...arrays.flatMap((_, array) => ARRAY_GLOBALS.map((name, index) => [...text(`${name}${array}`), 3, ...u32(arrayGlobal(outerCount, array, index))])),
      ...grid ? [[...text("stride"), 3, ...u32(arrayGlobal(outerCount, arrays.length, 1))]] : []
    ]),
    ...section(10, [...functions.map(({ body }) => body), mapBody])
  ]);
  if (place) place.end = bytes.length - mapBody.length;
  return bytes;
}
var arrayGlobal = (outerCount, array, index) => 2 + outerCount + array * ARRAY_GLOBALS.length + index;
function compileFunction({ params, locals, body }, importIndex, functionIndex, outerCount, arrays, around = 0) {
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
  const arrayInfo = (array, what) => [35, ...u32(arrayGlobal(outerCount, array, ARRAY_GLOBALS.indexOf(what)))];
  const place = (at, array, limit2) => [
    ...expression(at),
    TEE,
    ...u32(x),
    ...f64(0),
    F64_GE,
    GET,
    ...u32(x),
    ...arrayInfo(array, limit2),
    F64_OF_U32,
    F64_LT,
    I32_AND,
    GET,
    ...u32(x),
    NATIVE.floor,
    GET,
    ...u32(x),
    F64_EQ,
    I32_AND,
    I32_EQZ,
    IF,
    VOID2,
    I32_CONST,
    1,
    36,
    ...u32(1 + outerCount),
    UNREACHABLE,
    END2,
    GET,
    ...u32(x),
    U32_OF_F64
  ];
  const offset = (value) => [
    ...expression(value),
    TEE,
    ...u32(x),
    F64_ABS,
    ...f64(around),
    F64_LE,
    GET,
    ...u32(x),
    NATIVE.floor,
    GET,
    ...u32(x),
    F64_EQ,
    I32_AND,
    I32_EQZ,
    IF,
    VOID2,
    I32_CONST,
    1,
    36,
    ...u32(1 + outerCount),
    UNREACHABLE,
    END2,
    GET,
    ...u32(x),
    I32_OF_F64
  ];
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
      case "size":
        return [...arrayInfo(node.array, node.what), F64_OF_U32];
      case "read": {
        const { array, at: [first, second], channel } = node;
        const { size, code: load } = LOADS[arrays[array]];
        return [
          ...arrayInfo(array, "address"),
          ...!second ? place(first, array, "length") : [
            ...place(first, array, "rows"),
            ...arrayInfo(array, "columns"),
            INTEGER.multiply,
            ...place(second, array, "columns"),
            I32_ADD
          ],
          ...channel === void 0 ? [] : [I32_CONST, 2, BITS.left, I32_CONST, channel, I32_ADD],
          // What makes it a 64-bit number comes after the three bytes that load it.
          I32_CONST,
          size,
          BITS.left,
          I32_ADD,
          ...node.type ? load.slice(0, 3) : load
        ];
      }
      case "neighbor":
        return [
          35,
          ...u32(arrayGlobal(outerCount, arrays.length, 0)),
          ...offset(node.down),
          35,
          ...u32(arrayGlobal(outerCount, arrays.length, 1)),
          INTEGER.multiply,
          I32_ADD,
          ...offset(node.right),
          I32_CONST,
          3,
          BITS.left,
          I32_ADD,
          ...LOADS.f64.code
        ];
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
  if (["const", "param", "number", "outer", "checked", "call", "read", "size", "neighbor"].includes(value.op)) return true;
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
var COLLECTS = /* @__PURE__ */ new Set(["startCollect", "promiseCollect"]);
var STEPS = /* @__PURE__ */ new Set(["startSteps", "promiseSteps", "startSettle", "promiseSettle"]);
var REDUCES = /* @__PURE__ */ new Set(["startReduce", "promiseReduce"]);
var STARTS = /* @__PURE__ */ new Set([...COLLECTS, ...STEPS, "startItems", "startCount", "startInto", "promiseItems", "promiseCount", "promiseInto"]);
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
      if (REDUCES.has(name)) {
        for (const input of ["FUNCTION", "COMBINE"]) {
          const used = typed(block, input, blocks);
          if (used) starts.push({ callee: used, targetId, plain: true, ...input === "COMBINE" ? { combine: true } : {}, language: void 0 });
        }
        continue;
      }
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
      starts.push({ callee, targetId, ...COLLECTS.has(name) ? { collect: true } : {}, ...STEPS.has(name) ? {} : { plain: true }, language: engine === "js" ? void 0 : engine === "webgpu" ? "wgsl" : "wat" });
    }
  }
  const uses = /* @__PURE__ */ new Map();
  for (const { language, ...use } of starts) {
    if (language === void 0 || !written.has(key(use, language))) uses.set(key(use), { ...uses.get(key(use)), ...use });
  }
  return [...uses.values()];
}
function noteText(callee, error, locale) {
  const { reason, japanese } = error.place;
  return /^ja(?:-|$)/iu.test(locale) ? `\u95A2\u6570 ${callee} \u3092\u8A08\u7B97\u7528\u306B\u5909\u63DB\u3067\u304D\u307E\u305B\u3093\uFF1A${japanese ?? error.message}` : `${callee} cannot be converted for computing: ${reason ?? error.message}`;
}

// src/function-port.ts
var FUNCTION_CALLS_PORT2 = Symbol.for("@kubohiroya/turbowarp-named-functions/function-calls/v1");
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

// src/grid-input.ts
var BACK = { previous: 1, "two ago": 2 };
var invalid = (message) => new ComputeError("INVALID_INPUT", message);
function readGrid({ times, around, edge, settle }, shape) {
  if (!Number.isInteger(times) || times < 0) throw invalid("The number of steps must be a whole number, 0 or more.");
  if (!Number.isInteger(around) || around < 0 || around > MAX_AROUND) throw invalid(`The cells around must reach 0 to ${MAX_AROUND} cells far.`);
  if (edge !== "wrap" && edge !== "zero") throw invalid(`There is no edge ${edge}.`);
  const back = settle && BACK[settle.back];
  if (settle && !back) throw invalid(`Cells cannot be compared with ${settle.back}.`);
  if (settle && !(Number.isFinite(settle.within) && settle.within >= 0)) throw invalid("The difference must be a number, 0 or more.");
  if (shape?.length !== 2) throw invalid("The cells must be a table: an array with rows and columns, or a buffer made from one.");
  return { rule: { around, edge, ...back ? { back } : {} }, size: { rows: shape[0], columns: shape[1], times, ...settle ? { within: settle.within } : {} } };
}
function checkNoNeighbor({ name }, { neighbor }) {
  if (!neighbor) return;
  throw new ComputeError("NOT_CONVERTIBLE", `${name} reads the cells around its own, which only a function that steps through a table can do.`, {
    ...neighbor,
    reason: "The cells around are known only to a function that steps through a table",
    japanese: "\u300C\u307E\u308F\u308A\u306E\u30DE\u30B9\u300D\u3092\u8AAD\u3081\u308B\u306E\u306F\u3001\u8868\u306E\u30DE\u30B9\u3092\u9032\u3081\u308B\u95A2\u6570\u3060\u3051\u3067\u3059"
  });
}
function checkStep({ name }, program, item) {
  if ("language" in program) {
    throw new ComputeError("NOT_CONVERTIBLE", `${name} is written by hand for this engine, but stepping through a table works only with blocks.`, {
      japanese: `${name} \u306F\u3053\u306E\u5B9F\u884C\u5148\u5411\u3051\u306B\u624B\u3067\u66F8\u304B\u308C\u3066\u3044\u307E\u3059\u304C\u3001\u8868\u306E\u30DE\u30B9\u3092\u9032\u3081\u308B\u306B\u306F\u30D6\u30ED\u30C3\u30AF\u306E\u95A2\u6570\u304C\u5FC5\u8981\u3067\u3059`
    });
  }
  if (program.result === item.type) return;
  const named2 = (type) => type === "bool" ? "a boolean" : type === "num" ? "a number without a type" : type;
  const japanese = (type) => type === "bool" ? "\u771F\u507D\u5024" : type === "num" ? "\u578B\u3092\u6307\u5B9A\u3057\u306A\u3044\u6570" : ` ${type} `;
  throw new ComputeError("NOT_CONVERTIBLE", `${name} takes a cell that is ${named2(item.type)} but returns ${named2(program.result)}, which cannot be the cell of the next step.`, {
    japanese: `${name} \u304C\u53D7\u3051\u53D6\u308B\u30DE\u30B9\u306F${japanese(item.type)}\u3001\u8FD4\u3059\u306E\u306F${japanese(program.result)}\u3067\u3059\u3002\u6B21\u306E\u56DE\u306E\u30DE\u30B9\u306B\u306A\u308B\u3088\u3046\u306B\u3001\u578B\u3092\u305D\u308D\u3048\u3066\u304F\u3060\u3055\u3044`
  });
}
function wholeSteps(program, { rule, type }) {
  if (rule !== "integer" || isInteger(type)) return program;
  const { params, locals, body, result } = program;
  const args = params.map((param, index) => ({ op: "param", index, type: param.type }));
  return {
    ...program,
    functions: [...program.functions, { params, locals, body, result }],
    locals: [],
    body: [{ op: "return", value: { op: "checked", whole: true, value: { op: "call", index: program.functions.length, type: result, args } } }]
  };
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
var NEIGHBOR = `${extensionConfig.id}_neighbor`;
var BITS2 = `${extensionConfig.id}_bitwise`;
var BIT_OPERATIONS = { AND: "and", OR: "or", XOR: "xor", "<<": "left", ">>": "right" };
var NUMBER_TYPES = { i32: "i32", u32: "u32", f32: "f32", f64: "num" };
var FORMATS = {
  integer: { int32: "i32", uint32: "u32" },
  number: { float: "f32", double: "f64" }
};
var BUFFER = { item: `${extensionConfig.id}_bufferItem`, length: `${extensionConfig.id}_bufferLength` };
var ARRAY = { item: "kubohiroyaarrays_item", at: "kubohiroyaarrays_at", pixel: "kubohiroyaarrays_pixel", info: "kubohiroyaarrays_info" };
var SIZES = { length: 0, rows: 0, columns: 0 };
var CHANNELS = { red: 0, green: 1, blue: 2, opacity: 3 };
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
  const shared = { project, functions: [], known: /* @__PURE__ */ new Map(), outer: [], arrays: [], double: false, count: 0 };
  const body = new Lowering(source, shared).run();
  return { program: { version: 2, ...body, functions: shared.functions, outer: shared.outer.length, ...shared.double ? { double: true } : {} }, outer: shared.outer, arrays: shared.arrays, ...shared.neighbor ? { neighbor: shared.neighbor } : {} };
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
      case ARRAY.item:
        return { op: "read", array: this.array(block, "ARRAY"), at: [into(number2("INDEX"), "num")] };
      case ARRAY.at:
        return { op: "read", array: this.array(block, "ARRAY", "table"), at: [into(number2("ROW"), "num"), into(number2("COLUMN"), "num")] };
      case ARRAY.pixel:
        return {
          op: "read",
          array: this.array(block, "PICTURE", "picture"),
          at: [into(number2("Y"), "num"), into(number2("X"), "num")],
          channel: CHANNELS[this.choice(block, "CHANNEL", CHANNELS)]
        };
      case ARRAY.info: {
        const info = String(block.fields?.INFO?.value);
        if (!Object.hasOwn(SIZES, info)) this.fail(block, `Only the length, rows and columns can be computed with, not ${info}`, "\u8A08\u7B97\u306B\u4F7F\u3048\u308B\u306E\u306F\u3001\u9577\u3055\u30FB\u884C\u6570\u30FB\u5217\u6570\u3060\u3051\u3067\u3059");
        return { op: "size", array: this.array(block, "ARRAY"), what: info };
      }
      case BUFFER.item:
        return { op: "read", array: this.buffer(block), at: [into(number2("INDEX"), "num")] };
      case BUFFER.length:
        return { op: "size", array: this.buffer(block), what: "length" };
      case NEIGHBOR:
        this.shared.neighbor ??= { targetId: this.source.targetId, blockId: block.id };
        return { op: "neighbor", right: into(number2("RIGHT"), "num"), down: into(number2("DOWN"), "num") };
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
  /** The array has to be in a variable, as its value at the start can be read before the task. */
  array(block, input, shape) {
    const inside = this.blocks[block.inputs?.[input]?.block ?? ""];
    const { id, value } = inside?.opcode === "data_variable" ? inside.fields?.VARIABLE ?? {} : {};
    if (typeof id !== "string") this.fail(block, "The array must be given as a variable", "\u914D\u5217\u30C7\u30FC\u30BF\u306F\u3001\u5909\u6570\u306B\u5165\u308C\u3066\u304B\u3089\u3001\u305D\u306E\u5909\u6570\u3092\u3053\u3053\u306B\u5165\u308C\u3066\u304F\u3060\u3055\u3044");
    const { targetId } = this.source;
    return this.reading({ name: String(value), variable: { targetId, id, name: String(value) } }, shape);
  }
  buffer(block) {
    return this.reading({ name: this.literal(block, "BUFFER", "The buffer", "\u30D0\u30C3\u30D5\u30A1\u30FC\u306E\u540D\u524D") });
  }
  reading(wanted, shape) {
    const { arrays } = this.shared;
    const found = arrays.findIndex(({ name, variable }) => wanted.variable ? variable?.id === wanted.variable.id && variable.targetId === wanted.variable.targetId : !variable && name === wanted.name);
    const index = found >= 0 ? found : arrays.push({ ...wanted, table: false, picture: false }) - 1;
    if (shape) arrays[index][shape] = true;
    return index;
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
  literal(block, name, what = name, japanese = `${name} `) {
    const text2 = this.blocks[block.inputs?.[name]?.block ?? ""];
    if (text2?.opcode !== "text") this.fail(block, `${what} must be typed text`, `${japanese}\u306B\u306F\u3001\u30D6\u30ED\u30C3\u30AF\u3067\u306F\u306A\u304F\u6587\u5B57\u3092\u76F4\u63A5\u5165\u308C\u3066\u304F\u3060\u3055\u3044`);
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
var invalid2 = (message, item) => new ComputeError("INVALID_INPUT", message, item === void 0 ? {} : { item });
function parse2(value, what) {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    throw invalid2(`${what} must be JSON.`);
  }
}
function bindArguments(source, params, text2, counted) {
  const values = parse2(text2, "The arguments");
  if (typeof values !== "object" || values === null || Array.isArray(values)) throw invalid2("The arguments must be a JSON object.");
  const given = values;
  for (const name of Object.keys(given)) {
    if (!params.some((param) => param.name === name)) throw invalid2(`${source.name} has no argument ${name}.`);
  }
  const ruled = ({ name, type }) => ({ rule: ruleOf(source, name), type });
  const args = [];
  const free = params.filter(({ name }) => !Object.hasOwn(given, name));
  if (free.length < 1 || free.length > 2) {
    throw invalid2(`Leave out one or two arguments of ${source.name} for the item and its number; ${free.length} are left out.`);
  }
  const numbered = counted ? free[0] : free[1];
  if (numbered && numbered.type === "bool") throw invalid2(`Argument ${numbered.name} receives a number.`);
  const bindings = params.map((param) => {
    if (param === free[0]) return "item";
    if (param === free[1]) return "index";
    return { arg: args.push(toNumber(given[param.name], ruled(param), () => `Argument ${param.name}`)) - 1 };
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
  if (typeof name !== "string") throw invalid2("The items must be a JSON array or a buffer.");
  const buffer = buffers.get(name);
  if (!buffer) throw noBuffer(name);
  return { buffer };
}
function readCount(value) {
  if (!Number.isInteger(value) || value < 0) throw invalid2("The count must be a whole number, 0 or more.");
  return { count: value };
}
function readItems(given, rule, max) {
  if ("count" in given) {
    limit(given.count, max);
    return given;
  }
  const what = (index) => `Item ${index} (from 0)`;
  if ("list" in given) return { items: Float64Array.from(given.list, (item, index) => toNumber(item, rule, what, index)) };
  const { type, numbers } = given.buffer;
  limit(numbers.length, max);
  if (type === rule.type && (rule.rule !== "integer" || type !== "num")) return { items: new Float64Array(numbers) };
  const items = new Float64Array(numbers.length);
  for (let index = 0; index < items.length; index++) {
    const item = numbers[index];
    items[index] = toNumber(type === "bool" ? item === 1 : item, rule, what, index);
  }
  return { items };
}
function limit(count, max) {
  if (count > max) throw new ComputeError("LIMIT", `${count} items are more than the ${max} a task ${max === MAX_ITEMS ? "without a buffer " : ""}can take.`);
}
function readValue(value, rule, what) {
  return toNumber(typeof value === "string" && value.trim() === "" ? value : parse2(value, what), rule, () => what);
}
function toNumber(value, { rule, type }, what, item) {
  const name = () => what(item);
  if (rule === "boolean") {
    if (typeof value !== "boolean") throw invalid2(`${name()} must be true or false.`, item);
    return value ? 1 : 0;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) throw invalid2(`${name()} must be a number.`, item);
  if (rule === "integer" && !Number.isInteger(value)) throw invalid2(`${name()} must be a whole number.`, item);
  if (type === "bool") return value;
  const fitting = fit[type](value);
  if (isInteger(type) ? fitting !== value : !Number.isFinite(fitting)) throw invalid2(`${name()} is ${value}, which does not fit into ${type}.`, item);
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
  startCollect: "\u756A\u53F7\u3092\u96C6\u3081\u308B \u95A2\u6570 [FUNCTION] \u304C\u771F\u306B\u306A\u308B [ITEMS] \u306E\u756A\u53F7\u3092 \u5F15\u6570 [ARGS] \u5B9F\u884C\u5148 [ENGINE] \u30D0\u30C3\u30D5\u30A1\u30FC [BUFFER] \u306B\u5165\u308C \u7D42\u308F\u3063\u305F\u3089 [THEN] \u3092\u547C\u3076",
  promiseCollect: "\u756A\u53F7\u3092\u96C6\u3081\u308B \u95A2\u6570 [FUNCTION] \u304C\u771F\u306B\u306A\u308B [ITEMS] \u306E\u756A\u53F7\u3092 \u5F15\u6570 [ARGS] \u5B9F\u884C\u5148 [ENGINE] \u30D0\u30C3\u30D5\u30A1\u30FC [BUFFER] \u306B\u5165\u308C\u308B",
  startSteps: "\u8868\u306E\u30DE\u30B9\u3092\u9032\u3081\u308B \u95A2\u6570 [FUNCTION] \u3067 [ITEMS] \u3092 [TIMES] \u56DE \u307E\u308F\u308A [AROUND] \u30DE\u30B9\u307E\u3067 \u7AEF\u306E\u5916 [EDGE] \u5F15\u6570 [ARGS] \u5B9F\u884C\u5148 [ENGINE] \u7D50\u679C\u3092\u30D0\u30C3\u30D5\u30A1\u30FC [BUFFER] \u306B\u5165\u308C \u7D42\u308F\u3063\u305F\u3089 [THEN] \u3092\u547C\u3076",
  promiseSteps: "\u8868\u306E\u30DE\u30B9\u3092\u9032\u3081\u308B \u95A2\u6570 [FUNCTION] \u3067 [ITEMS] \u3092 [TIMES] \u56DE \u307E\u308F\u308A [AROUND] \u30DE\u30B9\u307E\u3067 \u7AEF\u306E\u5916 [EDGE] \u5F15\u6570 [ARGS] \u5B9F\u884C\u5148 [ENGINE] \u7D50\u679C\u3092\u30D0\u30C3\u30D5\u30A1\u30FC [BUFFER] \u306B\u5165\u308C\u308B",
  startSettle: "\u843D\u3061\u7740\u304F\u307E\u3067\u8868\u306E\u30DE\u30B9\u3092\u9032\u3081\u308B \u95A2\u6570 [FUNCTION] \u3067 [ITEMS] \u3092 \u6700\u5927 [TIMES] \u56DE [BACK] \u3068\u306E\u9055\u3044\u304C [WITHIN] \u4EE5\u4E0B\u306A\u3089\u7D42\u3048\u308B \u307E\u308F\u308A [AROUND] \u30DE\u30B9\u307E\u3067 \u7AEF\u306E\u5916 [EDGE] \u5F15\u6570 [ARGS] \u5B9F\u884C\u5148 [ENGINE] \u7D50\u679C\u3092\u30D0\u30C3\u30D5\u30A1\u30FC [BUFFER] \u306B\u5165\u308C \u7D42\u308F\u3063\u305F\u3089 [THEN] \u3092\u547C\u3076",
  promiseSettle: "\u843D\u3061\u7740\u304F\u307E\u3067\u8868\u306E\u30DE\u30B9\u3092\u9032\u3081\u308B \u95A2\u6570 [FUNCTION] \u3067 [ITEMS] \u3092 \u6700\u5927 [TIMES] \u56DE [BACK] \u3068\u306E\u9055\u3044\u304C [WITHIN] \u4EE5\u4E0B\u306A\u3089\u7D42\u3048\u308B \u307E\u308F\u308A [AROUND] \u30DE\u30B9\u307E\u3067 \u7AEF\u306E\u5916 [EDGE] \u5F15\u6570 [ARGS] \u5B9F\u884C\u5148 [ENGINE] \u7D50\u679C\u3092\u30D0\u30C3\u30D5\u30A1\u30FC [BUFFER] \u306B\u5165\u308C\u308B",
  startReduce: "\u8A08\u7B97\u3057\u30661\u3064\u306B\u307E\u3068\u3081\u308B \u95A2\u6570 [FUNCTION] \u3092 [ITEMS] \u306B \u5F15\u6570 [ARGS] \u307E\u3068\u3081\u308B\u95A2\u6570 [COMBINE] \u521D\u671F\u5024 [INITIAL] \u5B9F\u884C\u5148 [ENGINE] \u7D42\u308F\u3063\u305F\u3089 [THEN] \u3092\u547C\u3076",
  promiseReduce: "\u8A08\u7B97\u3057\u30661\u3064\u306B\u307E\u3068\u3081\u308B \u95A2\u6570 [FUNCTION] \u3092 [ITEMS] \u306B \u5F15\u6570 [ARGS] \u307E\u3068\u3081\u308B\u95A2\u6570 [COMBINE] \u521D\u671F\u5024 [INITIAL] \u5B9F\u884C\u5148 [ENGINE]",
  neighbor: "\u307E\u308F\u308A\u306E\u30DE\u30B9 \u53F3\u3078 [RIGHT] \u4E0B\u3078 [DOWN]",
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
  error: "\u30A8\u30E9\u30FC",
  steps: "\u9032\u3081\u305F\u56DE\u6570",
  "the step before": "\u524D\u306E\u56DE",
  "two steps ago": "2\u56DE\u524D",
  "opposite edge": "\u53CD\u5BFE\u5074\u306E\u7AEF",
  "0": "0"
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

// src/collect.ts
function join(parts) {
  const joined = new Uint32Array([...parts.values()].reduce((sum, { length }) => sum + length, 0));
  let size = 0;
  for (const [, part] of [...parts].sort(([a], [b]) => a - b)) {
    joined.set(part, size);
    size += part.length;
  }
  return joined;
}

// src/fold.ts
var FOLD = 256;
var FOLD_KINDS = { num: "f64", f32: "f32", i32: "i32", u32: "u32", bool: "u8" };
function foldKernel({ make, combine, items, last }) {
  const given = make?.bindings.flatMap((binding, index) => typeof binding === "object" ? [{ at: binding.arg, type: make.program.params[index].type }] : []).sort((a, b) => a.at - b.at).map(({ type }) => type) ?? [];
  const types = ["u32", ...given, combine.program.result, "u32", "u32"];
  const initial = 1 + given.length, count = initial + 1, base = initial + 2;
  const arrays = [...make?.kinds ?? [], ...combine.kinds];
  const functions = [];
  const include = ({ functions: called, params, locals, body: body2, result }, outer, array) => {
    const shift = { function: functions.length, outer, array };
    for (const made2 of [...called, { params, locals, body: body2, result }]) functions.push({ ...made2, body: moved(made2.body, shift) });
    return functions.length - 1;
  };
  const made = make && include(make.program, 0, 0);
  const combined = include(combine.program, make?.program.outer ?? 0, make?.kinds.length ?? 0);
  const param = (index) => ({ op: "param", index, type: types[index] });
  const local = (index, type) => ({ op: "local", index, type });
  const whole = (value2) => ({ op: "const", value: value2, type: "u32" });
  const at = local(0, "u32"), left = local(1, "u32"), value = local(2, combine.program.result);
  const call = (index, { program: { result }, whole: checked }, args) => {
    const called = { op: "call", index, type: result, args };
    return checked && (result === "num" || result === "f32") ? { op: "checked", whole: true, value: called } : called;
  };
  const number2 = (type) => ({ op: "convert", type, value: at });
  const read = (type) => {
    const place = { op: "convert", type: "num", value: { op: "subtract", type: "u32", left: at, right: param(base) } };
    const found = { op: "read", array: arrays.length, at: [place], ...type === "num" || type === "bool" ? {} : { type } };
    return type === "bool" ? { op: "gt", left: found, right: { op: "const", value: 0 } } : found;
  };
  const next = () => !make ? read(items) : call(made, make, make.bindings.map((binding, index) => {
    const { type } = make.program.params[index];
    if (typeof binding === "object") return param(1 + binding.arg);
    return binding === "item" && items ? read(items) : number2(type);
  }));
  const body = [
    { op: "set", index: 0, value: { op: "multiply", type: "u32", left: param(0), right: whole(FOLD) } },
    { op: "set", index: 1, value: { op: "subtract", type: "u32", left: param(count), right: at } },
    { op: "if", condition: { op: "gt", left, right: whole(FOLD) }, then: [{ op: "set", index: 1, value: whole(FOLD) }], otherwise: [] },
    { op: "set", index: 2, value: next() },
    { op: "until", condition: { op: "equals", left, right: whole(1) }, body: [
      { op: "set", index: 1, value: { op: "subtract", type: "u32", left, right: whole(1) } },
      { op: "set", index: 0, value: { op: "add", type: "u32", left: at, right: whole(1) } },
      { op: "set", index: 2, value: call(combined, combine, [value, next()]) }
    ] },
    { op: "return", value: last ? call(combined, combine, [param(initial), value]) : value }
  ];
  const kinds = [...arrays, ...items ? [FOLD_KINDS[items]] : []];
  return {
    program: {
      version: 2,
      params: types.map((type, index) => ({ name: `p${index}`, type })),
      locals: ["u32", "u32", combine.program.result],
      result: combine.program.result,
      body,
      functions,
      outer: (make?.program.outer ?? 0) + combine.program.outer
    },
    bindings: types.map((_, index) => index === 0 ? "item" : { arg: index - 1 }),
    fold: items ? { items: FOLD_KINDS[items] } : {},
    ...kinds.length ? { arrays: kinds } : {}
  };
}
function moved(node, by) {
  if (Array.isArray(node)) return node.map((each) => moved(each, by));
  if (typeof node !== "object" || node === null) return node;
  const copy = Object.fromEntries(Object.entries(node).map(([name, value]) => [name, moved(value, by)]));
  if (copy.op === "call") copy.index = copy.index + by.function;
  if (copy.op === "outer") copy.index = copy.index + by.outer;
  if (copy.op === "read" || copy.op === "size") copy.array = copy.array + by.array;
  return copy;
}

// src/pace.ts
var GPU_RANGE = 16384;
var GPU_TARGET_MS = 50;
var GPU_GROWTH = 4;
var paced = (count, ms) => Math.floor(count * Math.min(GPU_GROWTH, GPU_TARGET_MS / Math.max(ms, 0.1)));

// src/manager.ts
var DEFAULT_TIMEOUT_MS = 3e4;
var GRACE_MS = 1e3;
var MAX_TIMEOUT_MS = 2 ** 31 - 1 - GRACE_MS;
var RANGES_PER_WORKER = 4;
var GPU_LARGEST = 1048576;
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
    if (this.tasks.size >= max && request.fold?.spentMs === void 0) throw new ComputeError("QUEUE_FULL", `${max} tasks are waiting already.`);
    const count = "items" in request.input ? request.input.items.length : request.input.count;
    const total = request.fold ? Math.ceil(count / FOLD) : count;
    const lane = request.engine === "webgpu" ? "gpu" : "cpu";
    const task = {
      id: this.nextId++,
      request,
      lane,
      kernelId: this.kernelId(request),
      callbacks,
      total,
      values: new Float64Array(request.kernel.collect ? 0 : total),
      found: /* @__PURE__ */ new Map(),
      waiting: ranges(total, lane === "gpu" || request.grid ? 1 : this.size.cpu * RANGES_PER_WORKER),
      size: lane === "gpu" && !request.grid ? smallest(request) : Infinity,
      done: 0,
      submitted: this.now(),
      workMs: 0,
      steps: void 0,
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
      void this.run(slot, task, take(task));
    }
  }
  start(lane) {
    const worker = this.options.createWorker();
    const slot = {
      lane,
      worker,
      api: wrap(worker),
      kernels: /* @__PURE__ */ new Set(),
      arrays: /* @__PURE__ */ new Set(),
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
    const { kernel, engine, input, args, outer = [], arrays, grid, fold } = task.request;
    const width = fold ? FOLD : 1;
    const limit2 = limitOf(task);
    if (task.started === void 0) {
      const spent = task.request.fold?.spentMs ?? 0;
      task.started = this.now() - spent;
      if (limit2) task.timer = setTimeout(() => this.settle(task, timeout(limit2)), Math.max(0, limit2 - spent) + (task.lane === "gpu" ? GRACE_MS : 0));
      guard(() => task.callbacks.onStarted?.());
    }
    try {
      const failed = new Promise((_, reject) => {
        slot.fail = reject;
      });
      const known = slot.kernels.has(task.kernelId);
      slot.kernels.add(task.kernelId);
      const sent = slot.arrays.has(task.id);
      if (arrays) slot.arrays.add(task.id);
      const response = await Promise.race([failed, slot.api.run({
        id: task.kernelId,
        ...known ? {} : { prepare: { kernel, engine } },
        ...arrays ? { task: task.id, ...sent ? {} : { arrays } } : {},
        ...limit2 && task.lane === "gpu" ? { limitMs: Math.max(1, limit2 - (this.now() - task.started)) } : {},
        ...grid ? { grid } : {},
        range: { start, count, args: fold ? [...args, start * width] : args, outer, ..."items" in input ? { items: input.items.slice(start * width, (start + count) * width) } : {} }
      }, ...grid ? [proxy((steps) => this.report(task, steps, grid.times))] : [])]);
      slot.proven = true;
      this.free(slot);
      this.accept(task, start, count, response);
    } catch (error) {
      this.free(slot);
      if (this.slots.has(slot)) this.end(slot);
      this.settle(task, error instanceof ComputeError ? error : new ComputeError("UNAVAILABLE", messageOf(error)));
    }
    this.pump();
  }
  report(task, done, total) {
    if (this.tasks.has(task.id)) guard(() => task.callbacks.onProgress?.(done, total));
  }
  accept(task, start, count, response) {
    if (!this.tasks.has(task.id)) return;
    task.engine = response.engine;
    task.workMs += response.ms;
    if ("failed" in response) {
      this.settle(task, response.failed === "TIMEOUT" ? timeout(limitOf(task)) : new ComputeError(response.failed, response.message));
      return;
    }
    if ("fault" in response) {
      if (task.request.fold) {
        this.settle(task, foldError(response, task.request.fold));
        return;
      }
      const item = `Item ${response.fault} (from 0)${response.step === void 0 ? "" : ` in step ${response.step + 1}`}`;
      this.settle(task, response.outside ? new ComputeError(
        "OUTSIDE",
        `${item} reads a place that ${task.request.grid ? "is too far away or that an array does not have" : "an array does not have"}.`,
        { item: response.fault }
      ) : new ComputeError(
        "NUMERIC",
        `${item} gives a value that is not a finite number, or compares one.`,
        { item: response.fault }
      ));
      return;
    }
    if ("found" in response) task.found.set(start, response.found);
    else {
      task.values.set(response.values, start);
      task.steps = response.steps;
    }
    task.done += count;
    if (task.lane === "gpu") task.size = nextSize(count, response.ms, smallest(task.request));
    guard(() => task.callbacks.onProgress?.(task.done, task.total));
    if (task.done === task.total) this.settle(task);
  }
  settle(task, error) {
    if (!this.tasks.delete(task.id)) return;
    clearTimeout(task.timer);
    task.waiting = [];
    for (const slot of [...this.slots]) if (slot.task === task) this.end(slot, error ?? new Error("Settled"));
    for (const slot of this.slots) {
      if (slot.arrays.delete(task.id)) slot.api.forget(task.id).catch(() => {
      });
    }
    const stats = {
      totalMs: this.now() - task.submitted,
      workMs: task.workMs,
      runMs: task.started === void 0 ? 0 : this.now() - task.started - (task.request.fold?.spentMs ?? 0),
      ...task.engine ? { engine: task.engine } : {}
    };
    const outcome = !error ? { state: "done", values: task.request.kernel.collect ? join(task.found) : task.values, ...task.steps === void 0 ? {} : { steps: task.steps }, stats } : { state: error.code === "CANCELLED" ? "cancelled" : "failed", error, stats };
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
function take({ waiting, size }) {
  const { start, count } = waiting.shift();
  if (count > size) waiting.unshift({ start: start + size, count: count - size });
  return { start, count: Math.min(count, size) };
}
var smallest = ({ fold }) => fold ? GPU_RANGE / FOLD : GPU_RANGE;
function foldError({ fault, outside }, { covers, total }) {
  const first = fault * FOLD * covers, last = Math.min(first + FOLD * covers, total) - 1;
  const where = first === last ? `Item ${first} (from 0)` : `One of the items ${first} to ${last} (from 0)`;
  return outside ? new ComputeError("OUTSIDE", `${where} reads a place that an array does not have.`) : new ComputeError("NUMERIC", `${where} gives a value that is not a finite number, or compares one, or combining them does.`);
}
function nextSize(count, ms, least) {
  return Math.min(GPU_LARGEST, Math.max(least, paced(count, ms)));
}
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
var worker_source_default = '"use strict";(()=>{var or=Symbol("Comlink.proxy"),on=Symbol("Comlink.endpoint"),He=Symbol("Comlink.releaseProxy"),xt=Symbol("Comlink.finalizer"),ze=Symbol("Comlink.thrown"),sr=e=>typeof e=="object"&&e!==null||typeof e=="function",sn={canHandle:e=>sr(e)&&e[or],serialize(e){let{port1:t,port2:r}=new MessageChannel;return Ye(e,t),[r,[r]]},deserialize(e){return e.start(),ln(e)}},an={canHandle:e=>sr(e)&&ze in e,serialize({value:e}){let t;return e instanceof Error?t={isError:!0,value:{message:e.message,name:e.name,stack:e.stack}}:t={isError:!1,value:e},[t,[]]},deserialize(e){throw e.isError?Object.assign(new Error(e.value.message),e.value):e.value}},ar=new Map([["proxy",sn],["throw",an]]);function un(e,t){for(let r of e)if(t===r||r==="*"||r instanceof RegExp&&r.test(t))return!0;return!1}function Ye(e,t=globalThis,r=["*"]){t.addEventListener("message",function s(a){if(!a||!a.data)return;if(!un(r,a.origin)){console.warn(`Invalid origin \'${a.origin}\' for comlink proxy`);return}let{id:i,type:n,path:u}=Object.assign({path:[]},a.data),o=(a.data.argumentList||[]).map(me),c;try{let p=u.slice(0,-1).reduce((d,l)=>d[l],e),y=u.reduce((d,l)=>d[l],e);switch(n){case"GET":c=y;break;case"SET":p[u.slice(-1)[0]]=me(a.data.value),c=!0;break;case"APPLY":c=y.apply(p,o);break;case"CONSTRUCT":{let d=new y(...o);c=dn(d)}break;case"ENDPOINT":{let{port1:d,port2:l}=new MessageChannel;Ye(e,l),c=Xe(d,[d])}break;case"RELEASE":c=void 0;break;default:return}}catch(p){c={value:p,[ze]:0}}Promise.resolve(c).catch(p=>({value:p,[ze]:0})).then(p=>{let[y,d]=Ve(p);t.postMessage(Object.assign(Object.assign({},y),{id:i}),d),n==="RELEASE"&&(t.removeEventListener("message",s),ir(t),xt in e&&typeof e[xt]=="function"&&e[xt]())}).catch(p=>{let[y,d]=Ve({value:new TypeError("Unserializable return value"),[ze]:0});t.postMessage(Object.assign(Object.assign({},y),{id:i}),d)})}),t.start&&t.start()}function cn(e){return e.constructor.name==="MessagePort"}function ir(e){cn(e)&&e.close()}function ln(e,t){let r=new Map;return e.addEventListener("message",function(a){let{data:i}=a;if(!i||!i.id)return;let n=r.get(i.id);if(n)try{n(i)}finally{r.delete(i.id)}}),wt(e,r,[],t)}function De(e){if(e)throw new Error("Proxy has been released and is not useable")}function ur(e){return xe(e,new Map,{type:"RELEASE"}).then(()=>{ir(e)})}var Ke=new WeakMap,qe="FinalizationRegistry"in globalThis&&new FinalizationRegistry(e=>{let t=(Ke.get(e)||0)-1;Ke.set(e,t),t===0&&ur(e)});function fn(e,t){let r=(Ke.get(t)||0)+1;Ke.set(t,r),qe&&qe.register(e,t,e)}function pn(e){qe&&qe.unregister(e)}function wt(e,t,r=[],s=function(){}){let a=!1,i=new Proxy(s,{get(n,u){if(De(a),u===He)return()=>{pn(i),ur(e),t.clear(),a=!0};if(u==="then"){if(r.length===0)return{then:()=>i};let o=xe(e,t,{type:"GET",path:r.map(c=>c.toString())}).then(me);return o.then.bind(o)}return wt(e,t,[...r,u])},set(n,u,o){De(a);let[c,p]=Ve(o);return xe(e,t,{type:"SET",path:[...r,u].map(y=>y.toString()),value:c},p).then(me)},apply(n,u,o){De(a);let c=r[r.length-1];if(c===on)return xe(e,t,{type:"ENDPOINT"}).then(me);if(c==="bind")return wt(e,t,r.slice(0,-1));let[p,y]=nr(o);return xe(e,t,{type:"APPLY",path:r.map(d=>d.toString()),argumentList:p},y).then(me)},construct(n,u){De(a);let[o,c]=nr(u);return xe(e,t,{type:"CONSTRUCT",path:r.map(p=>p.toString()),argumentList:o},c).then(me)}});return fn(i,e),i}function mn(e){return Array.prototype.concat.apply([],e)}function nr(e){let t=e.map(Ve);return[t.map(r=>r[0]),mn(t.map(r=>r[1]))]}var cr=new WeakMap;function Xe(e,t){return cr.set(e,t),e}function dn(e){return Object.assign(e,{[or]:!0})}function Ve(e){for(let[t,r]of ar)if(r.canHandle(e)){let[s,a]=r.serialize(e);return[{type:"HANDLER",name:t,value:s},a]}return[{type:"RAW",value:e},cr.get(e)||[]]}function me(e){switch(e.type){case"HANDLER":return ar.get(e.name).deserialize(e.value);case"RAW":return e.value}}function xe(e,t,r,s){return new Promise(a=>{let i=yn();t.set(i,a),e.start&&e.start(),e.postMessage(Object.assign({id:i},r),s)})}function yn(){return new Array(4).fill(0).map(()=>Math.floor(Math.random()*Number.MAX_SAFE_INTEGER).toString(16)).join("-")}function lr(e,t){let r=new Uint32Array(e.length),s=0;for(let a=0;a<e.length;a++)e[a]&&(r[s++]=t+a);return r.slice(0,s)}function fr(e,t){let r=e==="f64"?t:e==="f32"?new Float32Array(t):e==="i32"?new Int32Array(t):e==="u32"?new Uint32Array(t):new Uint8Array(t);return{kind:e,numbers:r,rows:t.length,columns:1}}var U=e=>e==="i32"||e==="u32";var ie=e=>"language"in e;function M(e){switch(e.op){case"param":case"local":case"call":case"convert":case"bits":return e.type;case"true":case"false":case"lt":case"gt":case"equals":case"and":case"or":case"not":return"bool";case"outer":case"size":case"neighbor":return"num";case"checked":return M(e.value);default:return e.type??"num"}}var Se=class extends Error{constructor(r,s,a={}){super(s);this.code=r;this.place=a;this.name="ComputeError"}};var we={i32:127,i64:126,f32:125,f64:124},$t={num:"f64",f32:"f32",i32:"i32",u32:"i32",bool:"i32"},Ae=(e,t)=>`(${e.join(", ")}) -> ${t||"nothing"}`,K=e=>e!==void 0&&"items"in e;function P(e,t){return new Se("COMPILE",t===void 0?e:`Line ${t}: ${e}`,t===void 0?{}:{line:t})}var Ze=new Map;function Ie(e,t,r){r.split(" ").forEach((s,a)=>Ze.set(t+s,[e+a]))}for(let[e,t,r]of[["i32",69,103],["i64",80,121]])Ie(t,`${e}.`,"eqz eq ne lt_s lt_u gt_s gt_u le_s le_u ge_s ge_u"),Ie(r,`${e}.`,"clz ctz popcnt add sub mul div_s div_u rem_s rem_u and or xor shl shr_s shr_u rotl rotr");for(let[e,t,r]of[["f32",91,139],["f64",97,153]])Ie(t,`${e}.`,"eq ne lt gt le ge"),Ie(r,`${e}.`,"abs neg ceil floor trunc nearest sqrt add sub mul div min max copysign");Ie(167,"","i32.wrap_i64 i32.trunc_f32_s i32.trunc_f32_u i32.trunc_f64_s i32.trunc_f64_u i64.extend_i32_s i64.extend_i32_u i64.trunc_f32_s i64.trunc_f32_u i64.trunc_f64_s i64.trunc_f64_u f32.convert_i32_s f32.convert_i32_u f32.convert_i64_s f32.convert_i64_u f32.demote_f64 f64.convert_i32_s f64.convert_i32_u f64.convert_i64_s f64.convert_i64_u f64.promote_f32 i32.reinterpret_f32 i64.reinterpret_f64 f32.reinterpret_i32 f64.reinterpret_i64 i32.extend8_s i32.extend16_s i64.extend8_s i64.extend16_s i64.extend32_s");["i32","i64"].forEach((e,t)=>["f32_s","f32_u","f64_s","f64_u"].forEach((r,s)=>Ze.set(`${e}.trunc_sat_${r}`,[252,t*4+s])));for(let[e,t]of[["unreachable",0],["nop",1],["return",15],["drop",26],["select",27]])Ze.set(e,[t]);var pr={br:12,br_if:13,call:16,"local.get":32,"local.set":33,"local.tee":34},At={block:2,loop:3,if:4},mr=5,bn=11,hn=64,gn=14,xn=500;function dr(e){let t=wn(e),[r]=t;t.length===1&&K(r)&&G(r.items[0])==="module"&&(t=r.items.slice(1));let s=t.map(i=>{if(!K(i)||G(i.items[0])!=="func"){let n=K(i)?G(i.items[0])??"(":i.text;throw P(`Only (func \\u2026) can stand here, not ${n}.`,i.line)}return An(i)}),a=br(s.map(({made:i})=>i),"function");for(let{made:i,body:n,locals:u}of s)new Et(i,u,a).run(n);return s.map(({made:i})=>i)}function wn(e){let t=[],r=[],s=1,a=/\\(;|;;[^\\n]*|[()]|"(?:[^"\\\\\\n]|\\\\.)*"|\\n|[^\\S\\n]+|[^\\s()";]+|./gu;for(let n=a.exec(e);n;n=a.exec(e)){let[u]=n;if(u===`\n`)s++;else if(u==="(;"){let o=s,c=1;for(;c>0;){let p=/\\(;|;\\)|\\n/gu;p.lastIndex=a.lastIndex;let y=p.exec(e);if(!y)throw P("This comment has no end.",o);y[0]===`\n`?s++:c+=y[0]==="(;"?1:-1,a.lastIndex=p.lastIndex}}else if(u==="("){let o={items:[],line:s};if((r.at(-1)?.items??t).push(o),r.push(o),r.length>xn)throw P("The brackets are nested too deeply.",s)}else if(u===")"){if(!r.pop())throw P("This ) has no (.",s)}else/^(?:\\s|;;)/u.test(u)||(r.at(-1)?.items??t).push({text:u,line:s})}let i=r.at(-1);if(i)throw P("This ( has no ).",i.line);return t}var G=e=>e&&"text"in e?e.text:void 0;function yr(e){let t=G(e);if(t!==void 0&&Object.hasOwn(we,t))return t;throw P(`A type must be i32, i64, f32 or f64, not ${t??"("}.`,e.line)}function br(e,t){let r=new Map;return e.forEach(({name:s,line:a},i)=>{if(s!==void 0){if(r.has(s))throw P(`There are two of the ${t} ${s}.`,a);r.set(s,i)}}),r}function An({items:e,line:t}){let r=e.slice(1),s={name:void 0,line:t,params:[],results:[],locals:[],code:[],lines:[]};G(r[0])?.startsWith("$")&&(s.name=G(r.shift()));let a=[],i=["export","param","result","local"],n=0;for(;K(r[0]);r.shift()){let[u,...o]=r[0].items,c=i.indexOf(G(u)??"");if(c<0)break;if(c<n)throw P(`(${i[c]} \\u2026) must come before (${i[n]} \\u2026).`,r[0].line);if(n=c,c===0)continue;let p=c!==2&&G(o[0])?.startsWith("$")?G(o.shift()):void 0;if(p!==void 0&&o.length!==1)throw P(`${p} needs one type.`,r[0].line);let y=o.map(yr);(c===1?s.params:c===2?s.results:s.locals).push(...y),c!==2&&a.push(...y.map(()=>({name:p,line:r[0].line})))}return{made:s,body:r,locals:br(a,"local variable")}}var Et=class{constructor(t,r,s){this.made=t;this.locals=r;this.functions=s;this.labels=[];this.items=[];this.at=0}run(t){this.sequence(t,this.made.line)}emit(t,...r){this.made.lines.push({at:this.made.code.length,line:t});for(let s of r)this.made.code.push(s)}sequence(t,r){let s=[this.items,this.at];[this.items,this.at]=[t,0];let a=[];for(;this.at<t.length;){let n=t[this.at++];if(K(n)){this.folded(n);continue}let{text:u}=n;if(Object.hasOwn(At,u))this.begin(n),a.push({line:n.line,canElse:u==="if"});else if(u==="else"||u==="end"){let o=a.at(-1);if(!o||u==="else"&&!o.canElse)throw P(`This ${u} belongs to no block.`,n.line);if(G(t[this.at])?.startsWith("$")&&G(t[this.at++])!==this.labels.at(-1))throw P(`This ${u} names another block.`,n.line);u==="else"?(o.canElse=!1,this.emit(n.line,mr)):(a.pop(),this.finish(n.line))}else this.plain(n,[])}let i=a.at(-1);if(i)throw P("This block has no end.",i.line??r);[this.items,this.at]=s}begin(t){this.labels.push(G(this.items[this.at])?.startsWith("$")?G(this.items[this.at++]):void 0);let r=hn,s=this.items[this.at];if(K(s)&&G(s.items[0])==="result"){if(s.items.length!==2)throw P("A block has one result at most.",s.line);r=we[yr(s.items[1])],this.at++}this.emit(t.line,At[t.text],r)}finish(t){this.labels.pop(),this.emit(t,bn)}folded(t){let[r,...s]=t.items;if(!r||K(r))throw P("An instruction must stand after (.",t.line);if(!Object.hasOwn(At,r.text)){let i=s.filter(K),n=s.findIndex(K);if(n>=0&&s.slice(n).some(u=>!K(u)))throw P(`What ${r.text} works on must be in brackets.`,t.line);this.plain(r,i,s.filter(u=>!K(u)));return}let a=[this.items,this.at];if([this.items,this.at]=[s,0],r.text!=="if")this.begin(r),this.sequence(s.slice(this.at),t.line);else{let i=(p,y)=>K(p)&&G(p.items[0])===y,n=s.findIndex(p=>i(p,"then"));if(n<0)throw P("This if has no (then \\u2026).",t.line);let u=G(s[0])?.startsWith("$")?1:0,o=u+(s[u]&&i(s[u],"result")?1:0);this.sequence(s.slice(o,n),t.line),this.begin(r);let c=s[n+1];if(s.length>n+2||c&&!i(c,"else"))throw P("After (then \\u2026) there can only be one (else \\u2026).",t.line);this.sequence(s[n].items.slice(1),t.line),c&&(this.emit(c.line,mr),this.sequence(c.items.slice(1),c.line))}this.finish(t.line),[this.items,this.at]=a}plain({text:t,line:r},s,a){let i=()=>{let o=a?a.shift():this.items[this.at++];if(!o||K(o))throw P(`Something is missing after ${t}.`,r);return o},n,u=Ze.get(t);if(u)n=u;else if(Object.hasOwn(pr,t))n=[pr[t],..._t(this.index(t,i()))];else if(t==="br_table"){let o=p=>/^(?:\\$|\\d)/u.test(G(p)??""),c=[this.index("br",i())];for(;o(a?a[0]:this.items[this.at]);)c.push(this.index("br",i()));n=[gn,..._t(c.length-1),...c.flatMap(_t)]}else if(/^[if](?:32|64)\\.const$/u.test(t))n=_n(t.slice(0,3),i());else throw P(`${t} cannot be used here.`,r);if(a?.length)throw P(`${a[0].text} cannot stand after ${t}.`,r);for(let o of s)this.folded(o);this.emit(r,...n)}index(t,{text:r,line:s}){if(/^\\d+$/u.test(r))return Number(r)>>>0;let a=t==="call"?this.functions.get(r):t.startsWith("local")?this.locals.get(r):this.labels.includes(r)?this.labels.length-1-this.labels.lastIndexOf(r):void 0;if(a===void 0)throw P(`There is no ${r} here.`,s);return a}};function _n(e,{text:t,line:r}){let s=t.replace(/(?<=[\\da-f])_(?=[\\da-f])/giu,""),a=()=>P(`${t} is not a number of the type ${e}.`,r);if(e==="i32"||e==="i64"){let c=/^([+-]?)(\\d+|0x[\\da-f]+)$/iu.exec(s);if(!c)throw a();let p=e==="i32"?32:64,y=BigInt(c[2])*(c[1]==="-"?-1n:1n);if(y<-(1n<<BigInt(p-1))||y>=1n<<BigInt(p))throw a();return[e==="i32"?65:66,...En(BigInt.asIntN(p,y))]}let i=/^([+-]?)(inf|nan)$/u.exec(s);if(!i&&!/^[+-]?(?:\\d+\\.?\\d*(?:e[+-]?\\d+)?|0x[\\da-f]+)$/iu.test(s))throw a();let n=i?i[2]==="inf"?1/0:NaN:Number(s.replace(/^[+-]/u,"")),u=s.startsWith("-")?-n:n,o=e==="f32"?new Uint8Array(Float32Array.of(u).buffer):new Uint8Array(Float64Array.of(u).buffer);if(!i&&!Number.isFinite(e==="f32"?Math.fround(u):u))throw a();return[e==="f32"?67:68,...o]}function _t(e){let t=[];do{let r=e&127;e>>>=7,t.push(e?r|128:r)}while(e);return t}function En(e){let t=[];for(;;){let r=Number(e&127n);if(e>>=7n,e===(r&64?-1n:0n))return[...t,r];t.push(r|128)}}var gr={num:"f32",f32:"f32",i32:"i32",u32:"u32",bool:"bool"},hr="compute_";function xr(e){let t=$n(e),r=o=>t[o]?.text;t.forEach(({text:o,line:c},p)=>{if(o==="@")throw P("Attributes (@\\u2026) cannot be used here.",c);if(["enable","requires","diagnostic","override"].includes(o))throw P(`${o} cannot be used here.`,c);if(o.startsWith(hr))throw P(`Names cannot begin with ${hr}.`,c);if(o==="var"&&r(p+1)==="<"&&!["private","function"].includes(r(p+2)??""))throw P(`Memory of the kind ${r(p+2)} cannot be used here.`,c)});let s=t.findIndex(({text:o},c)=>o==="fn"&&r(c+1)==="kernel");if(s<0)throw P("There is no fn kernel.");let a=t.findIndex(({text:o},c)=>c>s&&o==="{");if(a<0)throw P("This fn has no {.",t[s].line);let i=t.findIndex(({text:o},c)=>c>s&&o===")"),n=(o,c)=>t.slice(o,c).map(p=>p.text);return{params:n(s+3,i).join(" ").split(",").map(o=>o.split(":")[1]?.trim()??"").filter(Boolean),result:r(i+1)==="->"?n(i+2,a).join(""):""}}function $n(e){let t=[],r=1,s=/\\/\\*|\\/\\/[^\\n]*|\\n|[^\\S\\n]+|[\\p{L}_][\\p{L}\\p{N}_]*|[\\d.][\\w.]*|->|./gu;for(let a=s.exec(e);a;a=s.exec(e)){let[i]=a;if(i===`\n`)r++;else if(i==="/*"){let n=r;for(let u=1;u>0;){let o=/\\/\\*|\\*\\/|\\n/gu;o.lastIndex=s.lastIndex;let c=o.exec(e);if(!c)throw P("This comment has no end.",n);c[0]===`\n`?r++:u+=c[0]==="/*"?1:-1,s.lastIndex=o.lastIndex}}else/^(?:\\s|\\/\\/)/u.test(i)||t.push({text:i,line:r})}return t}var de=64,Oe=64,Z=256,Rn=`\nstruct compute_Span { start: u32, count: u32 }\n@group(0) @binding(0) var<uniform> compute_span: compute_Span;\n@group(0) @binding(1) var<storage, read> compute_args: array<u32>;\n@group(0) @binding(2) var<storage, read> compute_items: array<u32>;\n@group(0) @binding(3) var<storage, read_write> compute_results: array<u32>;\n@group(0) @binding(4) var<storage, read_write> compute_fault: atomic<u32>;\n@group(0) @binding(5) var<storage, read> compute_data: array<u32>;\nvar<private> compute_failed: bool;\nvar<private> compute_outside: bool;\nfn compute_stop() { compute_failed = true; }\n`,_r=`\nfn ok(x: f32) -> f32 { if ((bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u) { compute_stop(); } return x; }\nfn whole(x: f32) -> f32 { if (floor(ok(x)) != x) { compute_stop(); } return x; }\n// A constant that went through a function is no constant any more, so sums of them are not worked out early.\nfn k(x: f32) -> f32 { return x; }\nfn ki(x: i32) -> i32 { return x; }\nfn ku(x: u32) -> u32 { return x; }\nfn lt(a: f32, b: f32) -> bool { return ok(a) < ok(b); }\nfn gt(a: f32, b: f32) -> bool { return ok(a) > ok(b); }\nfn equals(a: f32, b: f32) -> bool { return ok(a) == ok(b); }\n// A quotient may be a little off, which matters before rounding down. If a whole one fits, it is the right one.\nfn divide(a: f32, b: f32) -> f32 {\n  if (ok(b) == 0f) { compute_stop(); return 0f; }\n  let q = a / b;\n  let near = round(q);\n  return select(q, near, near * b == a);\n}\nfn modulo(a: f32, b: f32) -> f32 {\n  var rest = ok(a) - b * floor(divide(a, b));\n  if (b > 0f) {\n    if (rest < 0f) { rest += b; }\n    if (rest >= b) { rest -= b; }\n  } else {\n    if (rest > 0f) { rest += b; }\n    if (rest <= b) { rest -= b; }\n  }\n  return rest;\n}\nfn moduloi(a: i32, b: i32) -> i32 {\n  if (b == 0) { compute_stop(); return 0; }\n  let rest = a % b;\n  return select(rest, rest + b, rest != 0 && (rest ^ b) < 0);\n}\nfn modulou(a: u32, b: u32) -> u32 { if (b == 0u) { compute_stop(); return 0u; } return a % b; }\n// Cuts off the fraction and wraps around. A number this large is a multiple of 256, so nothing is rounded.\nfn integer(x: f32) -> i32 {\n  let cut = trunc(ok(x));\n  if (abs(cut) < 2147483648f) { return i32(cut); }\n  return bitcast<i32>(u32(cut - floor(cut * 2.3283064365386963e-10f) * 4294967296f));\n}\nfn halves(x: f32) -> f32 { let low = floor(ok(x)); return select(low, low + 1f, x - low >= 0.5f); }\nfn root(x: f32) -> f32 { if (ok(x) < 0f) { compute_stop(); return 0f; } return sqrt(x); }\nfn ln(x: f32) -> f32 { if (ok(x) <= 0f) { compute_stop(); return 0f; } return log(x); }\n// Sine of x degrees and some quarter turns, exact at every quarter.\nfn wave(x: f32, quarters: f32) -> f32 {\n  let q = round(ok(x) / 90f);\n  let rest = (x - q * 90f) * 0.017453292f;\n  let turn = q + quarters - 4f * floor((q + quarters) * 0.25f);\n  let size = select(sin(rest), cos(rest), turn == 1f || turn == 3f);\n  return select(size, -size, turn >= 2f);\n}\nfn unit(x: f32) -> f32 { if (abs(ok(x)) > 1f) { compute_stop(); return 0f; } return x; }\n`,wr=["start","length","rows","columns"],Tn={f64:e=>`bitcast<f32>(${e(0)})`,f32:e=>`bitcast<f32>(${e(0)})`,i32:e=>`f32(bitcast<i32>(${e(0)}))`,u32:e=>`f32(${e(0)})`,i16:e=>`f32(extractBits(bitcast<i32>(${e(1)}), (at & 1u) * 16u, 16u))`,u16:e=>`f32(extractBits(${e(1)}, (at & 1u) * 16u, 16u))`,i8:e=>`f32(extractBits(bitcast<i32>(${e(2)}), (at & 3u) * 8u, 8u))`,u8:e=>`f32(extractBits(${e(2)}, (at & 3u) * 8u, 8u))`};function Er(e,t){return e.length?`\nfn place(x: f32, size: u32) -> u32 {\n  if ((bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u || x < 0f || x >= f32(size) || floor(x) != x) {\n    if (!compute_failed) { compute_outside = true; }\n    compute_stop();\n    return 0u;\n  }\n  return u32(x);\n}\n${e.map((r,s)=>`${wr.map((a,i)=>`fn ${a}${s}() -> u32 { return compute_args[${t+s*wr.length+i}]; }`).join(`\n`)}\nfn read${s}(at: u32) -> f32 { return ${Tn[r](a=>`compute_data[start${s}() + (at >> ${a}u)]`)}; }`).join(`\n`)}`:""}var Pn={abs:e=>`abs(${e})`,floor:e=>`floor(ok(${e}))`,ceiling:e=>`ceil(ok(${e}))`,round:e=>`halves(${e})`,sqrt:e=>`root(${e})`,sin:e=>`wave(${e}, 0f)`,cos:e=>`wave(${e}, 1f)`,tan:e=>`divide(wave(${e}, 0f), wave(${e}, 1f))`,asin:e=>`(asin(unit(${e})) * 57.29578f)`,acos:e=>`(acos(unit(${e})) * 57.29578f)`,atan:e=>`(atan(ok(${e})) * 57.29578f)`,ln:e=>`ln(${e})`,log:e=>`(ln(${e}) * 0.4342945f)`,"e ^":e=>`ok(exp(ok(${e})))`,"10 ^":e=>`ok(pow(10f, ok(${e})))`},vn={lt:"<",gt:">",equals:"=="},Mn={and:"&",or:"|",xor:"^"},Sn={add:"+",subtract:"-",multiply:"*"},Ar="if (compute_failed) { break; }",C=e=>gr[e],In=e=>`${C(e)}()`;function $r({program:e,bindings:t,arrays:r=[]}){let s=t.map((i,n)=>{let u=e.params[n].type;if(i==="index")return`${C(u)}(compute_span.start + id.x)`;let o=i==="item"?"compute_items[id.x]":`compute_args[${i.arg}]`;return u==="bool"?`(${o} != 0u)`:`bitcast<${C(u)}>(${o})`}),a=t.filter(i=>typeof i=="object").length;return`${ie(e)?On(e):`${_r}${Er(r,a+e.outer)}\n${e.functions.map((i,n)=>Je(`f${n}`,i,a)).join(`\n`)}\n${Je("kernel",e,a)}`}\n${Rn}\n@compute @workgroup_size(${de})\nfn compute_main(@builtin(global_invocation_id) id: vec3<u32>) {\n  if (id.x >= compute_span.count) { return; }\n  let result = kernel(${s.join(", ")});\n  let bits = ${e.result==="bool"?"u32(result)":"bitcast<u32>(result)"};\n  compute_results[id.x] = bits;${C(e.result)==="f32"?`\n  if ((bits & 0x7f800000u) == 0x7f800000u) { compute_stop(); }`:""}\n  if (compute_failed) { atomicMin(&compute_fault, id.x * 2u + select(1u, 0u, compute_outside)); }\n}\n`}function Rr({program:e,bindings:t,arrays:r=[],grid:s}){let{around:a,edge:i,back:n}=s,u=de,o=2**Math.ceil(Math.log2(2*a+1)),c=e.params[t.indexOf("item")].type,p=(h,R)=>R==="bool"?`(${h} != 0u)`:`bitcast<${C(R)}>(${h})`,y=t.map((h,R)=>{let{type:x}=e.params[R];return h==="index"?`${C(x)}(cell)`:p(h==="item"?`compute_ring[y & ${o-1}][l + ${a}]`:`compute_args[${h.arg}]`,x)}),d=t.filter(h=>typeof h=="object").length,l=U(c)?`let value = ${p("bits",c)};\n  if (value > ${c==="i32"?"16777216 || value < -16777216":"16777216u"}) { compute_stop(); }\n  return f32(value);`:c==="bool"?"return f32(bits);":"return bitcast<f32>(bits);",b=n===1?`compute_ring[y & ${o-1}][l + ${a}]`:"compute_results[cell]",A=C(e.result)==="f32",_=(h,R)=>A?`abs(${h} - ${R}) > bitcast<f32>(compute_step.within)`:`bitcast<u32>(max(${h}, ${R})) - bitcast<u32>(min(${h}, ${R})) > compute_step.within`,$=h=>e.result==="bool"?h:`bitcast<${C(e.result)}>(${h})`;return`${_r}${Er(r,d+e.outer)}\nstruct compute_Step { first: u32, slot: u32, rows: i32, columns: i32${n?", number: u32, within: u32":""} }\n@group(0) @binding(0) var<uniform> compute_step: compute_Step;\n@group(0) @binding(1) var<storage, read> compute_args: array<u32>;\n@group(0) @binding(2) var<storage, read> compute_cells: array<u32>;\n@group(0) @binding(3) var<storage, read_write> compute_results: array<u32>;\n@group(0) @binding(4) var<storage, read_write> compute_fault: array<atomic<u32>, ${Z+(n?1:0)}>;\n@group(0) @binding(5) var<storage, read> compute_data: array<u32>;\nvar<private> compute_failed: bool;\nvar<private> compute_outside: bool;\nvar<private> compute_y: i32;\nvar<private> compute_l: i32;\nvar<workgroup> compute_ring: array<array<u32, ${u+2*a}>, ${o}>;${n?`\nvar<workgroup> compute_settled: u32;`:""}\nfn compute_stop() { compute_failed = true; }\nfn compute_far(x: f32) -> bool { return (bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u || abs(x) > ${a}f || floor(x) != x; }\nfn neighbor(right: f32, down: f32) -> f32 {\n  if (compute_far(right) || compute_far(down)) {\n    if (!compute_failed) { compute_outside = true; }\n    compute_stop();\n    return 0f;\n  }\n  let bits = compute_ring[(compute_y + i32(down)) & ${o-1}][compute_l + ${a} + i32(right)];\n  ${l}\n}\nfn compute_load(y: i32, x: i32) -> u32 {\n  let rows = compute_step.rows;\n  let columns = compute_step.columns;\n  ${i==="wrap"?"return compute_cells[((y % rows + rows) % rows) * columns + (x % columns + columns) % columns];":`if (y < 0 || y >= rows || x < 0 || x >= columns) { return 0u; }\n  return compute_cells[y * columns + x];`}\n}\nfn compute_fill(y: i32, left: i32, l: i32) {\n  compute_ring[y & ${o-1}][l] = compute_load(y, left + l);\n  if (l < ${2*a}) { compute_ring[y & ${o-1}][l + ${u}] = compute_load(y, left + l + ${u}); }\n}\n${e.functions.map((h,R)=>Je(`f${R}`,h,d)).join(`\n`)}\n${Je("kernel",e,d)}\n@compute @workgroup_size(${u})\nfn compute_main(@builtin(workgroup_id) group: vec3<u32>, @builtin(local_invocation_index) local: u32) {\n  let l = i32(local);${n?`\n  // Without a change in the step before, this one and all later ones leave the cells alone.\n  if (local == 0u) { compute_settled = select(0u, 1u, atomicLoad(&compute_fault[${Z}]) + 1u < compute_step.number); }\n  if (workgroupUniformLoad(&compute_settled) == 1u) { return; }\n  var changed = false;`:""}\n  let rows = compute_step.rows;\n  let columns = compute_step.columns;\n  let across = (columns + ${u-1}) / ${u};\n  let tile = i32(compute_step.first + group.x);\n  let x = tile % across * ${u} + l;\n  let left = tile % across * ${u} - ${a};\n  let top = tile / across * ${Oe};\n  for (var y = top - ${a}; y < top + ${a}; y++) { compute_fill(y, left, l); }\n  for (var y = top; y < min(top + ${Oe}, rows); y++) {\n    compute_fill(y + ${a}, left, l);\n    workgroupBarrier();\n    if (x < columns) {\n      let cell = y * columns + x;\n      compute_y = y;\n      compute_l = l;\n      let result = kernel(${y.join(", ")});\n      let bits = ${e.result==="bool"?"u32(result)":"bitcast<u32>(result)"};\n      ${n?`if (${_($("bits"),$(b))}) { changed = true; }\n      `:""}compute_results[cell] = bits;${C(e.result)==="f32"?`\n      if ((bits & 0x7f800000u) == 0x7f800000u) { compute_stop(); }`:""}\n      // Later cells of this invocation have larger numbers, so the first one that failed is kept.\n      if (compute_failed) { atomicMin(&compute_fault[compute_step.slot], u32(cell) * 2u + select(1u, 0u, compute_outside)); }\n    }\n    workgroupBarrier();\n  }${n?`\n  if (changed) { atomicMax(&compute_fault[${Z}], compute_step.number); }`:""}\n}\n`}function On({source:e,params:t,result:r}){let s=xr(e),a=Ae(s.params,s.result),i=Ae(t.map(({type:n})=>C(n)),C(r));if(a!==i)throw P(`kernel is ${a}, but the definition of the function needs ${i}.`);return e}function Je(e,{params:t,locals:r,result:s,body:a},i){let n=0,u=l=>["num","f32"].includes(M(l))?`ok(${o(l)})`:o(l);function o(l){switch(l.op){case"const":return U(M(l))?`${l.type==="i32"?"ki(i32":"ku(u32"}(${l.value}))`:`k(${Fn(l.value)})`;case"true":case"false":return l.op;case"param":return`p${l.index}`;case"local":return`v${l.index}`;case"outer":return`bitcast<f32>(compute_args[${i+l.index}])`;case"size":return`f32(${l.what}${l.array}())`;case"read":{let{array:b,at:[A,_],channel:$}=l;if(l.type)return`bitcast<${l.type}>(compute_data[start${b}() + place(${o(A)}, length${b}())])`;if(!_)return`read${b}(place(${o(A)}, length${b}()))`;let h=`place(${o(A)}, rows${b}()) * columns${b}() + place(${o(_)}, columns${b}())`;return`read${b}(${$===void 0?h:`(${h}) * 4u + ${$}u`})`}case"neighbor":return`neighbor(${o(l.right)}, ${o(l.down)})`;case"number":return`${C(M(l))}(${o(l.value)})`;case"convert":return c(l.value,l.type);case"bits":return p(l);case"checked":return`${l.whole?"whole":"ok"}(${o(l.value)})`;case"call":return`f${l.index}(${l.args.map(o).join(", ")})`;case"not":return`!(${o(l.value)})`;case"and":return`(${o(l.left)} & ${o(l.right)})`;case"or":return`(${o(l.left)} | ${o(l.right)})`;case"add":case"subtract":case"multiply":return`(${o(l.left)} ${Sn[l.op]} ${o(l.right)})`;case"divide":return`divide(${o(l.left)}, ${o(l.right)})`;case"mod":return`modulo${M(l)==="i32"?"i":M(l)==="u32"?"u":""}(${o(l.left)}, ${o(l.right)})`;case"math":return U(M(l))?`abs(${o(l.value)})`:Pn[l.name](o(l.value));case"lt":case"gt":case"equals":return U(M(l.left))?`(${o(l.left)} ${vn[l.op]} ${o(l.right)})`:`${l.op}(${o(l.left)}, ${o(l.right)})`}}function c(l,b){let A=M(l),_=o(l);return C(A)===C(b)?_:b==="num"||b==="f32"?`f32(${_})`:U(A)?`bitcast<${b}>(${_})`:b==="i32"?`integer(${_})`:`bitcast<u32>(integer(${_}))`}function p({name:l,type:b,left:A,right:_}){if(l==="left"||l==="right"){let $=b==="i32"?`bitcast<u32>(${o(_)})`:o(_);return`(${o(A)} ${l==="left"?"<<":">>"} (${$} & 31u))`}return`(${o(A)} ${Mn[l]} ${o(_)})`}let y=l=>l.map(d).join(`\n`);function d(l){switch(l.op){case"set":return`v${l.index} = ${o(l.value)};`;case"if":return`if (${o(l.condition)}) {\n${y(l.then)}\n} else {\n${y(l.otherwise)}\n}`;case"until":return`loop {\nif (${o(l.condition)}) { break; }\n${Ar}\n${y(l.body)}\n}`;case"repeat":{let b=`r${n++}`;return`var ${b} = u32(max(0f, halves(${o(l.times)})));\nloop {\nif (${b} == 0u) { break; }\n${Ar}\n${b} -= 1u;\n${y(l.body)}\n}`}case"return":return`return ${u(l.value)};`}}return`fn ${e}(${t.map(({type:l},b)=>`p${b}: ${C(l)}`).join(", ")}) -> ${C(s)} {\n${r.map((l,b)=>`var v${b}: ${C(l)};`).join(`\n`)}\n${y(a)}\nreturn ${In(s)};\n}`}var Fn=e=>`${Math.fround(e)}f`;var Oo=2**24,Fo=128*1024*1024;function Fe(e,t){let r=new Map,s=0;return{addresses:e.map(i=>{let n=r.get(i.numbers);if(n!==void 0)return n;let u=s;return r.set(i.numbers,u),s+=t(i),u}),size:s}}var Un=e=>e==="u8"||e==="i8"?4:e==="u16"||e==="i16"?2:1,Rt=({kind:e,numbers:t})=>Math.ceil(t.length/Un(e));var V=class extends Error{constructor(r,s){super(s);this.code=r}},Ee=4294967295,Qe=4,_e;function kn(){_e??(_e=Gn().then(t=>(t.lost.then(()=>Tt(e)),t),t=>{throw Tt(e),t}));let e=_e;return _e}function Tt(e){_e===e&&(_e=void 0)}async function Gn(){let t=await globalThis.navigator?.gpu?.requestAdapter({powerPreference:"high-performance"});if(!t)throw new V("UNAVAILABLE","WebGPU cannot be used here.");try{return await t.requestDevice()}catch(r){throw new V("UNAVAILABLE",`WebGPU cannot be used here: ${Ft(r)}`)}}function Tr(e){let t=Pt($r(e),ie(e.program)?e.program.source.split(`\n`).length:0);return(r,s)=>{let a=r.count===0?Promise.resolve({values:new Float64Array(0)}):t(i=>Ln(i,e,r));return s===void 0?a:vt(s,a)}}function Pt(e,t=0,r=!1){let s;return async a=>{let i=await kn();try{return s?.device!==i&&(s=await Cn(i,e,t,r)),await a(s)}catch(n){throw await Nn(i)?new V("DEVICE_LOST","The GPU was lost in the middle of the task. Starting it again may work."):n instanceof V?n:new V("UNAVAILABLE",`WebGPU failed: ${Ft(n)}`)}}}async function Cn(e,t,r,s=!1){let a=e.createBindGroupLayout({entries:["uniform","read-only-storage","read-only-storage","storage","storage","read-only-storage"].map((n,u)=>({binding:u,visibility:GPUShaderStage.COMPUTE,buffer:{type:n,...s&&u===0?{hasDynamicOffset:!0}:{}}}))}),i=e.createShaderModule({code:t});try{let n=await e.createComputePipelineAsync({layout:e.createPipelineLayout({bindGroupLayouts:[a]}),compute:{module:i,entryPoint:"compute_main"}});return{device:e,layout:a,pipeline:n}}catch(n){let{messages:u}=await i.getCompilationInfo(),o=u.find(({type:c})=>c==="error");throw new V("COMPILE",`${o&&o.lineNum<=r?`Line ${o.lineNum}`:"The GPU does not take the function"}: ${o?.message??Ft(n)}`)}}async function vt(e,t){let r=_e,s,a=new Promise((i,n)=>{s=setTimeout(()=>{Tt(r),r?.then(u=>u.destroy(),()=>{}),n(new V("TIMEOUT","The GPU did not finish in time."))},e)});try{return await Promise.race([t,a])}finally{clearTimeout(s)}}var et=new Map;function tt(e){et.get(e)?.buffer.destroy(),et.delete(e)}function Mt(e,t){let r=et.get(t);if(r?.device===e)return r.buffer;tt(t);let{addresses:s,size:a}=Fe(t,Rt),i=e.createBuffer({size:Math.max(4,a*4),usage:GPUBufferUsage.STORAGE,mappedAtCreation:!0}),n=i.getMappedRange();return t.forEach(({kind:u,numbers:o},c)=>{let p=s[c]*4;u==="f64"?new Float32Array(n,p,o.length).set(o):new Uint8Array(n,p).set(new Uint8Array(o.buffer,o.byteOffset,o.byteLength))}),i.unmap(),et.set(t,{device:e,buffer:i}),i}function St(e){let{addresses:t}=Fe(e,Rt);return e.flatMap(({numbers:r,rows:s,columns:a},i)=>[t[i],r.length,s,a])}async function Ln({device:e,layout:t,pipeline:r},s,{start:a,count:i,items:n,args:u,outer:o,arrays:c=[]}){let p=[],y=(_,$)=>{let h=typeof $=="number"?$:Math.max(4,$.byteLength),R=e.createBuffer({size:h,usage:_|GPUBufferUsage.COPY_DST});return p.push(R),typeof $!="number"&&e.queue.writeBuffer(R,0,$),R},{STORAGE:d,UNIFORM:l,COPY_SRC:b,MAP_READ:A}=GPUBufferUsage;try{e.pushErrorScope("validation"),e.pushErrorScope("out-of-memory");let{program:{params:_,result:$},bindings:h}=s,R=_[h.indexOf("item")]?.type,x=R?It(n??Bn(a,i),R):new Uint32Array(0),T=_.filter((F,Me)=>typeof h[Me]=="object").map(({type:F})=>F),E=y(d|b,i*4),z=y(d|b,Uint32Array.of(Ee)),k=y(A,Qe+i*4),be=[y(l,Uint32Array.of(a,i)),y(d,Ot([...u,...o,...St(c)],F=>T[F]??(F<u.length+o.length?"num":"u32"))),y(d,x),E,z,c.length?Mt(e,c):y(d,4)],te=e.createCommandEncoder(),f=te.beginComputePass();f.setPipeline(r),f.setBindGroup(0,e.createBindGroup({layout:t,entries:be.map((F,Me)=>({binding:Me,resource:{buffer:F}}))})),f.dispatchWorkgroups(Math.ceil(i/de)),f.end(),te.copyBufferToBuffer(z,0,k,0,Qe),te.copyBufferToBuffer(E,0,k,Qe,i*4),e.queue.submit([te.finish()]);let[w,...v]=await Promise.all([k.mapAsync(GPUMapMode.READ).then(()=>{},F=>F),e.popErrorScope(),e.popErrorScope()]),W=v.find(F=>F)??w;if(W)throw new Error(W.message);let B=k.getMappedRange(),[Y]=new Uint32Array(B,0,1);return Y!==Ee?{fault:a+(Y>>>1),...Y%2?{}:{outside:!0}}:{values:new Float64Array(new rt[$](B,Qe,i))}}finally{for(let _ of p)_.destroy()}}var rt={num:Float32Array,f32:Float32Array,i32:Int32Array,u32:Uint32Array,bool:Uint32Array};function Bn(e,t){let r=new Float64Array(t);for(let s=0;s<t;s++)r[s]=e+s;return r}function It(e,t){let r=new Uint32Array(e.length);return new rt[t](r.buffer).set(e),r}function Ot(e,t){let r=new Uint32Array(e.length),s={num:new Float32Array(r.buffer),i32:new Int32Array(r.buffer),u32:r};for(let a=0;a<e.length;a++){let i=t(a);s[i==="f32"?"num":i==="bool"?"u32":i][a]=e[a]}return r}function Nn(e){return Promise.race([e.lost.then(()=>!0),new Promise(t=>{setTimeout(()=>t(!1),100)})])}var Ft=e=>e instanceof Error?e.message:String(e);function Ut(e,t=()=>performance.now()){let r=t();return s=>{t()-r<100||(r=t(),e(s))}}var nt=({rows:e,columns:t},{around:r})=>(e+2*r)*(t+2*r);function ot({items:e,...t},r,s,a,i,n){let{rows:u,columns:o,times:c,within:p=0}=t,{around:y,back:d}=r,l=o+2*y,b=x=>(x+y)*l+y,A=Ut(i);for(let x=0;x<u;x++)a[0].set(e.subarray(x*o,(x+1)*o),b(x));let _=s?jn:Wn,$=new Float64Array(o),h=0;for(let x=!1;h<c&&!x;h++){let T=h%2;x=d===1||d===2&&h>0,Dn(a[T],t,r);for(let E=0;E<u;E++){let z=b(E);x&&$.set(a[d===1?T:1-T].subarray(z,z+o));let k=n(E,z,T);if(k)return{...k,step:h};x&&(x=!_(a[1-T],z,$,p))}A(h+1)}let R=new Float64Array(u*o);for(let x=0;x<u;x++)R.set(a[h%2].subarray(b(x),b(x)+o),x*o);return{values:R,steps:h}}function Wn(e,t,r,s){for(let a=0;a<r.length;a++)if(Math.abs(e[t+a]-r[a])>s)return!0;return!1}function jn(e,t,r,s){let a=Math.fround(s);for(let i=0;i<r.length;i++)if(Math.fround(Math.abs(e[t+i]-r[i]))>a)return!0;return!1}function Dn(e,{rows:t,columns:r},{around:s,edge:a}){if(a==="zero"||s===0)return;let i=r+2*s,n=(u,o)=>(u%o+o)%o;for(let u=0;u<t;u++){let o=(u+s)*i+s;for(let c=1;c<=s;c++)e[o-c]=e[o+n(-c,r)],e[o+r-1+c]=e[o+n(c-1,r)]}for(let u=1;u<=s;u++)for(let o of[-u,t-1+u]){let c=(n(o,t)+s)*i;e.copyWithin((o+s)*i,c,c+i)}}var Pr=(e,t)=>Math.floor(e*Math.min(4,50/Math.max(t,.1)));var Kn=65535,st=256,kt=(Z+1)*4,qn=32,Vn=2**128-2**104;function vr(e,t,r,s){let a=[],{step:i,tile:n}=e;for(let u=s;u>0&&i<r&&a.length<Z;){let o=Math.min(u,t-n,Kn);a.push({step:i,first:n,count:o}),u-=o,n+=o,n===t&&([i,n]=[i+1,0])}return a}function Mr(e){let t=Pt(Rr(e),0,!0);return(r,s,a)=>{let i=t(n=>Hn(n,e,r,Ut(s)));return a===void 0?i:vt(a,i)}}async function Hn({device:e,layout:t,pipeline:r},{program:{params:s,result:a},bindings:i,grid:n},u,o){let{rows:c,columns:p,times:y,within:d=0,items:l,args:b,outer:A,arrays:_=[]}=u,$=n?.back;if(y===0||l.length===0)return{values:l,steps:0};let h=Math.ceil(p/de)*Math.ceil(c/Oe),R=l.length*4,x=[],T=(f,w,v)=>{let W=e.createBuffer({size:Math.max(4,w),usage:f|GPUBufferUsage.COPY_DST});return x.push(W),v&&e.queue.writeBuffer(W,0,v),W},{STORAGE:E,UNIFORM:z,COPY_SRC:k,MAP_READ:be}=GPUBufferUsage,te=async f=>{e.pushErrorScope("validation"),e.pushErrorScope("out-of-memory");let[w,...v]=await Promise.all([f().then(B=>({value:B}),B=>({error:B})),e.popErrorScope(),e.popErrorScope()]),W=v.find(B=>B)??("error"in w?w.error:void 0);if(W)throw new Error(W.message);return w.value};try{let f=s.filter((S,j)=>typeof i[j]=="object").map(({type:S})=>S),w=Ot([...b,...A,...St(_)],S=>f[S]??(S<b.length+A.length?"num":"u32")),v=T(z,Z*st),W=T(E,w.byteLength,w),B=[T(E|k,R,It(l,s[i.indexOf("item")].type)),T(E|k,R)],Y=T(E|k,kt),F=T(be,kt),Me=_.length?Mt(e,_):T(E,4),en=[0,1].map(S=>e.createBindGroup({layout:t,entries:[{buffer:v,size:qn},...[W,B[S],B[1-S],Y,Me].map(j=>({buffer:j}))].map((j,fe)=>({binding:fe,resource:j}))})),tn=new Uint32Array(Z).fill(Ee);e.queue.writeBuffer(Y,Z*4,Uint32Array.of($===2?1:0));let rn=U(a)||a==="bool"?Math.min(Math.floor(d),2**32-1):new Uint32Array(Float32Array.of(Math.min(d,Vn)).buffer)[0],rr=S=>te(async()=>{let j=new Uint32Array(S.length*st/4);S.forEach(({step:X,first:he},pe)=>j.set([he,pe,c,p,X+1,rn],pe*st/4)),e.queue.writeBuffer(v,0,j),e.queue.writeBuffer(Y,0,tn);let fe=e.createCommandEncoder(),se=fe.beginComputePass();se.setPipeline(r),S.forEach(({step:X,count:he},pe)=>{se.setBindGroup(0,en[X%2],[pe*st]),se.dispatchWorkgroups(he)}),se.end(),fe.copyBufferToBuffer(Y,0,F,0,kt),e.queue.submit([fe.finish()]),await F.mapAsync(GPUMapMode.READ);let ht=new Uint32Array(F.getMappedRange().slice(0));return F.unmap(),ht}),dt=Math.ceil(16384/(de*Oe)),yt=y;for(let S={step:0,tile:0};S.step<y;){let j=vr(S,h,y,dt),fe=performance.now(),se=await rr(j),ht=performance.now()-fe,X=j.at(-1);S=X.first+X.count===h?{step:X.step+1,tile:0}:{step:X.step,tile:X.first+X.count};let he=j.find((re,ae)=>se[ae]!==Ee);if(he){let{step:re}=he,ae=j.reduce((ge,je,gt)=>je.step===re?Math.min(ge,se[gt]):ge,Ee);for(;S.step===re;){let ge=vr(S,h,re+1,dt);ae=(await rr(ge)).reduce((gt,nn)=>Math.min(gt,nn),ae);let je=ge.at(-1).first+ge.at(-1).count;S=je===h?{step:re+1,tile:0}:{step:re,tile:je}}return{fault:ae>>>1,step:re,...ae%2?{}:{outside:!0}}}let pe=se[Z];if($&&pe<S.step){yt=pe+1;break}dt=Math.max(1,Pr(j.reduce((re,{count:ae})=>re+ae,0),ht)),o(S.step)}let bt=T(be,R);return await te(async()=>{let S=e.createCommandEncoder();return S.copyBufferToBuffer(B[yt%2],0,bt,0,R),e.queue.submit([S.finish()]),await bt.mapAsync(GPUMapMode.READ),{values:new Float64Array(new rt[a](bt.getMappedRange())),steps:yt}})}finally{for(let f of x)f.destroy()}}function $e(e,t){let r=e%t;return r/t<0?r+t:r}var Gt=e=>Math.PI*e/180,Ct=e=>Math.round(e*1e10)/1e10,at={abs:Math.abs,floor:Math.floor,ceiling:Math.ceil,sqrt:Math.sqrt,round:Math.round,sin:e=>Ct(Math.sin(Gt(e))),cos:e=>Ct(Math.cos(Gt(e))),tan:e=>{let t=e%360;return t===90||t===-270?1/0:t===-90||t===270?-1/0:Ct(Math.tan(Gt(t)))},asin:e=>Math.asin(e)*180/Math.PI,acos:e=>Math.acos(e)*180/Math.PI,atan:e=>Math.atan(e)*180/Math.PI,ln:Math.log,log:e=>Math.log(e)/Math.LN10,"e ^":Math.exp,"10 ^":e=>Math.pow(10,e)},J={num:e=>e,f32:Math.fround,i32:e=>e|0,u32:e=>e>>>0};function Sr(e,t,r,s){switch(e){case"and":return J[t](r&s);case"or":return J[t](r|s);case"xor":return J[t](r^s);case"left":return J[t](r<<s);case"right":return t==="i32"?r>>s:r>>>s}}function Or(e){return Ur(e).run}function Fr(e){let{run:t,scope:r}=Ur(e),s=e.grid;return(a,i)=>{let{columns:n,args:u,outer:o,arrays:c}=a,p=[0,1].map(()=>new Float64Array(nt(a,s)));return ot(a,s,e.program.result==="f32",p,i,(y,d,l)=>{r.cells={numbers:p[l],first:d,stride:n+2*s.around,around:s.around};let b=t({start:y*n,count:n,items:p[l].subarray(d,d+n),args:u,outer:o,...c?{arrays:c}:{}});if("fault"in b)return b;"values"in b&&p[1-l].set(b.values,d)})}}function Ur({program:e,bindings:t}){let r={outer:[],functions:[],arrays:[],at:0};for(let n of e.functions)r.functions.push(Ir(n,r));let s=Ir(e,r),a=[];return{run:({start:n,count:u,items:o,args:c,outer:p,arrays:y=[]})=>{let d=new Float64Array(u);r.outer=p,r.arrays=y;for(let l=0;l<u;l++){r.at=l,t.forEach((b,A)=>{a[A]=b==="index"?n+l:b==="item"?o?o[l]:n+l:c[b.arg]});try{d[l]=s(a)}catch(b){if(b===it)return{fault:n+l};if(b===Wt)return{fault:n+l,outside:!0};throw b}}return{values:d}},scope:r}}var it=Symbol("A number that cannot be used"),Wt=Symbol("A place that an array does not have"),I=e=>e!==e?0:e;function Nt(e){if(e!==e)throw it;return e}function kr(e){if(!Number.isFinite(e))throw it;return e}function Yn(e){if(!Number.isInteger(e))throw it;return e}function Lt(e,t){if(!(Number.isInteger(e)&&e>=0&&e<t))throw Wt;return e}function Ir({params:e,locals:t,body:r},s){let a=new Float64Array(e.length+t.length),i=Ue(r,e.length,s);return n=>(a.set(n),a.fill(0,e.length),kr(i(a)))}function Ue(e,t,r){let s=e.map(a=>Xn(a,t,r));return a=>{for(let i of s){let n=i(a);if(n!==void 0)return n}}}function Xn(e,t,r){let s=a=>Gr(a,t,r);switch(e.op){case"set":{let a=s(e.value),i=t+e.index;return n=>{n[i]=a(n)}}case"if":{let a=s(e.condition),i=Ue(e.then,t,r),n=Ue(e.otherwise,t,r);return u=>a(u)?i(u):n(u)}case"until":{let a=s(e.condition),i=Ue(e.body,t,r);return n=>{for(;!a(n);){let u=i(n);if(u!==void 0)return u}}}case"repeat":{let a=s(e.times),i=Ue(e.body,t,r);return n=>{for(let u=I(a(n));u>=.5;u--){let o=i(n);if(o!==void 0)return o}}}case"return":return s(e.value)}}function Gr(e,t,r){let s=n=>Gr(n,t,r);switch(e.op){case"const":{let{value:n}=e;return()=>n}case"true":return()=>1;case"false":return()=>0;case"param":{let{index:n}=e;return u=>u[n]}case"local":{let n=t+e.index;return u=>u[n]}case"number":return s(e.value);case"convert":{let n=s(e.value),u=J[e.type];return o=>u(n(o))}case"outer":{let{index:n}=e;return()=>r.outer[n]}case"size":{let{array:n,what:u}=e;return()=>{let o=r.arrays[n];return u==="length"?o.numbers.length:o[u]}}case"read":{let{array:n,channel:u}=e,[o,c]=e.at.map(s);return c?p=>{let{numbers:y,rows:d,columns:l}=r.arrays[n],b=Lt(o(p),d)*l+Lt(c(p),l);return y[u===void 0?b:b*4+u]}:p=>{let{numbers:y}=r.arrays[n];return y[Lt(o(p),y.length)]}}case"neighbor":{let n=s(e.right),u=s(e.down),o=(c,p)=>{if(!(Number.isInteger(c)&&Math.abs(c)<=p))throw Wt;return c};return c=>{let{numbers:p,first:y,stride:d,around:l}=r.cells;return p[y+r.at+o(u(c),l)*d+o(n(c),l)]}}case"checked":{let n=s(e.value);return e.whole?u=>Yn(n(u)):u=>kr(n(u))}case"call":{let n=r.functions[e.index],u=e.args.map(s);return o=>n(u.map(c=>c(o)))}case"not":{let n=s(e.value);return u=>n(u)^1}case"math":{let n=s(e.value),u=at[e.name],o=J[e.type??"num"];return c=>o(u(I(n(c))))}}let a=s(e.left),i=s(e.right);if(e.op==="bits"){let{name:n,type:u}=e;return o=>Sr(n,u,a(o),i(o))}if("type"in e&&e.type){let n=J[e.type],u=U(e.type);switch(e.op){case"add":return o=>n(I(a(o))+I(i(o)));case"subtract":return o=>n(I(a(o))-I(i(o)));case"multiply":return u?o=>n(Math.imul(a(o),i(o))):o=>n(I(a(o))*I(i(o)));case"divide":return o=>n(I(a(o))/I(i(o)));case"mod":return u?o=>n(Nt($e(a(o),i(o)))):o=>n($e(I(a(o)),I(i(o))))}}switch(e.op){case"add":return n=>I(a(n))+I(i(n));case"subtract":return n=>I(a(n))-I(i(n));case"multiply":return n=>I(a(n))*I(i(n));case"divide":return n=>I(a(n))/I(i(n));case"mod":return n=>$e(I(a(n)),I(i(n)));case"lt":return n=>Bt(a(n),i(n),(u,o)=>u<o);case"gt":return n=>Bt(a(n),i(n),(u,o)=>u>o);case"equals":return n=>Bt(a(n),i(n),(u,o)=>u===o);case"and":return n=>a(n)&i(n);case"or":return n=>a(n)|i(n)}}function Bt(e,t,r){return Nt(e),Nt(t),r(e,t)?1:0}var D=124,zr=125,ee=127,N=64,g=32,ce=33,H=34,Ce=16,O=11,Zn=15,ne=0,Kt=2,qt=3,Q=4,Cr=5,Vt=12,Ht=13,ke=27,L=65,ut=69,Jn=78,le=106,Re=113,Yt=114,ft=97,Le=98,Xt=99,Qn=100,eo=101,jt=102,Qt=160,Be=161,to=166,oe=183,Ge={abs:153,ceiling:155,floor:156,sqrt:159},ro={add:Qt,subtract:Be,multiply:162,divide:163},Lr={lt:Xt,gt:Qn,equals:ft},Kr=187,no=182,oo=91,Br=92,Nr={abs:139,ceiling:141,floor:142,sqrt:145},Wr={add:146,subtract:147,multiply:148,divide:149},so=71,Zt=72,qr=107,Vr=115,ao=111,io=112,Dt={add:le,subtract:qr,multiply:108},uo={i32:{lt:Zt,gt:74,equals:70},u32:{lt:73,gt:75,equals:70}},ct={and:Re,or:Yt,xor:Vr,left:116},jr=153,Ne=170,Hr=171,mt=184,Te={num:[],f32:[Kr],i32:[oe],u32:[mt],bool:[oe]},Pe={num:[],f32:[no],i32:[Ne],u32:[Hr],bool:[Ne]},Dr={f64:{size:3,code:[43,3,0]},f32:{size:2,code:[42,2,0,Kr]},i32:{size:2,code:[40,2,0,oe]},u32:{size:2,code:[40,2,0,mt]},i16:{size:1,code:[46,1,0,oe]},u16:{size:1,code:[47,1,0,oe]},i8:{size:0,code:[44,0,0,oe]},u8:{size:0,code:[45,0,0,oe]}},We=["address","length","rows","columns"],co=65536;function lo(e){let{program:t,bindings:r,arrays:s=[]}=e;if(ie(t))return fo({program:t,bindings:r});let a=[],i=(c,p,y)=>{let d=a.findIndex(l=>l.name===c);return d>=0?d:a.push({name:c,arity:p,apply:y})-1},n=[...t.functions,t],u=()=>n.map(c=>({params:c.params.map(({type:p})=>Jt(p)),results:[Jt(c.result)],body:po(c,i,p=>a.length+p,t.outer,s,e.grid?.around)}));u();let o=u();return{bytes:Yr(e,o,a,n.length-1,t.outer),imports:Object.fromEntries(a.map(({name:c,apply:p})=>[c,p]))}}function fo({program:e,bindings:t}){let r=dr(e.source),s=r.length===1?0:r.findIndex(({name:d})=>d==="$kernel");if(s<0)throw P(r.length?"One of the functions must have the name $kernel.":"There is no function.");let{params:a,results:i,line:n}=r[s],u=Ae(a,i.join(" ")),o=Ae(e.params.map(({type:d})=>$t[d]),$t[e.result]);if(u!==o)throw P(`The function is ${u}, but its definition needs ${o}.`,n);let c=r.map(d=>({params:d.params.map(l=>we[l]),results:d.results.map(l=>we[l]),body:tr(d.locals.map(l=>we[l]),d.code)})),p={end:0};return{bytes:Yr({program:e,bindings:t},c,[],s,0,p),imports:{},lineAt(d){let l=p.end;for(let b=r.length-1;b>=0;b--){let A=l-c[b].body.length,{code:_,lines:$,line:h}=r[b];if(d>=A)return $.filter(({at:R})=>l-1-_.length+R<=d).at(-1)?.line??h;l=A}}}}var Jt=e=>e==="num"?D:e==="f32"?zr:ee;function Yr({program:{params:e,result:t},bindings:r,arrays:s=[],grid:a},i,n,u,o,c){let p=r.reduce((x,T)=>typeof T=="object"?Math.max(x,T.arg+1):x,0),y=4+p+o,d=Array.from({length:o},(x,T)=>T),l=[g,1,g,...m(y),oe,Qt],b=r.flatMap((x,T)=>[...x==="index"?l:x==="item"?[g,2,43,3,0]:[g,...m(4+x.arg)],...Pe[e[T].type]]),A=(x,T)=>[g,...m(x),L,T,le,ce,...m(x)],_=!c||!["num","f32"].includes(t)?[]:[H,...m(y+1),g,...m(y+1),Be,...q(0),Le,Q,N,ne,O,g,...m(y+1)],$=tr([ee,D],[...d.flatMap(x=>[g,...m(4+p+x),36,...m(1+x)]),Kt,N,qt,N,g,...m(y),g,0,Jn,Ht,1,g,...m(y),36,0,...a?[g,2,36,...m(ve(o,s.length,0))]:[],g,3,...b,Ce,...m(n.length+u),...Te[t],..._,57,3,0,...A(2,8),...A(3,8),...A(y,1),Vt,0,O,O]),h=[lt([D],[D]),lt([D,D],[D]),...i.map(x=>lt(x.params,x.results)),lt([ee,D,ee,ee,...Array(p+o).fill(D)],[])],R=new Uint8Array([0,97,115,109,1,0,0,0,...ye(1,h),...ye(2,n.map(({name:x,arity:T})=>[...ue("m"),...ue(x),0,T-1])),...ye(3,[...i,"map"].map((x,T)=>m(2+T))),...ye(5,[[0,1]]),...ye(6,[[ee,1,L,0,O],...d.map(()=>[D,1,...q(0),O]),...Array.from({length:1+s.length*We.length+(a?2:0)},()=>[ee,1,L,0,O])]),...ye(7,[[...ue("map"),0,...m(n.length+i.length)],[...ue("memory"),2,0],[...ue("at"),3,0],[...ue("outside"),3,...m(1+o)],...s.flatMap((x,T)=>We.map((E,z)=>[...ue(`${E}${T}`),3,...m(ve(o,T,z))])),...a?[[...ue("stride"),3,...m(ve(o,s.length,1))]]:[]]),...ye(10,[...i.map(({body:x})=>x),$])]);return c&&(c.end=R.length-$.length),R}var ve=(e,t,r)=>2+e+t*We.length+r;function po({params:e,locals:t,body:r},s,a,i,n,u=0){let o=e.length,c=o+t.length,p=c+1,y=c+2,d=c+3,l=c+4,b=c+5,A=0,_=f=>{let w=E(f);return M(f)==="f32"?[...w,H,...m(d),g,...m(d),Wr.subtract,...zt(0),Br,Q,N,ne,O,g,...m(d)]:M(f)!=="num"?w:[...w,H,...m(c),g,...m(c),Be,...q(0),Le,Q,N,ne,O,g,...m(c)]},$=f=>{let w=E(f);return pt(f)?w:M(f)==="f32"?[...w,ce,...m(d),g,...m(d),...zt(0),g,...m(d),g,...m(d),oo,ke]:[...w,ce,...m(c),g,...m(c),...q(0),g,...m(c),g,...m(c),ft,ke]},h=(f,w)=>[35,...m(ve(i,f,We.indexOf(w)))],R=(f,w,v)=>[...E(f),H,...m(c),...q(0),jt,g,...m(c),...h(w,v),mt,Xt,Re,g,...m(c),Ge.floor,g,...m(c),ft,Re,ut,Q,N,L,1,36,...m(1+i),ne,O,g,...m(c),Hr],x=f=>[...E(f),H,...m(c),jr,...q(u),eo,g,...m(c),Ge.floor,g,...m(c),ft,Re,ut,Q,N,L,1,36,...m(1+i),ne,O,g,...m(c),Ne],T=f=>[...$(f),...Te[M(f)]];function E(f){switch(f.op){case"const":return f.type==="f32"?zt(f.value):f.type==="i32"||f.type==="u32"?mo(f.value):q(f.value);case"true":return[L,1];case"false":return[L,0];case"param":return[g,...m(f.index)];case"local":return[g,...m(o+f.index)];case"number":return[...E(f.value),...U(M(f))?[]:[oe,...Pe[M(f)]]];case"convert":return z(f.value,f.type);case"outer":return[35,...m(1+f.index)];case"size":return[...h(f.array,f.what),mt];case"read":{let{array:w,at:[v,W],channel:B}=f,{size:Y,code:F}=Dr[n[w]];return[...h(w,"address"),...W?[...R(v,w,"rows"),...h(w,"columns"),Dt.multiply,...R(W,w,"columns"),le]:R(v,w,"length"),...B===void 0?[]:[L,2,ct.left,L,B,le],L,Y,ct.left,le,...f.type?F.slice(0,3):F]}case"neighbor":return[35,...m(ve(i,n.length,0)),...x(f.down),35,...m(ve(i,n.length,1)),Dt.multiply,le,...x(f.right),L,3,ct.left,le,...Dr.f64.code];case"checked":return[..._(f.value),...f.whole?M(f)==="f32"?[Nr.floor,g,...m(d),Br,Q,N,ne,O,g,...m(d)]:[Ge.floor,g,...m(c),Le,Q,N,ne,O,g,...m(c)]:[]];case"call":return[...f.args.flatMap(E),Ce,...m(a(f.index))];case"not":return[...E(f.value),ut];case"and":return[...E(f.left),...E(f.right),Re];case"or":return[...E(f.left),...E(f.right),Yt];case"add":case"subtract":case"multiply":case"divide":return[...$(f.left),...$(f.right),U(M(f))&&f.op!=="divide"?Dt[f.op]:M(f)==="f32"?Wr[f.op]:ro[f.op]];case"mod":{let w=M(f);return w==="u32"?[...E(f.left),...E(f.right),io]:w==="i32"?[...E(f.left),...E(f.right),H,...m(l),ao,H,...m(b),g,...m(l),le,g,...m(b),g,...m(b),L,0,so,g,...m(b),g,...m(l),Vr,L,0,Zt,Re,ke]:[...T(f.left),...T(f.right),Ce,...m(s("mod",2,$e)),...Pe[w]]}case"bits":return[...E(f.left),...E(f.right),f.name==="right"?f.type==="i32"?117:118:ct[f.name]];case"math":{let w=M(f);if(U(w))return[L,0,...E(f.value),H,...m(b),qr,g,...m(b),g,...m(b),L,0,Zt,ke];let v=(w==="f32"?Nr:Ge)[f.name];return v!==void 0?[...$(f.value),v]:f.name==="round"?[...T(f.value),H,...m(p),Ge.floor,H,...m(y),...q(1),Qt,g,...m(y),g,...m(p),g,...m(y),Be,...q(.5),jt,ke,g,...m(p),to,...Pe[w]]:[...T(f.value),Ce,...m(s(f.name,1,at[f.name])),...Pe[w]]}case"lt":case"gt":case"equals":{let w=M(f.left);if(U(w))return[...E(f.left),...E(f.right),uo[w][f.op]];let v=[...E(f.left),...Te[w],...E(f.right),...Te[w]];return pt(f.left)&&pt(f.right)?[...v,Lr[f.op]]:[...v,ce,...m(p),ce,...m(c),g,...m(c),g,...m(c),Le,g,...m(p),g,...m(p),Le,Yt,Q,N,ne,O,g,...m(c),g,...m(p),Lr[f.op]]}}}function z(f,w){let v=M(f);return U(w)?U(v)?E(f):[...E(f),...Te[v],H,...m(c),jr,...q(2**31),Xt,Q,ee,g,...m(c),Ne,Cr,g,...m(c),Ce,...m(s("i32",1,J.i32)),Ne,O]:v===w?E(f):[...E(f),...Te[v],...Pe[w]]}let k=f=>f.flatMap(be);function be(f){switch(f.op){case"set":return[...E(f.value),ce,...m(o+f.index)];case"if":return[...E(f.condition),Q,N,...k(f.then),...f.otherwise.length?[Cr,...k(f.otherwise)]:[],O];case"until":return[Kt,N,qt,N,...E(f.condition),Ht,1,...k(f.body),Vt,0,O,O];case"repeat":{let w=b+1+A++;return[...$(f.times),ce,...m(w),Kt,N,qt,N,g,...m(w),...q(.5),jt,ut,Ht,1,...k(f.body),g,...m(w),...q(1),Be,ce,...m(w),Vt,0,O,O]}case"return":return[..._(f.value),Zn]}}let te=k(r);return tr([...t.map(Jt),D,D,D,zr,ee,ee,...Array(A).fill(D)],[...te,ne])}function er(e){let{memory:t,reserve:r,prepare:s,call:a}=Zr(e);return({start:i,count:n,items:u,args:o,outer:c,arrays:p})=>{let y=s(p),d=n*8;if(r(y+d*2),e.bindings.includes("item")){let l=new Float64Array(t.buffer,y,n);if(u)l.set(u);else for(let b=0;b<n;b++)l[b]=i+b}return a(n,i,y,y+d,o,c)??{values:new Float64Array(t.buffer,y+d,n).slice()}}}function Xr(e){let{memory:t,reserve:r,prepare:s,call:a,global:i}=Zr(e),n=e.grid;return(u,o)=>{let c=s(u.arrays),{columns:p,args:y,outer:d}=u,l=nt(u,n);r(c+l*16);let b=[0,1].map(A=>new Float64Array(t.buffer,c+A*l*8,l).fill(0));return i("stride").value=(p+2*n.around)*8,ot(u,n,e.program.result==="f32",b,o,(A,_,$)=>a(p,A*p,b[$].byteOffset+_*8,b[1-$].byteOffset+_*8,y,d))}}function Zr(e){let{bytes:t,imports:r}=lo(e),{exports:s}=new WebAssembly.Instance(new WebAssembly.Module(t),{m:r}),a=s.memory,i=s.at,n=s.map,u=d=>s[d],o,c=0,p=d=>{let l=Math.ceil((d-a.buffer.byteLength)/co);l>0&&a.grow(l)},y=d=>{let{addresses:l,size:b}=Fe(d,({numbers:A})=>Math.ceil(A.byteLength/8)*8);c=b,p(c),d.forEach(({numbers:A,rows:_,columns:$},h)=>{new Uint8Array(a.buffer).set(new Uint8Array(A.buffer,A.byteOffset,A.byteLength),l[h]),[l[h],A.length,_,$].forEach((R,x)=>{u(`${We[x]}${h}`).value=R})}),o=d};return{memory:a,reserve:p,global:u,prepare(d){return d&&d!==o&&y(d),c},call(d,l,b,A,_,$){try{n(d,l,b,A,..._,...$);return}catch(h){if(!(h instanceof WebAssembly.RuntimeError))throw h;let R=u("outside").value===1;return u("outside").value=0,{fault:l+i.value,...R?{outside:R}:{}}}}}}function pt(e){return["const","param","number","outer","checked","call","read","size","neighbor"].includes(e.op)?!0:e.op==="convert"?pt(e.value)||U(e.type):U(M(e))?!0:e.op==="math"&&["abs","floor","ceiling","round"].includes(e.name)}function m(e){let t=[];do{let r=e&127;e>>>=7,t.push(e?r|128:r)}while(e);return t}var q=e=>[68,...new Uint8Array(new Float64Array([e]).buffer)],zt=e=>[67,...new Uint8Array(new Float32Array([e]).buffer)];function mo(e){let t=[L];for(e|=0;;){let r=e&127;if(e>>=7,e===(r&64?-1:0))return[...t,r];t.push(r|128)}}var ue=e=>{let t=[...e].map(r=>r.charCodeAt(0));return[...m(t.length),...t]},lt=(e,t)=>[96,...m(e.length),...e,...m(t.length),...t];function tr(e,t){let r=[...m(e.length),...e.flatMap(s=>[1,s]),...t,O];return[...m(r.length),...r]}function ye(e,t){if(t.length===0)return[];let r=[...m(t.length),...t.flat()];return[e,...m(r.length),...r]}function yo(){let e=new Map,t=new Map;return{forget(r){let s=t.get(r);s&&tt(s),t.delete(r)},async run({id:r,prepare:s,range:a,grid:i,task:n,arrays:u,limitMs:o},c){let p=e.get(r);if(!p){if(!s)throw new Error("The kernel was not sent.");p={...bo(s.kernel,s.engine),collect:s.kernel.collect,items:s.kernel.fold?.items},e.set(r,p)}n!==void 0&&u&&t.set(n,u);let y=n===void 0?void 0:t.get(n),d=performance.now(),l,b=p.items&&a.items?[...y??[],fr(p.items,a.items)]:void 0;try{let{items:_,...$}=a,h=b?{...$,arrays:b}:y?{...a,arrays:y}:a;l=i?await p.runGrid({...h,...i,items:_},R=>{c?.(R)},o):await p.run(h,o),p.collect&&"values"in l&&(l={found:lr(l.values,a.start)})}catch(_){if(!(_ instanceof V))throw _;l={failed:_.code,message:_.message}}finally{b&&tt(b),c&&He in c&&c[He]()}let A={...l,engine:p.engine,ms:performance.now()-d};return"values"in A?Xe(A,[A.values.buffer]):"found"in A?Xe(A,[A.found.buffer]):A}}}function bo(e,t){if(e.grid)return ho(e,t);if(t==="webgpu")return{engine:"webgpu",run:Tr(e)};if(ie(e.program))return{engine:"wasm",run:er(e)};if(t!=="js")try{return{engine:"wasm",run:er(e)}}catch(r){if(t==="wasm")throw Jr(r)}return{engine:"js",run:Or(e)}}function ho(e,t){if(t==="webgpu")return{engine:"webgpu",runGrid:Mr(e)};if(t!=="js")try{return{engine:"wasm",runGrid:Xr(e)}}catch(r){if(t==="wasm")throw Jr(r)}return{engine:"js",runGrid:Fr(e)}}var Jr=e=>new Error(`WebAssembly cannot be used here: ${String(e)}`),Qr=()=>Ye(yo());Qr();})();\n/*! Bundled license information:\n\ncomlink/dist/esm/comlink.mjs:\n  (**\n   * @license\n   * Copyright 2019 Google LLC\n   * SPDX-License-Identifier: Apache-2.0\n   *)\n*/\n';

// src/make-worker.ts
function makeWorker() {
  const url = URL.createObjectURL(new Blob([worker_source_default], { type: "text/javascript" }));
  try {
    return new Worker(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// src/reduce.ts
var MAX_COUNT = 2 ** 32 - 1;
function submitReduction(manager, { make, combine, initial, input, engine, timeoutMs }, callbacks) {
  const total = "items" in input ? input.items.length : input.count;
  const stats = { totalMs: 0, workMs: 0, runMs: 0 };
  let current;
  const round = (values, covers) => {
    const first = covers === 1;
    const count = "items" in values ? values.items.length : values.count;
    const parts = first ? [make, combine] : [combine];
    const arrays = parts.flatMap((part) => part.arrays);
    const withKinds = (part) => ({ ...part, kinds: part.arrays.map(({ kind }) => kind) });
    const kernel = foldKernel({
      ...first ? { make: withKinds(make) } : {},
      combine: withKinds(combine),
      last: count <= FOLD,
      items: !first ? combine.program.result : "items" in values ? make.itemType : void 0
    });
    return manager.submit({
      kernel,
      input: values,
      args: [...first ? make.args : [], initial, count],
      outer: parts.flatMap((part) => part.outer),
      ...arrays.length ? { arrays } : {},
      engine,
      timeoutMs,
      fold: { covers, total, ...first ? {} : { spentMs: stats.runMs } }
    }, {
      ...first ? { onStarted: () => callbacks.onStarted?.(), onProgress: (done, all) => callbacks.onProgress?.(done, all) } : {},
      onSettled(outcome) {
        stats.totalMs += outcome.stats.totalMs;
        stats.workMs += outcome.stats.workMs;
        stats.runMs += outcome.stats.runMs;
        if (outcome.stats.engine) stats.engine = outcome.stats.engine;
        if (outcome.state !== "done") callbacks.onSettled({ ...outcome, stats });
        else if (count <= FOLD) callbacks.onSettled({ state: "done", values: count ? outcome.values : Float64Array.of(initial), stats });
        else current = round({ items: outcome.values }, covers * FOLD);
      }
    });
  };
  current = round(input, 1);
  return { id: current.id, cancel: (reason) => current.cancel(reason) };
}
var named = (type) => type === "bool" ? "a boolean" : type === "num" ? "a number without a type" : type;
var japaneseName = (type) => type === "bool" ? "\u771F\u507D\u5024" : type === "num" ? "\u578B\u3092\u6307\u5B9A\u3057\u306A\u3044\u6570" : ` ${type} `;
function checkCombine({ name, targetId, blockId }, { params, result }) {
  const refuse = (reason, japanese) => new ComputeError("NOT_CONVERTIBLE", `${reason}.`, { targetId, blockId, reason, japanese });
  if (params.length !== 2) {
    throw refuse(
      `To reduce values, ${name} has to take two arguments, the result so far and a value, not ${params.length}`,
      `1\u3064\u306B\u307E\u3068\u3081\u308B\u306B\u306F\u3001${name} \u306E\u5F15\u6570\u306F\u300C\u305D\u308C\u307E\u3067\u306E\u7D50\u679C\u300D\u3068\u300C\u9805\u76EE\u300D\u306E2\u3064\u3067\u306A\u3051\u308C\u3070\u306A\u308A\u307E\u305B\u3093\uFF08\u4ECA\u306F${params.length}\u3064\uFF09`
    );
  }
  const wrong = params.find(({ type }) => type !== result);
  if (wrong) {
    throw refuse(
      `To reduce values, ${name} has to return what it takes, but ${wrong.name} is ${named(wrong.type)} and the result ${named(result)}`,
      `1\u3064\u306B\u307E\u3068\u3081\u308B\u306B\u306F\u3001${name} \u306E\u5F15\u6570\u3068\u623B\u308A\u5024\u306E\u578B\u3092\u305D\u308D\u3048\u3066\u304F\u3060\u3055\u3044\u3002\u5F15\u6570 ${wrong.name} \u306F${japaneseName(wrong.type)}\u3001\u623B\u308A\u5024\u306F${japaneseName(result)}\u3067\u3059`
    );
  }
}
function checkReduction(make, made, combine, combined) {
  checkCombine(combine, combined);
  if (made.result === combined.result) return;
  throw new ComputeError("NOT_CONVERTIBLE", `${make.name} returns ${named(made.result)}, but ${combine.name} takes ${named(combined.result)}.`);
}
function checkBlocks({ name }, program) {
  if ("language" in program) throw new ComputeError("NOT_CONVERTIBLE", `${name} is written by hand for this engine, but reducing works only with blocks.`);
}
function checkCount(source, { params }, bindings, count, gpu) {
  bindings.forEach((binding, index) => {
    const { name, type } = params[index];
    const most = typeof binding === "object" ? Infinity : type === "i32" ? 2 ** 31 : type === "f32" || type === "num" && gpu ? 2 ** 24 + 1 : Infinity;
    if (count > most) {
      throw new ComputeError("LIMIT", `Argument ${name} of ${source.name} cannot count to ${count} as ${named(type)}${type === "num" ? " on WebGPU" : ""}. Give it the type uint32.`);
    }
  });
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
      `${typeof what === "string" ? what : what()} is ${value}. WebGPU works with 32-bit numbers, which hold whole numbers only up to ${LARGEST_WHOLE}.`,
      item === void 0 ? {} : { item }
    );
  };
  args.forEach((value, at) => {
    if (plain((given) => typeof given === "object" && given.arg === at)) check(value, "An argument");
  });
  for (const value of outer) check(value, "A variable");
  if ("items" in input && plain((given) => given === "item")) {
    const { items } = input;
    for (let index = 0; index < items.length; index++) if (!fits(items[index])) check(items[index], () => `Item ${index} (from 0)`, index);
  }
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
    this.startThenCall(args, () => readGiven(args.ITEMS, this.buffers), util, this.target(args));
  }
  startCollect(args, util) {
    this.startThenCall(args, () => readGiven(args.ITEMS, this.buffers), util, { ...this.target(args), collect: true });
  }
  promiseItems(args, util) {
    return this.startPromise(args, () => this.itemsOf(args), util);
  }
  promiseCount(args, util) {
    return this.startPromise(args, () => this.countOf(args), util);
  }
  promiseInto(args, util) {
    return this.startPromise(args, () => readGiven(args.ITEMS, this.buffers), util, this.target(args));
  }
  promiseCollect(args, util) {
    return this.startPromise(args, () => readGiven(args.ITEMS, this.buffers), util, { ...this.target(args), collect: true });
  }
  startSteps(args, util) {
    this.startThenCall(args, () => readGiven(args.ITEMS, this.buffers), util, { ...this.target(args), grid: this.gridOf(args) });
  }
  promiseSteps(args, util) {
    return this.startPromise(args, () => readGiven(args.ITEMS, this.buffers), util, { ...this.target(args), grid: this.gridOf(args) });
  }
  startSettle(args, util) {
    this.startThenCall(args, () => readGiven(args.ITEMS, this.buffers), util, { ...this.target(args), grid: this.settlingGridOf(args) });
  }
  promiseSettle(args, util) {
    return this.startPromise(args, () => readGiven(args.ITEMS, this.buffers), util, { ...this.target(args), grid: this.settlingGridOf(args) });
  }
  startReduce(args, util) {
    this.startThenCall(args, () => readGiven(args.ITEMS, this.buffers), util, { reduce: args });
  }
  promiseReduce(args, util) {
    return this.startPromise(args, () => readGiven(args.ITEMS, this.buffers), util, { reduce: args });
  }
  /** Only a converted function has cells around its own. */
  neighbor() {
    return "";
  }
  gridOf({ TIMES, AROUND, EDGE }) {
    const { Cast } = this.scratch;
    return { times: Cast.toNumber(TIMES), around: Cast.toNumber(AROUND), edge: Cast.toString(EDGE) };
  }
  settlingGridOf(args) {
    const { Cast } = this.scratch;
    return { ...this.gridOf(args), settle: { back: Cast.toString(args.BACK), within: Cast.toNumber(args.WITHIN) } };
  }
  target({ BUFFER: BUFFER2 }) {
    return { buffer: this.scratch.Cast.toString(BUFFER2) };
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
      case "steps":
        return task.steps;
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
    this.attempt(util, () => {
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
      this.failed(util, error);
      return JSON.stringify({ error: this.error });
    }
  }
  /** For the tasks that start from now on. */
  setTimeLimit({ SECONDS }, util) {
    this.attempt(util, () => {
      const seconds = this.scratch.Cast.toNumber(SECONDS);
      if (seconds < 0) throw new ComputeError("INVALID_INPUT", "The time limit must be 0 or more seconds.");
      this.timeoutMs = seconds * 1e3;
    });
  }
  setBuffer({ BUFFER: BUFFER2, NUMBERS, TYPE }, util) {
    this.attempt(util, () => {
      const type = NUMBER_TYPES[this.scratch.Cast.toString(TYPE)] ?? "num";
      const given = this.itemsOf({ ITEMS: NUMBERS });
      const input = readItems(given, { rule: "number", type }, MAX_BUFFER);
      if ("items" in input) this.buffers.set(this.scratch.Cast.toString(BUFFER2), type, input.items, shapeOf(given));
    });
  }
  buffer({ BUFFER: BUFFER2 }) {
    return JSON.stringify({ $buffer: this.scratch.Cast.toString(BUFFER2) });
  }
  /** For the blocks of TurboWarp-Arrays and the tasks of TurboWarp-Parallel. */
  bufferArray({ BUFFER: BUFFER2 }, util) {
    let array = "";
    this.attempt(util, () => {
      array = JSON.stringify(this.buffers.toArray(this.scratch.Cast.toString(BUFFER2), util.target.id));
    });
    return array;
  }
  bufferItem({ BUFFER: BUFFER2, INDEX }) {
    return this.buffers.item(this.scratch.Cast.toString(BUFFER2), this.scratch.Cast.toNumber(INDEX));
  }
  bufferLength({ BUFFER: BUFFER2 }) {
    return this.buffers.length(this.scratch.Cast.toString(BUFFER2));
  }
  replaceItem({ BUFFER: BUFFER2, INDEX, VALUE }, util) {
    this.attempt(util, () => this.buffers.replace(
      this.scratch.Cast.toString(BUFFER2),
      this.scratch.Cast.toNumber(INDEX),
      this.scratch.Cast.toNumber(VALUE)
    ));
  }
  deleteBuffer({ BUFFER: BUFFER2 }) {
    this.buffers.delete(this.scratch.Cast.toString(BUFFER2));
  }
  attempt(util, work) {
    this.error = "";
    try {
      work();
    } catch (error) {
      this.failed(util, error);
    }
  }
  /** In the `try` of Named Functions the error goes there, and is not kept here. */
  failed(util, error) {
    if (catchesErrors(this.runtime, util?.thread)) throw error;
    this.error = describe(error);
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
      this.failed(util, noPort());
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
    const task = { id: ++this.taskCount, targetId, state: "queued", progress: 0, engine: "", ms: 0, steps: "", error: "" };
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
      const work = into2?.reduce ? this.reduction(args, given, targetId, into2.reduce) : this.each(args, given, targetId, into2);
      task.handle = work.submit({
        onStarted: () => {
          task.state = "running";
        },
        onProgress: (done, total) => {
          task.progress = Math.floor(done / total * 100);
        },
        onSettled: (outcome) => {
          task.engine = outcome.stats.engine ?? "";
          task.ms = Math.round(outcome.stats.totalMs * 10) / 10;
          if (outcome.state === "done") task.steps = outcome.steps ?? "";
          finish(outcome.state === "done" ? work.keep(outcome.values) : { state: outcome.state, error: describe(outcome.error) });
        }
      });
    } catch (error) {
      this.error = describe(error);
      queueMicrotask(() => finish({ state: "failed", error: describe(error) }));
    }
  }
  /** A result for each item. */
  each(args, given, targetId, into2) {
    const { request, program, source } = this.request(args, given, targetId, into2 ? MAX_BUFFER : MAX_ITEMS, into2);
    return {
      submit: (callbacks) => this.manager.submit(request, callbacks),
      keep: (values) => this.keep(values, program, source, into2, shapeOf(given))
    };
  }
  reduction(args, given, targetId, { COMBINE, INITIAL }) {
    const engine = readEngine(this.scratch.Cast.toString(args.ENGINE)), gpu = engine === "webgpu";
    const make = this.programFor(args.FUNCTION, engine, targetId), combine = this.programFor(COMBINE, engine, targetId);
    const { program } = make, { program: combined } = combine;
    for (const each of [make, combine]) checkNoNeighbor(each.source, each);
    checkBlocks(make.source, program);
    checkBlocks(combine.source, combined);
    checkReduction(make.source, program, combine.source, combined);
    const { bindings, args: values, itemRule } = bindArguments(make.source, program.params, args.ARGS, "count" in given);
    const taken = combined.params.map(({ name }) => ruleOf(combine.source, name));
    const initial = readValue(INITIAL, { rule: taken[0], type: combined.result }, "The initial value");
    const input = readItems(given, itemRule, "count" in given ? MAX_COUNT : MAX_BUFFER);
    if ("count" in input) checkCount(make.source, program, bindings, input.count, gpu);
    const arrays = this.readArrays([...make.arrays, ...combine.arrays], gpu);
    const made = { outer: make.outer.map((variable) => this.read(variable)), arrays: arrays.slice(0, make.arrays.length) };
    const joined = { outer: combine.outer.map((variable) => this.read(variable)), arrays: arrays.slice(make.arrays.length) };
    if (gpu) {
      checkSinglePrecision(program, input, values, made.outer, bindings);
      checkSinglePrecision(combined, { count: 0 }, [initial], joined.outer, [{ arg: 0 }]);
      const items = "items" in input ? [{ kind: FOLD_KINDS[itemRule.type], numbers: input.items, rows: 0, columns: 0 }] : [];
      checkGpuBytes([...arrays, ...items]);
    }
    const isWhole2 = ({ returns }) => returns?.type === "integer";
    return {
      submit: (callbacks) => submitReduction(this.manager, {
        make: { program, ...made, bindings, args: values, itemType: itemRule.type, whole: isWhole2(make.source) || taken[1] === "integer" },
        combine: { program: combined, ...joined, whole: isWhole2(combine.source) || taken[0] === "integer" },
        initial,
        input,
        engine,
        timeoutMs: this.timeoutMs
      }, callbacks),
      keep: ([value]) => ({ state: "done", result: combined.result === "bool" ? value === 1 : value })
    };
  }
  request(args, given, targetId, max, into2) {
    const engine = readEngine(this.scratch.Cast.toString(args.ENGINE));
    const { source, program: converted, outer: variables, arrays: sources, neighbor } = this.programFor(args.FUNCTION, engine, targetId);
    const collect = into2?.collect;
    let program = converted;
    const grid = into2?.grid && readGrid(into2.grid, shapeOf(given));
    if (!grid) checkNoNeighbor(source, { neighbor });
    if (collect) checkCondition(source, program);
    const { bindings, args: values, itemRule } = bindArguments(source, program.params, args.ARGS, "count" in given);
    if (grid) {
      checkStep(source, program, itemRule);
      program = wholeSteps(program, itemRule);
    }
    const outer = variables.map((variable) => this.read(variable));
    const input = readItems(given, itemRule, max);
    if (engine === "webgpu") checkSinglePrecision(program, input, values, outer, bindings);
    const arrays = this.readArrays(sources, engine === "webgpu");
    if (engine === "webgpu") checkGpuBytes(arrays);
    const reading = arrays.length > 0;
    return {
      request: {
        kernel: { program, bindings, ...collect ? { collect } : {}, ...grid ? { grid: grid.rule } : {}, ...reading ? { arrays: arrays.map(({ kind }) => kind) } : {} },
        input,
        args: values,
        outer,
        ...reading ? { arrays } : {},
        ...grid ? { grid: grid.size } : {},
        engine,
        timeoutMs: this.timeoutMs
      },
      program,
      source
    };
  }
  /** What was written by hand for the engine comes before the blocks. */
  programFor(name, engine, targetId) {
    const source = this.sourceOf(name, targetId);
    const language = engine === "webgpu" ? "wgsl" : "wat";
    const written = engine === "js" ? void 0 : this.implementations.get(implementationKey(source, language));
    if (!written) return this.convert(name, targetId);
    if ("error" in written) throw written.error;
    return { source, program: handwritten(source, language, written.source), outer: [], arrays: [] };
  }
  /** The outcome of a task that is done, in the buffer if there is one. */
  keep(values, program, source, into2, shape) {
    if (into2?.collect) return this.store(into2.buffer, "u32", values, void 0);
    const item = ["num", "f32"].includes(program.result) && source.returns?.type === "integer" ? firstFraction(values) : -1;
    if (item >= 0) {
      return { state: "failed", error: describe(new ComputeError("NUMERIC", `Item ${item} (from 0) gives ${values[item]}, not a whole number.`, { item })) };
    }
    if (!into2) return { state: "done", result: program.result === "bool" ? Array.from(values, (value) => value === 1) : [...values] };
    return this.store(into2.buffer, program.result, values, shape);
  }
  store(name, type, values, shape) {
    try {
      this.buffers.set(name, type, values, shape);
      return { state: "done", result: name };
    } catch (error) {
      return { state: "failed", error: describe(error) };
    }
  }
  callBack(callee, targetId, outcome, task, into2) {
    const port = this.port();
    if (!port || !this.runtime?.getTargetById(targetId)) return;
    const all = {
      result: outcome.state === "done" ? outcome.result : into2 ? "" : [],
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
    for (const { callee, targetId: from, collect, plain, combine } of readUses(originals, extensionConfig.id)) {
      let source;
      try {
        source = this.port()?.resolve(callee, from);
        if (!source) continue;
        const lowered = this.convert(callee, from);
        if (collect) checkCondition(source, lowered.program);
        if (plain) checkNoNeighbor(source, lowered);
        if (combine) checkCombine(source, lowered.program);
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
  /** The arrays as they are now. One that is read under two names is copied once. */
  readArrays(sources, gpu) {
    const copies = /* @__PURE__ */ new Map();
    return sources.map((source) => {
      const { name, variable } = source;
      const value = variable && this.runtime?.getTargetById(variable.targetId)?.lookupVariableById(variable.id)?.value;
      const found = variable ? this.buffers.given(value) : this.buffers.get(name);
      if (!found) throw noBuffer(name);
      const taken = snapshot(source, found, gpu, copies.get(found.numbers));
      copies.set(found.numbers, taken);
      return taken;
    });
  }
  port() {
    return this.runtime?.[FUNCTION_CALLS_PORT2];
  }
  forgetOldTasks() {
    for (const task of this.tasks.values()) {
      if (this.tasks.size <= KEPT_TASKS) return;
      if (task.state !== "queued" && task.state !== "running") this.tasks.delete(task.id);
    }
  }
};
function firstFraction(values) {
  for (let index = 0; index < values.length; index++) if (!Number.isInteger(values[index])) return index;
  return -1;
}
var shapeOf = (given) => "buffer" in given ? given.buffer.shape : void 0;
var implementationKey = ({ blockId }, language) => `${language} ${blockId}`;
function readEngine(value) {
  if (value === "auto" || value === "wasm" || value === "js" || value === "webgpu") return value;
  throw new ComputeError("INVALID_INPUT", `There is no engine ${value}.`);
}
function checkCondition({ name, targetId, blockId }, { result }) {
  if (result === "bool") return;
  const reason = `To collect numbers, ${name} has to return true or false, not a number`;
  throw new ComputeError("NOT_CONVERTIBLE", `${reason}.`, {
    targetId,
    blockId,
    reason,
    japanese: `\u756A\u53F7\u3092\u96C6\u3081\u308B\u306B\u306F\u3001${name} \u306F\u6570\u3067\u306F\u306A\u304F\u3001\u771F\u304B\u507D\u3092\u8FD4\u3055\u306A\u3051\u308C\u3070\u306A\u308A\u307E\u305B\u3093`
  });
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
