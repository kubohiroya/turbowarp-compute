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
    case "read":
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
          I32_CONST,
          size,
          BITS.left,
          I32_ADD,
          ...load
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
var STEPS = /* @__PURE__ */ new Set(["startSteps", "promiseSteps"]);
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

// src/grid-input.ts
var invalid = (message) => new ComputeError("INVALID_INPUT", message);
function readGrid({ times, around, edge }, shape) {
  if (!Number.isInteger(times) || times < 0) throw invalid("The number of steps must be a whole number, 0 or more.");
  if (!Number.isInteger(around) || around < 0 || around > MAX_AROUND) throw invalid(`The cells around must reach 0 to ${MAX_AROUND} cells far.`);
  if (edge !== "wrap" && edge !== "zero") throw invalid(`There is no edge ${edge}.`);
  if (shape?.length !== 2) throw invalid("The cells must be a table: an array with rows and columns, or a buffer made from one.");
  return { rule: { around, edge }, size: { rows: shape[0], columns: shape[1], times } };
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
  const named = (type) => type === "bool" ? "a boolean" : type === "num" ? "a number without a type" : type;
  const japanese = (type) => type === "bool" ? "\u771F\u507D\u5024" : type === "num" ? "\u578B\u3092\u6307\u5B9A\u3057\u306A\u3044\u6570" : ` ${type} `;
  throw new ComputeError("NOT_CONVERTIBLE", `${name} takes a cell that is ${named(item.type)} but returns ${named(program.result)}, which cannot be the cell of the next step.`, {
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
      values: new Float64Array(request.kernel.collect ? 0 : total),
      found: /* @__PURE__ */ new Map(),
      waiting: ranges(total, lane === "gpu" || request.grid ? 1 : this.size.cpu * RANGES_PER_WORKER),
      size: lane === "gpu" && !request.grid ? GPU_RANGE : Infinity,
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
    const { kernel, engine, input, args, outer = [], arrays, grid } = task.request;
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
      const sent = slot.arrays.has(task.id);
      if (arrays) slot.arrays.add(task.id);
      const response = await Promise.race([failed, slot.api.run({
        id: task.kernelId,
        ...known ? {} : { prepare: { kernel, engine } },
        ...arrays ? { task: task.id, ...sent ? {} : { arrays } } : {},
        ...limit2 && task.lane === "gpu" ? { limitMs: Math.max(1, limit2 - (this.now() - task.started)) } : {},
        ...grid ? { grid } : {},
        range: { start, count, args, outer, ..."items" in input ? { items: input.items.slice(start, start + count) } : {} }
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
    else task.values.set(response.values, start);
    task.done += count;
    if (task.lane === "gpu") task.size = nextSize(count, response.ms);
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
      ...task.engine ? { engine: task.engine } : {}
    };
    const outcome = !error ? { state: "done", values: task.request.kernel.collect ? join(task.found) : task.values, stats } : { state: error.code === "CANCELLED" ? "cancelled" : "failed", error, stats };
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
function nextSize(count, ms) {
  return Math.min(GPU_LARGEST, Math.max(GPU_RANGE, paced(count, ms)));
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
var worker_source_default = '"use strict";(()=>{var tr=Symbol("Comlink.proxy"),Zr=Symbol("Comlink.endpoint"),Ve=Symbol("Comlink.releaseProxy"),bt=Symbol("Comlink.finalizer"),je=Symbol("Comlink.thrown"),rr=e=>typeof e=="object"&&e!==null||typeof e=="function",Jr={canHandle:e=>rr(e)&&e[tr],serialize(e){let{port1:t,port2:r}=new MessageChannel;return He(e,t),[r,[r]]},deserialize(e){return e.start(),rn(e)}},Qr={canHandle:e=>rr(e)&&je in e,serialize({value:e}){let t;return e instanceof Error?t={isError:!0,value:{message:e.message,name:e.name,stack:e.stack}}:t={isError:!1,value:e},[t,[]]},deserialize(e){throw e.isError?Object.assign(new Error(e.value.message),e.value):e.value}},nr=new Map([["proxy",Jr],["throw",Qr]]);function en(e,t){for(let r of e)if(t===r||r==="*"||r instanceof RegExp&&r.test(t))return!0;return!1}function He(e,t=globalThis,r=["*"]){t.addEventListener("message",function o(i){if(!i||!i.data)return;if(!en(r,i.origin)){console.warn(`Invalid origin \'${i.origin}\' for comlink proxy`);return}let{id:a,type:n,path:u}=Object.assign({path:[]},i.data),s=(i.data.argumentList||[]).map(pe),c;try{let m=u.slice(0,-1).reduce((b,l)=>b[l],e),y=u.reduce((b,l)=>b[l],e);switch(n){case"GET":c=y;break;case"SET":m[u.slice(-1)[0]]=pe(i.data.value),c=!0;break;case"APPLY":c=y.apply(m,s);break;case"CONSTRUCT":{let b=new y(...s);c=an(b)}break;case"ENDPOINT":{let{port1:b,port2:l}=new MessageChannel;He(e,l),c=Ye(b,[b])}break;case"RELEASE":c=void 0;break;default:return}}catch(m){c={value:m,[je]:0}}Promise.resolve(c).catch(m=>({value:m,[je]:0})).then(m=>{let[y,b]=Ke(m);t.postMessage(Object.assign(Object.assign({},y),{id:a}),b),n==="RELEASE"&&(t.removeEventListener("message",o),or(t),bt in e&&typeof e[bt]=="function"&&e[bt]())}).catch(m=>{let[y,b]=Ke({value:new TypeError("Unserializable return value"),[je]:0});t.postMessage(Object.assign(Object.assign({},y),{id:a}),b)})}),t.start&&t.start()}function tn(e){return e.constructor.name==="MessagePort"}function or(e){tn(e)&&e.close()}function rn(e,t){let r=new Map;return e.addEventListener("message",function(i){let{data:a}=i;if(!a||!a.id)return;let n=r.get(a.id);if(n)try{n(a)}finally{r.delete(a.id)}}),ht(e,r,[],t)}function ze(e){if(e)throw new Error("Proxy has been released and is not useable")}function sr(e){return ge(e,new Map,{type:"RELEASE"}).then(()=>{or(e)})}var De=new WeakMap,qe="FinalizationRegistry"in globalThis&&new FinalizationRegistry(e=>{let t=(De.get(e)||0)-1;De.set(e,t),t===0&&sr(e)});function nn(e,t){let r=(De.get(t)||0)+1;De.set(t,r),qe&&qe.register(e,t,e)}function on(e){qe&&qe.unregister(e)}function ht(e,t,r=[],o=function(){}){let i=!1,a=new Proxy(o,{get(n,u){if(ze(i),u===Ve)return()=>{on(a),sr(e),t.clear(),i=!0};if(u==="then"){if(r.length===0)return{then:()=>a};let s=ge(e,t,{type:"GET",path:r.map(c=>c.toString())}).then(pe);return s.then.bind(s)}return ht(e,t,[...r,u])},set(n,u,s){ze(i);let[c,m]=Ke(s);return ge(e,t,{type:"SET",path:[...r,u].map(y=>y.toString()),value:c},m).then(pe)},apply(n,u,s){ze(i);let c=r[r.length-1];if(c===Zr)return ge(e,t,{type:"ENDPOINT"}).then(pe);if(c==="bind")return ht(e,t,r.slice(0,-1));let[m,y]=er(s);return ge(e,t,{type:"APPLY",path:r.map(b=>b.toString()),argumentList:m},y).then(pe)},construct(n,u){ze(i);let[s,c]=er(u);return ge(e,t,{type:"CONSTRUCT",path:r.map(m=>m.toString()),argumentList:s},c).then(pe)}});return nn(a,e),a}function sn(e){return Array.prototype.concat.apply([],e)}function er(e){let t=e.map(Ke);return[t.map(r=>r[0]),sn(t.map(r=>r[1]))]}var ir=new WeakMap;function Ye(e,t){return ir.set(e,t),e}function an(e){return Object.assign(e,{[tr]:!0})}function Ke(e){for(let[t,r]of nr)if(r.canHandle(e)){let[o,i]=r.serialize(e);return[{type:"HANDLER",name:t,value:o},i]}return[{type:"RAW",value:e},ir.get(e)||[]]}function pe(e){switch(e.type){case"HANDLER":return nr.get(e.name).deserialize(e.value);case"RAW":return e.value}}function ge(e,t,r,o){return new Promise(i=>{let a=un();t.set(a,i),e.start&&e.start(),e.postMessage(Object.assign({id:a},r),o)})}function un(){return new Array(4).fill(0).map(()=>Math.floor(Math.random()*Number.MAX_SAFE_INTEGER).toString(16)).join("-")}function ar(e,t){let r=new Uint32Array(e.length),o=0;for(let i=0;i<e.length;i++)e[i]&&(r[o++]=t+i);return r.slice(0,o)}var k=e=>e==="i32"||e==="u32";var oe=e=>"language"in e;function M(e){switch(e.op){case"param":case"local":case"call":case"convert":case"bits":return e.type;case"true":case"false":case"lt":case"gt":case"equals":case"and":case"or":case"not":return"bool";case"outer":case"read":case"size":case"neighbor":return"num";case"checked":return M(e.value);default:return e.type??"num"}}var ve=class extends Error{constructor(r,o,i={}){super(o);this.code=r;this.place=i;this.name="ComputeError"}};var xe={i32:127,i64:126,f32:125,f64:124},_t={num:"f64",f32:"f32",i32:"i32",u32:"i32",bool:"i32"},we=(e,t)=>`(${e.join(", ")}) -> ${t||"nothing"}`,j=e=>e!==void 0&&"items"in e;function E(e,t){return new ve("COMPILE",t===void 0?e:`Line ${t}: ${e}`,t===void 0?{}:{line:t})}var Xe=new Map;function Ie(e,t,r){r.split(" ").forEach((o,i)=>Xe.set(t+o,[e+i]))}for(let[e,t,r]of[["i32",69,103],["i64",80,121]])Ie(t,`${e}.`,"eqz eq ne lt_s lt_u gt_s gt_u le_s le_u ge_s ge_u"),Ie(r,`${e}.`,"clz ctz popcnt add sub mul div_s div_u rem_s rem_u and or xor shl shr_s shr_u rotl rotr");for(let[e,t,r]of[["f32",91,139],["f64",97,153]])Ie(t,`${e}.`,"eq ne lt gt le ge"),Ie(r,`${e}.`,"abs neg ceil floor trunc nearest sqrt add sub mul div min max copysign");Ie(167,"","i32.wrap_i64 i32.trunc_f32_s i32.trunc_f32_u i32.trunc_f64_s i32.trunc_f64_u i64.extend_i32_s i64.extend_i32_u i64.trunc_f32_s i64.trunc_f32_u i64.trunc_f64_s i64.trunc_f64_u f32.convert_i32_s f32.convert_i32_u f32.convert_i64_s f32.convert_i64_u f32.demote_f64 f64.convert_i32_s f64.convert_i32_u f64.convert_i64_s f64.convert_i64_u f64.promote_f32 i32.reinterpret_f32 i64.reinterpret_f64 f32.reinterpret_i32 f64.reinterpret_i64 i32.extend8_s i32.extend16_s i64.extend8_s i64.extend16_s i64.extend32_s");["i32","i64"].forEach((e,t)=>["f32_s","f32_u","f64_s","f64_u"].forEach((r,o)=>Xe.set(`${e}.trunc_sat_${r}`,[252,t*4+o])));for(let[e,t]of[["unreachable",0],["nop",1],["return",15],["drop",26],["select",27]])Xe.set(e,[t]);var ur={br:12,br_if:13,call:16,"local.get":32,"local.set":33,"local.tee":34},gt={block:2,loop:3,if:4},cr=5,cn=11,ln=64,fn=14,mn=500;function lr(e){let t=pn(e),[r]=t;t.length===1&&j(r)&&C(r.items[0])==="module"&&(t=r.items.slice(1));let o=t.map(a=>{if(!j(a)||C(a.items[0])!=="func"){let n=j(a)?C(a.items[0])??"(":a.text;throw E(`Only (func \\u2026) can stand here, not ${n}.`,a.line)}return dn(a)}),i=mr(o.map(({made:a})=>a),"function");for(let{made:a,body:n,locals:u}of o)new wt(a,u,i).run(n);return o.map(({made:a})=>a)}function pn(e){let t=[],r=[],o=1,i=/\\(;|;;[^\\n]*|[()]|"(?:[^"\\\\\\n]|\\\\.)*"|\\n|[^\\S\\n]+|[^\\s()";]+|./gu;for(let n=i.exec(e);n;n=i.exec(e)){let[u]=n;if(u===`\n`)o++;else if(u==="(;"){let s=o,c=1;for(;c>0;){let m=/\\(;|;\\)|\\n/gu;m.lastIndex=i.lastIndex;let y=m.exec(e);if(!y)throw E("This comment has no end.",s);y[0]===`\n`?o++:c+=y[0]==="(;"?1:-1,i.lastIndex=m.lastIndex}}else if(u==="("){let s={items:[],line:o};if((r.at(-1)?.items??t).push(s),r.push(s),r.length>mn)throw E("The brackets are nested too deeply.",o)}else if(u===")"){if(!r.pop())throw E("This ) has no (.",o)}else/^(?:\\s|;;)/u.test(u)||(r.at(-1)?.items??t).push({text:u,line:o})}let a=r.at(-1);if(a)throw E("This ( has no ).",a.line);return t}var C=e=>e&&"text"in e?e.text:void 0;function fr(e){let t=C(e);if(t!==void 0&&Object.hasOwn(xe,t))return t;throw E(`A type must be i32, i64, f32 or f64, not ${t??"("}.`,e.line)}function mr(e,t){let r=new Map;return e.forEach(({name:o,line:i},a)=>{if(o!==void 0){if(r.has(o))throw E(`There are two of the ${t} ${o}.`,i);r.set(o,a)}}),r}function dn({items:e,line:t}){let r=e.slice(1),o={name:void 0,line:t,params:[],results:[],locals:[],code:[],lines:[]};C(r[0])?.startsWith("$")&&(o.name=C(r.shift()));let i=[],a=["export","param","result","local"],n=0;for(;j(r[0]);r.shift()){let[u,...s]=r[0].items,c=a.indexOf(C(u)??"");if(c<0)break;if(c<n)throw E(`(${a[c]} \\u2026) must come before (${a[n]} \\u2026).`,r[0].line);if(n=c,c===0)continue;let m=c!==2&&C(s[0])?.startsWith("$")?C(s.shift()):void 0;if(m!==void 0&&s.length!==1)throw E(`${m} needs one type.`,r[0].line);let y=s.map(fr);(c===1?o.params:c===2?o.results:o.locals).push(...y),c!==2&&i.push(...y.map(()=>({name:m,line:r[0].line})))}return{made:o,body:r,locals:mr(i,"local variable")}}var wt=class{constructor(t,r,o){this.made=t;this.locals=r;this.functions=o;this.labels=[];this.items=[];this.at=0}run(t){this.sequence(t,this.made.line)}emit(t,...r){this.made.lines.push({at:this.made.code.length,line:t});for(let o of r)this.made.code.push(o)}sequence(t,r){let o=[this.items,this.at];[this.items,this.at]=[t,0];let i=[];for(;this.at<t.length;){let n=t[this.at++];if(j(n)){this.folded(n);continue}let{text:u}=n;if(Object.hasOwn(gt,u))this.begin(n),i.push({line:n.line,canElse:u==="if"});else if(u==="else"||u==="end"){let s=i.at(-1);if(!s||u==="else"&&!s.canElse)throw E(`This ${u} belongs to no block.`,n.line);if(C(t[this.at])?.startsWith("$")&&C(t[this.at++])!==this.labels.at(-1))throw E(`This ${u} names another block.`,n.line);u==="else"?(s.canElse=!1,this.emit(n.line,cr)):(i.pop(),this.finish(n.line))}else this.plain(n,[])}let a=i.at(-1);if(a)throw E("This block has no end.",a.line??r);[this.items,this.at]=o}begin(t){this.labels.push(C(this.items[this.at])?.startsWith("$")?C(this.items[this.at++]):void 0);let r=ln,o=this.items[this.at];if(j(o)&&C(o.items[0])==="result"){if(o.items.length!==2)throw E("A block has one result at most.",o.line);r=xe[fr(o.items[1])],this.at++}this.emit(t.line,gt[t.text],r)}finish(t){this.labels.pop(),this.emit(t,cn)}folded(t){let[r,...o]=t.items;if(!r||j(r))throw E("An instruction must stand after (.",t.line);if(!Object.hasOwn(gt,r.text)){let a=o.filter(j),n=o.findIndex(j);if(n>=0&&o.slice(n).some(u=>!j(u)))throw E(`What ${r.text} works on must be in brackets.`,t.line);this.plain(r,a,o.filter(u=>!j(u)));return}let i=[this.items,this.at];if([this.items,this.at]=[o,0],r.text!=="if")this.begin(r),this.sequence(o.slice(this.at),t.line);else{let a=(m,y)=>j(m)&&C(m.items[0])===y,n=o.findIndex(m=>a(m,"then"));if(n<0)throw E("This if has no (then \\u2026).",t.line);let u=C(o[0])?.startsWith("$")?1:0,s=u+(o[u]&&a(o[u],"result")?1:0);this.sequence(o.slice(s,n),t.line),this.begin(r);let c=o[n+1];if(o.length>n+2||c&&!a(c,"else"))throw E("After (then \\u2026) there can only be one (else \\u2026).",t.line);this.sequence(o[n].items.slice(1),t.line),c&&(this.emit(c.line,cr),this.sequence(c.items.slice(1),c.line))}this.finish(t.line),[this.items,this.at]=i}plain({text:t,line:r},o,i){let a=()=>{let s=i?i.shift():this.items[this.at++];if(!s||j(s))throw E(`Something is missing after ${t}.`,r);return s},n,u=Xe.get(t);if(u)n=u;else if(Object.hasOwn(ur,t))n=[ur[t],...xt(this.index(t,a()))];else if(t==="br_table"){let s=m=>/^(?:\\$|\\d)/u.test(C(m)??""),c=[this.index("br",a())];for(;s(i?i[0]:this.items[this.at]);)c.push(this.index("br",a()));n=[fn,...xt(c.length-1),...c.flatMap(xt)]}else if(/^[if](?:32|64)\\.const$/u.test(t))n=yn(t.slice(0,3),a());else throw E(`${t} cannot be used here.`,r);if(i?.length)throw E(`${i[0].text} cannot stand after ${t}.`,r);for(let s of o)this.folded(s);this.emit(r,...n)}index(t,{text:r,line:o}){if(/^\\d+$/u.test(r))return Number(r)>>>0;let i=t==="call"?this.functions.get(r):t.startsWith("local")?this.locals.get(r):this.labels.includes(r)?this.labels.length-1-this.labels.lastIndexOf(r):void 0;if(i===void 0)throw E(`There is no ${r} here.`,o);return i}};function yn(e,{text:t,line:r}){let o=t.replace(/(?<=[\\da-f])_(?=[\\da-f])/giu,""),i=()=>E(`${t} is not a number of the type ${e}.`,r);if(e==="i32"||e==="i64"){let c=/^([+-]?)(\\d+|0x[\\da-f]+)$/iu.exec(o);if(!c)throw i();let m=e==="i32"?32:64,y=BigInt(c[2])*(c[1]==="-"?-1n:1n);if(y<-(1n<<BigInt(m-1))||y>=1n<<BigInt(m))throw i();return[e==="i32"?65:66,...bn(BigInt.asIntN(m,y))]}let a=/^([+-]?)(inf|nan)$/u.exec(o);if(!a&&!/^[+-]?(?:\\d+\\.?\\d*(?:e[+-]?\\d+)?|0x[\\da-f]+)$/iu.test(o))throw i();let n=a?a[2]==="inf"?1/0:NaN:Number(o.replace(/^[+-]/u,"")),u=o.startsWith("-")?-n:n,s=e==="f32"?new Uint8Array(Float32Array.of(u).buffer):new Uint8Array(Float64Array.of(u).buffer);if(!a&&!Number.isFinite(e==="f32"?Math.fround(u):u))throw i();return[e==="f32"?67:68,...s]}function xt(e){let t=[];do{let r=e&127;e>>>=7,t.push(e?r|128:r)}while(e);return t}function bn(e){let t=[];for(;;){let r=Number(e&127n);if(e>>=7n,e===(r&64?-1n:0n))return[...t,r];t.push(r|128)}}var dr={num:"f32",f32:"f32",i32:"i32",u32:"u32",bool:"bool"},pr="compute_";function yr(e){let t=hn(e),r=s=>t[s]?.text;t.forEach(({text:s,line:c},m)=>{if(s==="@")throw E("Attributes (@\\u2026) cannot be used here.",c);if(["enable","requires","diagnostic","override"].includes(s))throw E(`${s} cannot be used here.`,c);if(s.startsWith(pr))throw E(`Names cannot begin with ${pr}.`,c);if(s==="var"&&r(m+1)==="<"&&!["private","function"].includes(r(m+2)??""))throw E(`Memory of the kind ${r(m+2)} cannot be used here.`,c)});let o=t.findIndex(({text:s},c)=>s==="fn"&&r(c+1)==="kernel");if(o<0)throw E("There is no fn kernel.");let i=t.findIndex(({text:s},c)=>c>o&&s==="{");if(i<0)throw E("This fn has no {.",t[o].line);let a=t.findIndex(({text:s},c)=>c>o&&s===")"),n=(s,c)=>t.slice(s,c).map(m=>m.text);return{params:n(o+3,a).join(" ").split(",").map(s=>s.split(":")[1]?.trim()??"").filter(Boolean),result:r(a+1)==="->"?n(a+2,i).join(""):""}}function hn(e){let t=[],r=1,o=/\\/\\*|\\/\\/[^\\n]*|\\n|[^\\S\\n]+|[\\p{L}_][\\p{L}\\p{N}_]*|[\\d.][\\w.]*|->|./gu;for(let i=o.exec(e);i;i=o.exec(e)){let[a]=i;if(a===`\n`)r++;else if(a==="/*"){let n=r;for(let u=1;u>0;){let s=/\\/\\*|\\*\\/|\\n/gu;s.lastIndex=o.lastIndex;let c=s.exec(e);if(!c)throw E("This comment has no end.",n);c[0]===`\n`?r++:u+=c[0]==="/*"?1:-1,o.lastIndex=s.lastIndex}}else/^(?:\\s|\\/\\/)/u.test(a)||t.push({text:a,line:r})}return t}var de=64,Se=64,_e=256,gn=`\nstruct compute_Span { start: u32, count: u32 }\n@group(0) @binding(0) var<uniform> compute_span: compute_Span;\n@group(0) @binding(1) var<storage, read> compute_args: array<u32>;\n@group(0) @binding(2) var<storage, read> compute_items: array<u32>;\n@group(0) @binding(3) var<storage, read_write> compute_results: array<u32>;\n@group(0) @binding(4) var<storage, read_write> compute_fault: atomic<u32>;\n@group(0) @binding(5) var<storage, read> compute_data: array<u32>;\nvar<private> compute_failed: bool;\nvar<private> compute_outside: bool;\nfn compute_stop() { compute_failed = true; }\n`,gr=`\nfn ok(x: f32) -> f32 { if ((bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u) { compute_stop(); } return x; }\nfn whole(x: f32) -> f32 { if (floor(ok(x)) != x) { compute_stop(); } return x; }\n// A constant that went through a function is no constant any more, so sums of them are not worked out early.\nfn k(x: f32) -> f32 { return x; }\nfn ki(x: i32) -> i32 { return x; }\nfn ku(x: u32) -> u32 { return x; }\nfn lt(a: f32, b: f32) -> bool { return ok(a) < ok(b); }\nfn gt(a: f32, b: f32) -> bool { return ok(a) > ok(b); }\nfn equals(a: f32, b: f32) -> bool { return ok(a) == ok(b); }\n// A quotient may be a little off, which matters before rounding down. If a whole one fits, it is the right one.\nfn divide(a: f32, b: f32) -> f32 {\n  if (ok(b) == 0f) { compute_stop(); return 0f; }\n  let q = a / b;\n  let near = round(q);\n  return select(q, near, near * b == a);\n}\nfn modulo(a: f32, b: f32) -> f32 {\n  var rest = ok(a) - b * floor(divide(a, b));\n  if (b > 0f) {\n    if (rest < 0f) { rest += b; }\n    if (rest >= b) { rest -= b; }\n  } else {\n    if (rest > 0f) { rest += b; }\n    if (rest <= b) { rest -= b; }\n  }\n  return rest;\n}\nfn moduloi(a: i32, b: i32) -> i32 {\n  if (b == 0) { compute_stop(); return 0; }\n  let rest = a % b;\n  return select(rest, rest + b, rest != 0 && (rest ^ b) < 0);\n}\nfn modulou(a: u32, b: u32) -> u32 { if (b == 0u) { compute_stop(); return 0u; } return a % b; }\n// Cuts off the fraction and wraps around. A number this large is a multiple of 256, so nothing is rounded.\nfn integer(x: f32) -> i32 {\n  let cut = trunc(ok(x));\n  if (abs(cut) < 2147483648f) { return i32(cut); }\n  return bitcast<i32>(u32(cut - floor(cut * 2.3283064365386963e-10f) * 4294967296f));\n}\nfn halves(x: f32) -> f32 { let low = floor(ok(x)); return select(low, low + 1f, x - low >= 0.5f); }\nfn root(x: f32) -> f32 { if (ok(x) < 0f) { compute_stop(); return 0f; } return sqrt(x); }\nfn ln(x: f32) -> f32 { if (ok(x) <= 0f) { compute_stop(); return 0f; } return log(x); }\n// Sine of x degrees and some quarter turns, exact at every quarter.\nfn wave(x: f32, quarters: f32) -> f32 {\n  let q = round(ok(x) / 90f);\n  let rest = (x - q * 90f) * 0.017453292f;\n  let turn = q + quarters - 4f * floor((q + quarters) * 0.25f);\n  let size = select(sin(rest), cos(rest), turn == 1f || turn == 3f);\n  return select(size, -size, turn >= 2f);\n}\nfn unit(x: f32) -> f32 { if (abs(ok(x)) > 1f) { compute_stop(); return 0f; } return x; }\n`,br=["start","length","rows","columns"],xn={f64:e=>`bitcast<f32>(${e(0)})`,f32:e=>`bitcast<f32>(${e(0)})`,i32:e=>`f32(bitcast<i32>(${e(0)}))`,u32:e=>`f32(${e(0)})`,i16:e=>`f32(extractBits(bitcast<i32>(${e(1)}), (at & 1u) * 16u, 16u))`,u16:e=>`f32(extractBits(${e(1)}, (at & 1u) * 16u, 16u))`,i8:e=>`f32(extractBits(bitcast<i32>(${e(2)}), (at & 3u) * 8u, 8u))`,u8:e=>`f32(extractBits(${e(2)}, (at & 3u) * 8u, 8u))`};function xr(e,t){return e.length?`\nfn place(x: f32, size: u32) -> u32 {\n  if ((bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u || x < 0f || x >= f32(size) || floor(x) != x) {\n    if (!compute_failed) { compute_outside = true; }\n    compute_stop();\n    return 0u;\n  }\n  return u32(x);\n}\n${e.map((r,o)=>`${br.map((i,a)=>`fn ${i}${o}() -> u32 { return compute_args[${t+o*br.length+a}]; }`).join(`\n`)}\nfn read${o}(at: u32) -> f32 { return ${xn[r](i=>`compute_data[start${o}() + (at >> ${i}u)]`)}; }`).join(`\n`)}`:""}var wn={abs:e=>`abs(${e})`,floor:e=>`floor(ok(${e}))`,ceiling:e=>`ceil(ok(${e}))`,round:e=>`halves(${e})`,sqrt:e=>`root(${e})`,sin:e=>`wave(${e}, 0f)`,cos:e=>`wave(${e}, 1f)`,tan:e=>`divide(wave(${e}, 0f), wave(${e}, 1f))`,asin:e=>`(asin(unit(${e})) * 57.29578f)`,acos:e=>`(acos(unit(${e})) * 57.29578f)`,atan:e=>`(atan(ok(${e})) * 57.29578f)`,ln:e=>`ln(${e})`,log:e=>`(ln(${e}) * 0.4342945f)`,"e ^":e=>`ok(exp(ok(${e})))`,"10 ^":e=>`ok(pow(10f, ok(${e})))`},_n={lt:"<",gt:">",equals:"=="},An={and:"&",or:"|",xor:"^"},En={add:"+",subtract:"-",multiply:"*"},hr="if (compute_failed) { break; }",L=e=>dr[e],$n=e=>`${L(e)}()`;function wr({program:e,bindings:t,arrays:r=[]}){let o=t.map((a,n)=>{let u=e.params[n].type;if(a==="index")return`${L(u)}(compute_span.start + id.x)`;let s=a==="item"?"compute_items[id.x]":`compute_args[${a.arg}]`;return u==="bool"?`(${s} != 0u)`:`bitcast<${L(u)}>(${s})`}),i=t.filter(a=>typeof a=="object").length;return`${oe(e)?Rn(e):`${gr}${xr(r,i+e.outer)}\n${e.functions.map((a,n)=>Ze(`f${n}`,a,i)).join(`\n`)}\n${Ze("kernel",e,i)}`}\n${gn}\n@compute @workgroup_size(${de})\nfn compute_main(@builtin(global_invocation_id) id: vec3<u32>) {\n  if (id.x >= compute_span.count) { return; }\n  let result = kernel(${o.join(", ")});\n  let bits = ${e.result==="bool"?"u32(result)":"bitcast<u32>(result)"};\n  compute_results[id.x] = bits;${L(e.result)==="f32"?`\n  if ((bits & 0x7f800000u) == 0x7f800000u) { compute_stop(); }`:""}\n  if (compute_failed) { atomicMin(&compute_fault, id.x * 2u + select(1u, 0u, compute_outside)); }\n}\n`}function _r({program:e,bindings:t,arrays:r=[],grid:o}){let{around:i,edge:a}=o,n=de,u=2**Math.ceil(Math.log2(2*i+1)),s=e.params[t.indexOf("item")].type,c=(l,p)=>p==="bool"?`(${l} != 0u)`:`bitcast<${L(p)}>(${l})`,m=t.map((l,p)=>{let{type:g}=e.params[p];return l==="index"?`${L(g)}(cell)`:c(l==="item"?`compute_ring[y & ${u-1}][l + ${i}]`:`compute_args[${l.arg}]`,g)}),y=t.filter(l=>typeof l=="object").length,b=k(s)?`let value = ${c("bits",s)};\n  if (value > ${s==="i32"?"16777216 || value < -16777216":"16777216u"}) { compute_stop(); }\n  return f32(value);`:s==="bool"?"return f32(bits);":"return bitcast<f32>(bits);";return`${gr}${xr(r,y+e.outer)}\nstruct compute_Step { first: u32, slot: u32, rows: i32, columns: i32 }\n@group(0) @binding(0) var<uniform> compute_step: compute_Step;\n@group(0) @binding(1) var<storage, read> compute_args: array<u32>;\n@group(0) @binding(2) var<storage, read> compute_cells: array<u32>;\n@group(0) @binding(3) var<storage, read_write> compute_results: array<u32>;\n@group(0) @binding(4) var<storage, read_write> compute_fault: array<atomic<u32>, ${_e}>;\n@group(0) @binding(5) var<storage, read> compute_data: array<u32>;\nvar<private> compute_failed: bool;\nvar<private> compute_outside: bool;\nvar<private> compute_y: i32;\nvar<private> compute_l: i32;\nvar<workgroup> compute_ring: array<array<u32, ${n+2*i}>, ${u}>;\nfn compute_stop() { compute_failed = true; }\nfn compute_far(x: f32) -> bool { return (bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u || abs(x) > ${i}f || floor(x) != x; }\nfn neighbor(right: f32, down: f32) -> f32 {\n  if (compute_far(right) || compute_far(down)) {\n    if (!compute_failed) { compute_outside = true; }\n    compute_stop();\n    return 0f;\n  }\n  let bits = compute_ring[(compute_y + i32(down)) & ${u-1}][compute_l + ${i} + i32(right)];\n  ${b}\n}\nfn compute_load(y: i32, x: i32) -> u32 {\n  let rows = compute_step.rows;\n  let columns = compute_step.columns;\n  ${a==="wrap"?"return compute_cells[((y % rows + rows) % rows) * columns + (x % columns + columns) % columns];":`if (y < 0 || y >= rows || x < 0 || x >= columns) { return 0u; }\n  return compute_cells[y * columns + x];`}\n}\nfn compute_fill(y: i32, left: i32, l: i32) {\n  compute_ring[y & ${u-1}][l] = compute_load(y, left + l);\n  if (l < ${2*i}) { compute_ring[y & ${u-1}][l + ${n}] = compute_load(y, left + l + ${n}); }\n}\n${e.functions.map((l,p)=>Ze(`f${p}`,l,y)).join(`\n`)}\n${Ze("kernel",e,y)}\n@compute @workgroup_size(${n})\nfn compute_main(@builtin(workgroup_id) group: vec3<u32>, @builtin(local_invocation_index) local: u32) {\n  let l = i32(local);\n  let rows = compute_step.rows;\n  let columns = compute_step.columns;\n  let across = (columns + ${n-1}) / ${n};\n  let tile = i32(compute_step.first + group.x);\n  let x = tile % across * ${n} + l;\n  let left = tile % across * ${n} - ${i};\n  let top = tile / across * ${Se};\n  for (var y = top - ${i}; y < top + ${i}; y++) { compute_fill(y, left, l); }\n  for (var y = top; y < min(top + ${Se}, rows); y++) {\n    compute_fill(y + ${i}, left, l);\n    workgroupBarrier();\n    if (x < columns) {\n      let cell = y * columns + x;\n      compute_y = y;\n      compute_l = l;\n      let result = kernel(${m.join(", ")});\n      let bits = ${e.result==="bool"?"u32(result)":"bitcast<u32>(result)"};\n      compute_results[cell] = bits;${L(e.result)==="f32"?`\n      if ((bits & 0x7f800000u) == 0x7f800000u) { compute_stop(); }`:""}\n      // Later cells of this invocation have larger numbers, so the first one that failed is kept.\n      if (compute_failed) { atomicMin(&compute_fault[compute_step.slot], u32(cell) * 2u + select(1u, 0u, compute_outside)); }\n    }\n    workgroupBarrier();\n  }\n}\n`}function Rn({source:e,params:t,result:r}){let o=yr(e),i=we(o.params,o.result),a=we(t.map(({type:n})=>L(n)),L(r));if(i!==a)throw E(`kernel is ${i}, but the definition of the function needs ${a}.`);return e}function Ze(e,{params:t,locals:r,result:o,body:i},a){let n=0,u=l=>["num","f32"].includes(M(l))?`ok(${s(l)})`:s(l);function s(l){switch(l.op){case"const":return k(M(l))?`${l.type==="i32"?"ki(i32":"ku(u32"}(${l.value}))`:`k(${Tn(l.value)})`;case"true":case"false":return l.op;case"param":return`p${l.index}`;case"local":return`v${l.index}`;case"outer":return`bitcast<f32>(compute_args[${a+l.index}])`;case"size":return`f32(${l.what}${l.array}())`;case"read":{let{array:p,at:[g,w],channel:A}=l;if(!w)return`read${p}(place(${s(g)}, length${p}()))`;let $=`place(${s(g)}, rows${p}()) * columns${p}() + place(${s(w)}, columns${p}())`;return`read${p}(${A===void 0?$:`(${$}) * 4u + ${A}u`})`}case"neighbor":return`neighbor(${s(l.right)}, ${s(l.down)})`;case"number":return`${L(M(l))}(${s(l.value)})`;case"convert":return c(l.value,l.type);case"bits":return m(l);case"checked":return`${l.whole?"whole":"ok"}(${s(l.value)})`;case"call":return`f${l.index}(${l.args.map(s).join(", ")})`;case"not":return`!(${s(l.value)})`;case"and":return`(${s(l.left)} & ${s(l.right)})`;case"or":return`(${s(l.left)} | ${s(l.right)})`;case"add":case"subtract":case"multiply":return`(${s(l.left)} ${En[l.op]} ${s(l.right)})`;case"divide":return`divide(${s(l.left)}, ${s(l.right)})`;case"mod":return`modulo${M(l)==="i32"?"i":M(l)==="u32"?"u":""}(${s(l.left)}, ${s(l.right)})`;case"math":return k(M(l))?`abs(${s(l.value)})`:wn[l.name](s(l.value));case"lt":case"gt":case"equals":return k(M(l.left))?`(${s(l.left)} ${_n[l.op]} ${s(l.right)})`:`${l.op}(${s(l.left)}, ${s(l.right)})`}}function c(l,p){let g=M(l),w=s(l);return L(g)===L(p)?w:p==="num"||p==="f32"?`f32(${w})`:k(g)?`bitcast<${p}>(${w})`:p==="i32"?`integer(${w})`:`bitcast<u32>(integer(${w}))`}function m({name:l,type:p,left:g,right:w}){if(l==="left"||l==="right"){let A=p==="i32"?`bitcast<u32>(${s(w)})`:s(w);return`(${s(g)} ${l==="left"?"<<":">>"} (${A} & 31u))`}return`(${s(g)} ${An[l]} ${s(w)})`}let y=l=>l.map(b).join(`\n`);function b(l){switch(l.op){case"set":return`v${l.index} = ${s(l.value)};`;case"if":return`if (${s(l.condition)}) {\n${y(l.then)}\n} else {\n${y(l.otherwise)}\n}`;case"until":return`loop {\nif (${s(l.condition)}) { break; }\n${hr}\n${y(l.body)}\n}`;case"repeat":{let p=`r${n++}`;return`var ${p} = u32(max(0f, halves(${s(l.times)})));\nloop {\nif (${p} == 0u) { break; }\n${hr}\n${p} -= 1u;\n${y(l.body)}\n}`}case"return":return`return ${u(l.value)};`}}return`fn ${e}(${t.map(({type:l},p)=>`p${p}: ${L(l)}`).join(", ")}) -> ${L(o)} {\n${r.map((l,p)=>`var v${p}: ${L(l)};`).join(`\n`)}\n${y(i)}\nreturn ${$n(o)};\n}`}var Tn=e=>`${Math.fround(e)}f`;var wo=2**24,_o=128*1024*1024;function Oe(e,t){let r=new Map,o=0;return{addresses:e.map(a=>{let n=r.get(a.numbers);if(n!==void 0)return n;let u=o;return r.set(a.numbers,u),o+=t(a),u}),size:o}}var Pn=e=>e==="u8"||e==="i8"?4:e==="u16"||e==="i16"?2:1,At=({kind:e,numbers:t})=>Math.ceil(t.length/Pn(e));var V=class extends Error{constructor(r,o){super(o);this.code=r}},Ee=4294967295,Je=4,Ae;function Mn(){Ae??(Ae=vn().then(t=>(t.lost.then(()=>Et(e)),t),t=>{throw Et(e),t}));let e=Ae;return Ae}function Et(e){Ae===e&&(Ae=void 0)}async function vn(){let t=await globalThis.navigator?.gpu?.requestAdapter({powerPreference:"high-performance"});if(!t)throw new V("UNAVAILABLE","WebGPU cannot be used here.");try{return await t.requestDevice()}catch(r){throw new V("UNAVAILABLE",`WebGPU cannot be used here: ${St(r)}`)}}function Ar(e){let t=$t(wr(e),oe(e.program)?e.program.source.split(`\n`).length:0);return(r,o)=>{let i=r.count===0?Promise.resolve({values:new Float64Array(0)}):t(a=>Sn(a,e,r));return o===void 0?i:Rt(o,i)}}function $t(e,t=0,r=!1){let o;return async i=>{let a=await Mn();try{return o?.device!==a&&(o=await In(a,e,t,r)),await i(o)}catch(n){throw await Gn(a)?new V("DEVICE_LOST","The GPU was lost in the middle of the task. Starting it again may work."):n instanceof V?n:new V("UNAVAILABLE",`WebGPU failed: ${St(n)}`)}}}async function In(e,t,r,o=!1){let i=e.createBindGroupLayout({entries:["uniform","read-only-storage","read-only-storage","storage","storage","read-only-storage"].map((n,u)=>({binding:u,visibility:GPUShaderStage.COMPUTE,buffer:{type:n,...o&&u===0?{hasDynamicOffset:!0}:{}}}))}),a=e.createShaderModule({code:t});try{let n=await e.createComputePipelineAsync({layout:e.createPipelineLayout({bindGroupLayouts:[i]}),compute:{module:a,entryPoint:"compute_main"}});return{device:e,layout:i,pipeline:n}}catch(n){let{messages:u}=await a.getCompilationInfo(),s=u.find(({type:c})=>c==="error");throw new V("COMPILE",`${s&&s.lineNum<=r?`Line ${s.lineNum}`:"The GPU does not take the function"}: ${s?.message??St(n)}`)}}async function Rt(e,t){let r=Ae,o,i=new Promise((a,n)=>{o=setTimeout(()=>{Et(r),r?.then(u=>u.destroy(),()=>{}),n(new V("TIMEOUT","The GPU did not finish in time."))},e)});try{return await Promise.race([t,i])}finally{clearTimeout(o)}}var Qe=new Map;function Tt(e){Qe.get(e)?.buffer.destroy(),Qe.delete(e)}function Pt(e,t){let r=Qe.get(t);if(r?.device===e)return r.buffer;Tt(t);let{addresses:o,size:i}=Oe(t,At),a=e.createBuffer({size:Math.max(4,i*4),usage:GPUBufferUsage.STORAGE,mappedAtCreation:!0}),n=a.getMappedRange();return t.forEach(({kind:u,numbers:s},c)=>{let m=o[c]*4;u==="f64"?new Float32Array(n,m,s.length).set(s):new Uint8Array(n,m).set(new Uint8Array(s.buffer,s.byteOffset,s.byteLength))}),a.unmap(),Qe.set(t,{device:e,buffer:a}),a}function Mt(e){let{addresses:t}=Oe(e,At);return e.flatMap(({numbers:r,rows:o,columns:i},a)=>[t[a],r.length,o,i])}async function Sn({device:e,layout:t,pipeline:r},o,{start:i,count:a,items:n,args:u,outer:s,arrays:c=[]}){let m=[],y=(w,A)=>{let $=typeof A=="number"?A:Math.max(4,A.byteLength),T=e.createBuffer({size:$,usage:w|GPUBufferUsage.COPY_DST});return m.push(T),typeof A!="number"&&e.queue.writeBuffer(T,0,A),T},{STORAGE:b,UNIFORM:l,COPY_SRC:p,MAP_READ:g}=GPUBufferUsage;try{e.pushErrorScope("validation"),e.pushErrorScope("out-of-memory");let{program:{params:w,result:A},bindings:$}=o,T=w[$.indexOf("item")]?.type,R=T?vt(n??On(i,a),T):new Uint32Array(0),P=w.filter((F,be)=>typeof $[be]=="object").map(({type:F})=>F),_=y(b|p,a*4),ee=y(b|p,Uint32Array.of(Ee)),G=y(g,Je+a*4),D=[y(l,Uint32Array.of(i,a)),y(b,It([...u,...s,...Mt(c)],F=>P[F]??(F<u.length+s.length?"num":"u32"))),y(b,R),_,ee,c.length?Pt(e,c):y(b,4)],B=e.createCommandEncoder(),f=B.beginComputePass();f.setPipeline(r),f.setBindGroup(0,e.createBindGroup({layout:t,entries:D.map((F,be)=>({binding:be,resource:{buffer:F}}))})),f.dispatchWorkgroups(Math.ceil(a/de)),f.end(),B.copyBufferToBuffer(ee,0,G,0,Je),B.copyBufferToBuffer(_,0,G,Je,a*4),e.queue.submit([B.finish()]);let[x,...S]=await Promise.all([G.mapAsync(GPUMapMode.READ).then(()=>{},F=>F),e.popErrorScope(),e.popErrorScope()]),Y=S.find(F=>F)??x;if(Y)throw new Error(Y.message);let ue=G.getMappedRange(),[ce]=new Uint32Array(ue,0,1);return ce!==Ee?{fault:i+(ce>>>1),...ce%2?{}:{outside:!0}}:{values:new Float64Array(new et[A](ue,Je,a))}}finally{for(let w of m)w.destroy()}}var et={num:Float32Array,f32:Float32Array,i32:Int32Array,u32:Uint32Array,bool:Uint32Array};function On(e,t){let r=new Float64Array(t);for(let o=0;o<t;o++)r[o]=e+o;return r}function vt(e,t){let r=new Uint32Array(e.length);return new et[t](r.buffer).set(e),r}function It(e,t){let r=new Uint32Array(e.length),o={num:new Float32Array(r.buffer),i32:new Int32Array(r.buffer),u32:r};for(let i=0;i<e.length;i++){let a=t(i);o[a==="f32"?"num":a==="bool"?"u32":a][i]=e[i]}return r}function Gn(e){return Promise.race([e.lost.then(()=>!0),new Promise(t=>{setTimeout(()=>t(!1),100)})])}var St=e=>e instanceof Error?e.message:String(e);function Ot(e,t=()=>performance.now()){let r=t();return o=>{t()-r<100||(r=t(),e(o))}}var tt=({rows:e,columns:t},{around:r})=>(e+2*r)*(t+2*r);function rt({items:e,...t},r,o,i,a){let{rows:n,columns:u,times:s}=t,{around:c}=r,m=u+2*c,y=p=>(p+c)*m+c,b=Ot(i);for(let p=0;p<n;p++)o[0].set(e.subarray(p*u,(p+1)*u),y(p));for(let p=0;p<s;p++){let g=p%2;kn(o[g],t,r);for(let w=0;w<n;w++){let A=a(w,y(w),g);if(A)return{...A,step:p}}b(p+1)}let l=new Float64Array(n*u);for(let p=0;p<n;p++)l.set(o[s%2].subarray(y(p),y(p)+u),p*u);return{values:l}}function kn(e,{rows:t,columns:r},{around:o,edge:i}){if(i==="zero"||o===0)return;let a=r+2*o,n=(u,s)=>(u%s+s)%s;for(let u=0;u<t;u++){let s=(u+o)*a+o;for(let c=1;c<=o;c++)e[s-c]=e[s+n(-c,r)],e[s+r-1+c]=e[s+n(c-1,r)]}for(let u=1;u<=o;u++)for(let s of[-u,t-1+u]){let c=(n(s,t)+o)*a;e.copyWithin((s+o)*a,c,c+a)}}var Er=(e,t)=>Math.floor(e*Math.min(4,50/Math.max(t,.1)));var Un=65535,nt=256,Gt=_e*4;function $r(e,t,r,o){let i=[],{step:a,tile:n}=e;for(let u=o;u>0&&a<r&&i.length<_e;){let s=Math.min(u,t-n,Un);i.push({step:a,first:n,count:s}),u-=s,n+=s,n===t&&([a,n]=[a+1,0])}return i}function Rr(e){let t=$t(_r(e),0,!0);return(r,o,i)=>{let a=t(n=>Fn(n,e,r,Ot(o)));return i===void 0?a:Rt(i,a)}}async function Fn({device:e,layout:t,pipeline:r},{program:{params:o,result:i},bindings:a},n,u){let{rows:s,columns:c,times:m,items:y,args:b,outer:l,arrays:p=[]}=n;if(m===0||y.length===0)return{values:y};let g=Math.ceil(c/de)*Math.ceil(s/Se),w=y.length*4,A=[],$=(G,D,B)=>{let f=e.createBuffer({size:Math.max(4,D),usage:G|GPUBufferUsage.COPY_DST});return A.push(f),B&&e.queue.writeBuffer(f,0,B),f},{STORAGE:T,UNIFORM:R,COPY_SRC:P,MAP_READ:_}=GPUBufferUsage,ee=async G=>{e.pushErrorScope("validation"),e.pushErrorScope("out-of-memory");let[D,...B]=await Promise.all([G().then(x=>({value:x}),x=>({error:x})),e.popErrorScope(),e.popErrorScope()]),f=B.find(x=>x)??("error"in D?D.error:void 0);if(f)throw new Error(f.message);return D.value};try{let G=o.filter((v,W)=>typeof a[W]=="object").map(({type:v})=>v),D=It([...b,...l,...Mt(p)],v=>G[v]??(v<b.length+l.length?"num":"u32")),B=$(R,_e*nt),f=$(T,D.byteLength,D),x=[$(T|P,w,vt(y,o[a.indexOf("item")].type)),$(T|P,w)],S=$(T|P,Gt),Y=$(_,Gt),ue=p.length?Pt(e,p):$(T,4),ce=[0,1].map(v=>e.createBindGroup({layout:t,entries:[{buffer:B,size:16},...[f,x[v],x[1-v],S,ue].map(W=>({buffer:W}))].map((W,le)=>({binding:le,resource:W}))})),F=new Uint32Array(_e).fill(Ee),be=v=>ee(async()=>{let W=new Uint32Array(v.length*nt/4);v.forEach(({first:X},me)=>W.set([X,me,s,c],me*nt/4)),e.queue.writeBuffer(B,0,W),e.queue.writeBuffer(S,0,F);let le=e.createCommandEncoder(),fe=le.beginComputePass();fe.setPipeline(r),v.forEach(({step:X,count:me},K)=>{fe.setBindGroup(0,ce[X%2],[K*nt]),fe.dispatchWorkgroups(me)}),fe.end(),le.copyBufferToBuffer(S,0,Y,0,Gt),e.queue.submit([le.finish()]),await Y.mapAsync(GPUMapMode.READ);let dt=new Uint32Array(Y.getMappedRange().slice(0));return Y.unmap(),dt}),mt=Math.ceil(16384/(de*Se));for(let v={step:0,tile:0};v.step<m;){let W=$r(v,g,m,mt),le=performance.now(),fe=await be(W),dt=performance.now()-le,X=W.at(-1);v=X.first+X.count===g?{step:X.step+1,tile:0}:{step:X.step,tile:X.first+X.count};let me=W.find((K,ne)=>fe[ne]!==Ee);if(me){let{step:K}=me,ne=W.reduce((he,We,yt)=>We.step===K?Math.min(he,fe[yt]):he,Ee);for(;v.step===K;){let he=$r(v,g,K+1,mt);ne=(await be(he)).reduce((yt,Xr)=>Math.min(yt,Xr),ne);let We=he.at(-1).first+he.at(-1).count;v=We===g?{step:K+1,tile:0}:{step:K,tile:We}}return{fault:ne>>>1,step:K,...ne%2?{}:{outside:!0}}}mt=Math.max(1,Er(W.reduce((K,{count:ne})=>K+ne,0),dt)),u(v.step)}let pt=$(_,w);return await ee(async()=>{let v=e.createCommandEncoder();return v.copyBufferToBuffer(x[m%2],0,pt,0,w),e.queue.submit([v.finish()]),await pt.mapAsync(GPUMapMode.READ),{values:new Float64Array(new et[i](pt.getMappedRange()))}})}finally{for(let G of A)G.destroy()}}function $e(e,t){let r=e%t;return r/t<0?r+t:r}var kt=e=>Math.PI*e/180,Ct=e=>Math.round(e*1e10)/1e10,ot={abs:Math.abs,floor:Math.floor,ceiling:Math.ceil,sqrt:Math.sqrt,round:Math.round,sin:e=>Ct(Math.sin(kt(e))),cos:e=>Ct(Math.cos(kt(e))),tan:e=>{let t=e%360;return t===90||t===-270?1/0:t===-90||t===270?-1/0:Ct(Math.tan(kt(t)))},asin:e=>Math.asin(e)*180/Math.PI,acos:e=>Math.acos(e)*180/Math.PI,atan:e=>Math.atan(e)*180/Math.PI,ln:Math.log,log:e=>Math.log(e)/Math.LN10,"e ^":Math.exp,"10 ^":e=>Math.pow(10,e)},Z={num:e=>e,f32:Math.fround,i32:e=>e|0,u32:e=>e>>>0};function Tr(e,t,r,o){switch(e){case"and":return Z[t](r&o);case"or":return Z[t](r|o);case"xor":return Z[t](r^o);case"left":return Z[t](r<<o);case"right":return t==="i32"?r>>o:r>>>o}}function Mr(e){return Ir(e).run}function vr(e){let{run:t,scope:r}=Ir(e),o=e.grid;return(i,a)=>{let{columns:n,args:u,outer:s,arrays:c}=i,m=[0,1].map(()=>new Float64Array(tt(i,o)));return rt(i,o,m,a,(y,b,l)=>{r.cells={numbers:m[l],first:b,stride:n+2*o.around,around:o.around};let p=t({start:y*n,count:n,items:m[l].subarray(b,b+n),args:u,outer:s,...c?{arrays:c}:{}});if("fault"in p)return p;"values"in p&&m[1-l].set(p.values,b)})}}function Ir({program:e,bindings:t}){let r={outer:[],functions:[],arrays:[],at:0};for(let n of e.functions)r.functions.push(Pr(n,r));let o=Pr(e,r),i=[];return{run:({start:n,count:u,items:s,args:c,outer:m,arrays:y=[]})=>{let b=new Float64Array(u);r.outer=m,r.arrays=y;for(let l=0;l<u;l++){r.at=l,t.forEach((p,g)=>{i[g]=p==="index"?n+l:p==="item"?s?s[l]:n+l:c[p.arg]});try{b[l]=o(i)}catch(p){if(p===st)return{fault:n+l};if(p===Nt)return{fault:n+l,outside:!0};throw p}}return{values:b}},scope:r}}var st=Symbol("A number that cannot be used"),Nt=Symbol("A place that an array does not have"),I=e=>e!==e?0:e;function Lt(e){if(e!==e)throw st;return e}function Sr(e){if(!Number.isFinite(e))throw st;return e}function Ln(e){if(!Number.isInteger(e))throw st;return e}function Ut(e,t){if(!(Number.isInteger(e)&&e>=0&&e<t))throw Nt;return e}function Pr({params:e,locals:t,body:r},o){let i=new Float64Array(e.length+t.length),a=Ge(r,e.length,o);return n=>(i.set(n),i.fill(0,e.length),Sr(a(i)))}function Ge(e,t,r){let o=e.map(i=>Nn(i,t,r));return i=>{for(let a of o){let n=a(i);if(n!==void 0)return n}}}function Nn(e,t,r){let o=i=>Or(i,t,r);switch(e.op){case"set":{let i=o(e.value),a=t+e.index;return n=>{n[a]=i(n)}}case"if":{let i=o(e.condition),a=Ge(e.then,t,r),n=Ge(e.otherwise,t,r);return u=>i(u)?a(u):n(u)}case"until":{let i=o(e.condition),a=Ge(e.body,t,r);return n=>{for(;!i(n);){let u=a(n);if(u!==void 0)return u}}}case"repeat":{let i=o(e.times),a=Ge(e.body,t,r);return n=>{for(let u=I(i(n));u>=.5;u--){let s=a(n);if(s!==void 0)return s}}}case"return":return o(e.value)}}function Or(e,t,r){let o=n=>Or(n,t,r);switch(e.op){case"const":{let{value:n}=e;return()=>n}case"true":return()=>1;case"false":return()=>0;case"param":{let{index:n}=e;return u=>u[n]}case"local":{let n=t+e.index;return u=>u[n]}case"number":return o(e.value);case"convert":{let n=o(e.value),u=Z[e.type];return s=>u(n(s))}case"outer":{let{index:n}=e;return()=>r.outer[n]}case"size":{let{array:n,what:u}=e;return()=>{let s=r.arrays[n];return u==="length"?s.numbers.length:s[u]}}case"read":{let{array:n,channel:u}=e,[s,c]=e.at.map(o);return c?m=>{let{numbers:y,rows:b,columns:l}=r.arrays[n],p=Ut(s(m),b)*l+Ut(c(m),l);return y[u===void 0?p:p*4+u]}:m=>{let{numbers:y}=r.arrays[n];return y[Ut(s(m),y.length)]}}case"neighbor":{let n=o(e.right),u=o(e.down),s=(c,m)=>{if(!(Number.isInteger(c)&&Math.abs(c)<=m))throw Nt;return c};return c=>{let{numbers:m,first:y,stride:b,around:l}=r.cells;return m[y+r.at+s(u(c),l)*b+s(n(c),l)]}}case"checked":{let n=o(e.value);return e.whole?u=>Ln(n(u)):u=>Sr(n(u))}case"call":{let n=r.functions[e.index],u=e.args.map(o);return s=>n(u.map(c=>c(s)))}case"not":{let n=o(e.value);return u=>n(u)^1}case"math":{let n=o(e.value),u=ot[e.name],s=Z[e.type??"num"];return c=>s(u(I(n(c))))}}let i=o(e.left),a=o(e.right);if(e.op==="bits"){let{name:n,type:u}=e;return s=>Tr(n,u,i(s),a(s))}if("type"in e&&e.type){let n=Z[e.type],u=k(e.type);switch(e.op){case"add":return s=>n(I(i(s))+I(a(s)));case"subtract":return s=>n(I(i(s))-I(a(s)));case"multiply":return u?s=>n(Math.imul(i(s),a(s))):s=>n(I(i(s))*I(a(s)));case"divide":return s=>n(I(i(s))/I(a(s)));case"mod":return u?s=>n(Lt($e(i(s),a(s)))):s=>n($e(I(i(s)),I(a(s))))}}switch(e.op){case"add":return n=>I(i(n))+I(a(n));case"subtract":return n=>I(i(n))-I(a(n));case"multiply":return n=>I(i(n))*I(a(n));case"divide":return n=>I(i(n))/I(a(n));case"mod":return n=>$e(I(i(n)),I(a(n)));case"lt":return n=>Ft(i(n),a(n),(u,s)=>u<s);case"gt":return n=>Ft(i(n),a(n),(u,s)=>u>s);case"equals":return n=>Ft(i(n),a(n),(u,s)=>u===s);case"and":return n=>i(n)&a(n);case"or":return n=>i(n)|a(n)}}function Ft(e,t,r){return Lt(e),Lt(t),r(e,t)?1:0}var z=124,Br=125,Q=127,N=64,h=32,ie=33,H=34,Ue=16,O=11,Bn=15,te=0,jt=2,Dt=3,J=4,Gr=5,qt=12,Kt=13,ke=27,U=65,it=69,Wn=78,ae=106,Re=113,Vt=114,ct=97,Fe=98,Ht=99,zn=100,jn=101,Bt=102,Zt=160,Le=161,Dn=166,re=183,Ce={abs:153,ceiling:155,floor:156,sqrt:159},qn={add:Zt,subtract:Le,multiply:162,divide:163},kr={lt:Ht,gt:zn,equals:ct},Wr=187,Kn=182,Vn=91,Cr=92,Ur={abs:139,ceiling:141,floor:142,sqrt:145},Fr={add:146,subtract:147,multiply:148,divide:149},Hn=71,Yt=72,zr=107,jr=115,Yn=111,Xn=112,Wt={add:ae,subtract:zr,multiply:108},Zn={i32:{lt:Yt,gt:74,equals:70},u32:{lt:73,gt:75,equals:70}},at={and:Re,or:Vt,xor:jr,left:116},Lr=153,Ne=170,Dr=171,ft=184,Te={num:[],f32:[Wr],i32:[re],u32:[ft],bool:[re]},Pe={num:[],f32:[Kn],i32:[Ne],u32:[Dr],bool:[Ne]},Nr={f64:{size:3,code:[43,3,0]},f32:{size:2,code:[42,2,0,Wr]},i32:{size:2,code:[40,2,0,re]},u32:{size:2,code:[40,2,0,ft]},i16:{size:1,code:[46,1,0,re]},u16:{size:1,code:[47,1,0,re]},i8:{size:0,code:[44,0,0,re]},u8:{size:0,code:[45,0,0,re]}},Be=["address","length","rows","columns"],Jn=65536;function Qn(e){let{program:t,bindings:r,arrays:o=[]}=e;if(oe(t))return eo({program:t,bindings:r});let i=[],a=(c,m,y)=>{let b=i.findIndex(l=>l.name===c);return b>=0?b:i.push({name:c,arity:m,apply:y})-1},n=[...t.functions,t],u=()=>n.map(c=>({params:c.params.map(({type:m})=>Xt(m)),results:[Xt(c.result)],body:to(c,a,m=>i.length+m,t.outer,o,e.grid?.around)}));u();let s=u();return{bytes:qr(e,s,i,n.length-1,t.outer),imports:Object.fromEntries(i.map(({name:c,apply:m})=>[c,m]))}}function eo({program:e,bindings:t}){let r=lr(e.source),o=r.length===1?0:r.findIndex(({name:b})=>b==="$kernel");if(o<0)throw E(r.length?"One of the functions must have the name $kernel.":"There is no function.");let{params:i,results:a,line:n}=r[o],u=we(i,a.join(" ")),s=we(e.params.map(({type:b})=>_t[b]),_t[e.result]);if(u!==s)throw E(`The function is ${u}, but its definition needs ${s}.`,n);let c=r.map(b=>({params:b.params.map(l=>xe[l]),results:b.results.map(l=>xe[l]),body:Qt(b.locals.map(l=>xe[l]),b.code)})),m={end:0};return{bytes:qr({program:e,bindings:t},c,[],o,0,m),imports:{},lineAt(b){let l=m.end;for(let p=r.length-1;p>=0;p--){let g=l-c[p].body.length,{code:w,lines:A,line:$}=r[p];if(b>=g)return A.filter(({at:T})=>l-1-w.length+T<=b).at(-1)?.line??$;l=g}}}}var Xt=e=>e==="num"?z:e==="f32"?Br:Q;function qr({program:{params:e,result:t},bindings:r,arrays:o=[],grid:i},a,n,u,s,c){let m=r.reduce((R,P)=>typeof P=="object"?Math.max(R,P.arg+1):R,0),y=4+m+s,b=Array.from({length:s},(R,P)=>P),l=[h,1,h,...d(y),re,Zt],p=r.flatMap((R,P)=>[...R==="index"?l:R==="item"?[h,2,43,3,0]:[h,...d(4+R.arg)],...Pe[e[P].type]]),g=(R,P)=>[h,...d(R),U,P,ae,ie,...d(R)],w=!c||!["num","f32"].includes(t)?[]:[H,...d(y+1),h,...d(y+1),Le,...q(0),Fe,J,N,te,O,h,...d(y+1)],A=Qt([Q,z],[...b.flatMap(R=>[h,...d(4+m+R),36,...d(1+R)]),jt,N,Dt,N,h,...d(y),h,0,Wn,Kt,1,h,...d(y),36,0,...i?[h,2,36,...d(Me(s,o.length,0))]:[],h,3,...p,Ue,...d(n.length+u),...Te[t],...w,57,3,0,...g(2,8),...g(3,8),...g(y,1),qt,0,O,O]),$=[ut([z],[z]),ut([z,z],[z]),...a.map(R=>ut(R.params,R.results)),ut([Q,z,Q,Q,...Array(m+s).fill(z)],[])],T=new Uint8Array([0,97,115,109,1,0,0,0,...ye(1,$),...ye(2,n.map(({name:R,arity:P})=>[...se("m"),...se(R),0,P-1])),...ye(3,[...a,"map"].map((R,P)=>d(2+P))),...ye(5,[[0,1]]),...ye(6,[[Q,1,U,0,O],...b.map(()=>[z,1,...q(0),O]),...Array.from({length:1+o.length*Be.length+(i?2:0)},()=>[Q,1,U,0,O])]),...ye(7,[[...se("map"),0,...d(n.length+a.length)],[...se("memory"),2,0],[...se("at"),3,0],[...se("outside"),3,...d(1+s)],...o.flatMap((R,P)=>Be.map((_,ee)=>[...se(`${_}${P}`),3,...d(Me(s,P,ee))])),...i?[[...se("stride"),3,...d(Me(s,o.length,1))]]:[]]),...ye(10,[...a.map(({body:R})=>R),A])]);return c&&(c.end=T.length-A.length),T}var Me=(e,t,r)=>2+e+t*Be.length+r;function to({params:e,locals:t,body:r},o,i,a,n,u=0){let s=e.length,c=s+t.length,m=c+1,y=c+2,b=c+3,l=c+4,p=c+5,g=0,w=f=>{let x=_(f);return M(f)==="f32"?[...x,H,...d(b),h,...d(b),Fr.subtract,...zt(0),Cr,J,N,te,O,h,...d(b)]:M(f)!=="num"?x:[...x,H,...d(c),h,...d(c),Le,...q(0),Fe,J,N,te,O,h,...d(c)]},A=f=>{let x=_(f);return lt(f)?x:M(f)==="f32"?[...x,ie,...d(b),h,...d(b),...zt(0),h,...d(b),h,...d(b),Vn,ke]:[...x,ie,...d(c),h,...d(c),...q(0),h,...d(c),h,...d(c),ct,ke]},$=(f,x)=>[35,...d(Me(a,f,Be.indexOf(x)))],T=(f,x,S)=>[..._(f),H,...d(c),...q(0),Bt,h,...d(c),...$(x,S),ft,Ht,Re,h,...d(c),Ce.floor,h,...d(c),ct,Re,it,J,N,U,1,36,...d(1+a),te,O,h,...d(c),Dr],R=f=>[..._(f),H,...d(c),Lr,...q(u),jn,h,...d(c),Ce.floor,h,...d(c),ct,Re,it,J,N,U,1,36,...d(1+a),te,O,h,...d(c),Ne],P=f=>[...A(f),...Te[M(f)]];function _(f){switch(f.op){case"const":return f.type==="f32"?zt(f.value):f.type==="i32"||f.type==="u32"?ro(f.value):q(f.value);case"true":return[U,1];case"false":return[U,0];case"param":return[h,...d(f.index)];case"local":return[h,...d(s+f.index)];case"number":return[..._(f.value),...k(M(f))?[]:[re,...Pe[M(f)]]];case"convert":return ee(f.value,f.type);case"outer":return[35,...d(1+f.index)];case"size":return[...$(f.array,f.what),ft];case"read":{let{array:x,at:[S,Y],channel:ue}=f,{size:ce,code:F}=Nr[n[x]];return[...$(x,"address"),...Y?[...T(S,x,"rows"),...$(x,"columns"),Wt.multiply,...T(Y,x,"columns"),ae]:T(S,x,"length"),...ue===void 0?[]:[U,2,at.left,U,ue,ae],U,ce,at.left,ae,...F]}case"neighbor":return[35,...d(Me(a,n.length,0)),...R(f.down),35,...d(Me(a,n.length,1)),Wt.multiply,ae,...R(f.right),U,3,at.left,ae,...Nr.f64.code];case"checked":return[...w(f.value),...f.whole?M(f)==="f32"?[Ur.floor,h,...d(b),Cr,J,N,te,O,h,...d(b)]:[Ce.floor,h,...d(c),Fe,J,N,te,O,h,...d(c)]:[]];case"call":return[...f.args.flatMap(_),Ue,...d(i(f.index))];case"not":return[..._(f.value),it];case"and":return[..._(f.left),..._(f.right),Re];case"or":return[..._(f.left),..._(f.right),Vt];case"add":case"subtract":case"multiply":case"divide":return[...A(f.left),...A(f.right),k(M(f))&&f.op!=="divide"?Wt[f.op]:M(f)==="f32"?Fr[f.op]:qn[f.op]];case"mod":{let x=M(f);return x==="u32"?[..._(f.left),..._(f.right),Xn]:x==="i32"?[..._(f.left),..._(f.right),H,...d(l),Yn,H,...d(p),h,...d(l),ae,h,...d(p),h,...d(p),U,0,Hn,h,...d(p),h,...d(l),jr,U,0,Yt,Re,ke]:[...P(f.left),...P(f.right),Ue,...d(o("mod",2,$e)),...Pe[x]]}case"bits":return[..._(f.left),..._(f.right),f.name==="right"?f.type==="i32"?117:118:at[f.name]];case"math":{let x=M(f);if(k(x))return[U,0,..._(f.value),H,...d(p),zr,h,...d(p),h,...d(p),U,0,Yt,ke];let S=(x==="f32"?Ur:Ce)[f.name];return S!==void 0?[...A(f.value),S]:f.name==="round"?[...P(f.value),H,...d(m),Ce.floor,H,...d(y),...q(1),Zt,h,...d(y),h,...d(m),h,...d(y),Le,...q(.5),Bt,ke,h,...d(m),Dn,...Pe[x]]:[...P(f.value),Ue,...d(o(f.name,1,ot[f.name])),...Pe[x]]}case"lt":case"gt":case"equals":{let x=M(f.left);if(k(x))return[..._(f.left),..._(f.right),Zn[x][f.op]];let S=[..._(f.left),...Te[x],..._(f.right),...Te[x]];return lt(f.left)&&lt(f.right)?[...S,kr[f.op]]:[...S,ie,...d(m),ie,...d(c),h,...d(c),h,...d(c),Fe,h,...d(m),h,...d(m),Fe,Vt,J,N,te,O,h,...d(c),h,...d(m),kr[f.op]]}}}function ee(f,x){let S=M(f);return k(x)?k(S)?_(f):[..._(f),...Te[S],H,...d(c),Lr,...q(2**31),Ht,J,Q,h,...d(c),Ne,Gr,h,...d(c),Ue,...d(o("i32",1,Z.i32)),Ne,O]:S===x?_(f):[..._(f),...Te[S],...Pe[x]]}let G=f=>f.flatMap(D);function D(f){switch(f.op){case"set":return[..._(f.value),ie,...d(s+f.index)];case"if":return[..._(f.condition),J,N,...G(f.then),...f.otherwise.length?[Gr,...G(f.otherwise)]:[],O];case"until":return[jt,N,Dt,N,..._(f.condition),Kt,1,...G(f.body),qt,0,O,O];case"repeat":{let x=p+1+g++;return[...A(f.times),ie,...d(x),jt,N,Dt,N,h,...d(x),...q(.5),Bt,it,Kt,1,...G(f.body),h,...d(x),...q(1),Le,ie,...d(x),qt,0,O,O]}case"return":return[...w(f.value),Bn]}}let B=G(r);return Qt([...t.map(Xt),z,z,z,Br,Q,Q,...Array(g).fill(z)],[...B,te])}function Jt(e){let{memory:t,reserve:r,prepare:o,call:i}=Vr(e);return({start:a,count:n,items:u,args:s,outer:c,arrays:m})=>{let y=o(m),b=n*8;if(r(y+b*2),e.bindings.includes("item")){let l=new Float64Array(t.buffer,y,n);if(u)l.set(u);else for(let p=0;p<n;p++)l[p]=a+p}return i(n,a,y,y+b,s,c)??{values:new Float64Array(t.buffer,y+b,n).slice()}}}function Kr(e){let{memory:t,reserve:r,prepare:o,call:i,global:a}=Vr(e),n=e.grid;return(u,s)=>{let c=o(u.arrays),{columns:m,args:y,outer:b}=u,l=tt(u,n);r(c+l*16);let p=[0,1].map(g=>new Float64Array(t.buffer,c+g*l*8,l).fill(0));return a("stride").value=(m+2*n.around)*8,rt(u,n,p,s,(g,w,A)=>i(m,g*m,p[A].byteOffset+w*8,p[1-A].byteOffset+w*8,y,b))}}function Vr(e){let{bytes:t,imports:r}=Qn(e),{exports:o}=new WebAssembly.Instance(new WebAssembly.Module(t),{m:r}),i=o.memory,a=o.at,n=o.map,u=b=>o[b],s,c=0,m=b=>{let l=Math.ceil((b-i.buffer.byteLength)/Jn);l>0&&i.grow(l)},y=b=>{let{addresses:l,size:p}=Oe(b,({numbers:g})=>Math.ceil(g.byteLength/8)*8);c=p,m(c),b.forEach(({numbers:g,rows:w,columns:A},$)=>{new Uint8Array(i.buffer).set(new Uint8Array(g.buffer,g.byteOffset,g.byteLength),l[$]),[l[$],g.length,w,A].forEach((T,R)=>{u(`${Be[R]}${$}`).value=T})}),s=b};return{memory:i,reserve:m,global:u,prepare(b){return b&&b!==s&&y(b),c},call(b,l,p,g,w,A){try{n(b,l,p,g,...w,...A);return}catch($){if(!($ instanceof WebAssembly.RuntimeError))throw $;let T=u("outside").value===1;return u("outside").value=0,{fault:l+a.value,...T?{outside:T}:{}}}}}}function lt(e){return["const","param","number","outer","checked","call","read","size","neighbor"].includes(e.op)?!0:e.op==="convert"?lt(e.value)||k(e.type):k(M(e))?!0:e.op==="math"&&["abs","floor","ceiling","round"].includes(e.name)}function d(e){let t=[];do{let r=e&127;e>>>=7,t.push(e?r|128:r)}while(e);return t}var q=e=>[68,...new Uint8Array(new Float64Array([e]).buffer)],zt=e=>[67,...new Uint8Array(new Float32Array([e]).buffer)];function ro(e){let t=[U];for(e|=0;;){let r=e&127;if(e>>=7,e===(r&64?-1:0))return[...t,r];t.push(r|128)}}var se=e=>{let t=[...e].map(r=>r.charCodeAt(0));return[...d(t.length),...t]},ut=(e,t)=>[96,...d(e.length),...e,...d(t.length),...t];function Qt(e,t){let r=[...d(e.length),...e.flatMap(o=>[1,o]),...t,O];return[...d(r.length),...r]}function ye(e,t){if(t.length===0)return[];let r=[...d(t.length),...t.flat()];return[e,...d(r.length),...r]}function no(){let e=new Map,t=new Map;return{forget(r){let o=t.get(r);o&&Tt(o),t.delete(r)},async run({id:r,prepare:o,range:i,grid:a,task:n,arrays:u,limitMs:s},c){let m=e.get(r);if(!m){if(!o)throw new Error("The kernel was not sent.");m={...oo(o.kernel,o.engine),collect:o.kernel.collect},e.set(r,m)}n!==void 0&&u&&t.set(n,u);let y=n===void 0?void 0:t.get(n),b=performance.now(),l;try{let g=y?{...i,arrays:y}:i;l=a?await m.runGrid({...g,...a,items:i.items},w=>{c?.(w)},s):await m.run(g,s),m.collect&&"values"in l&&(l={found:ar(l.values,i.start)})}catch(g){if(!(g instanceof V))throw g;l={failed:g.code,message:g.message}}finally{c&&Ve in c&&c[Ve]()}let p={...l,engine:m.engine,ms:performance.now()-b};return"values"in p?Ye(p,[p.values.buffer]):"found"in p?Ye(p,[p.found.buffer]):p}}}function oo(e,t){if(e.grid)return so(e,t);if(t==="webgpu")return{engine:"webgpu",run:Ar(e)};if(oe(e.program))return{engine:"wasm",run:Jt(e)};if(t!=="js")try{return{engine:"wasm",run:Jt(e)}}catch(r){if(t==="wasm")throw Hr(r)}return{engine:"js",run:Mr(e)}}function so(e,t){if(t==="webgpu")return{engine:"webgpu",runGrid:Rr(e)};if(t!=="js")try{return{engine:"wasm",runGrid:Kr(e)}}catch(r){if(t==="wasm")throw Hr(r)}return{engine:"js",runGrid:vr(e)}}var Hr=e=>new Error(`WebAssembly cannot be used here: ${String(e)}`),Yr=()=>He(no());Yr();})();\n/*! Bundled license information:\n\ncomlink/dist/esm/comlink.mjs:\n  (**\n   * @license\n   * Copyright 2019 Google LLC\n   * SPDX-License-Identifier: Apache-2.0\n   *)\n*/\n';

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
  /** Only a converted function has cells around its own. */
  neighbor() {
    return "";
  }
  gridOf({ TIMES, AROUND, EDGE }) {
    const { Cast } = this.scratch;
    return { times: Cast.toNumber(TIMES), around: Cast.toNumber(AROUND), edge: Cast.toString(EDGE) };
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
  setBuffer({ BUFFER: BUFFER2, NUMBERS, TYPE }) {
    this.attempt(() => {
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
    this.attempt(() => {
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
  replaceItem({ BUFFER: BUFFER2, INDEX, VALUE }) {
    this.attempt(() => this.buffers.replace(
      this.scratch.Cast.toString(BUFFER2),
      this.scratch.Cast.toNumber(INDEX),
      this.scratch.Cast.toNumber(VALUE)
    ));
  }
  deleteBuffer({ BUFFER: BUFFER2 }) {
    this.buffers.delete(this.scratch.Cast.toString(BUFFER2));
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
      const { request, program, source } = this.request(args, given, targetId, into2 ? MAX_BUFFER : MAX_ITEMS, into2);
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
    for (const { callee, targetId: from, collect, plain } of readUses(originals, extensionConfig.id)) {
      let source;
      try {
        source = this.port()?.resolve(callee, from);
        if (!source) continue;
        const lowered = this.convert(callee, from);
        if (collect) checkCondition(source, lowered.program);
        if (plain) checkNoNeighbor(source, lowered);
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
    return this.runtime?.[FUNCTION_CALLS_PORT];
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
