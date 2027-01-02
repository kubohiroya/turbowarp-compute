// Name: TurboWarp-Compute
// ID: kubohiroyacompute
// Description: Run named functions on many numbers at once, converted from blocks to WebAssembly and shared out to Workers.
// By: Hiroya Kubo
// License: MPL-2.0

(function (Scratch) {
  'use strict';

// src/config.ts
var extensionConfig = Object.freeze({
	id: "kubohiroyacompute",
	slug: "compute",
	name: "TurboWarp-Compute",
	description: "Run named functions on many numbers at once, converted from blocks to WebAssembly and shared out to Workers.",
	author: "Hiroya Kubo",
	license: "MPL-2.0",
	unsandboxed: true,
	docsURI: "https://kubohiroya.github.io/turbowarp-compute/",
	blockIconURI: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0OCA0OCI+PHJlY3Qgd2lkdGg9IjQ4IiBoZWlnaHQ9IjQ4IiByeD0iMTAiIGZpbGw9IiMxNzNhNGYiLz48cGF0aCBkPSJNOCAyNGg4TTMyIDEyaDhNMzIgMjRoOE0zMiAzNmg4TTE2IDI0bDE2LTEyTTE2IDI0aDE2TTE2IDI0bDE2IDEyIiBmaWxsPSJub25lIiBzdHJva2U9IiM4ZmUzYzgiIHN0cm9rZS13aWR0aD0iMyIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+PGcgZmlsbD0iI2ZmZDE2NiI+PGNpcmNsZSBjeD0iOCIgY3k9IjI0IiByPSI0Ii8+PGNpcmNsZSBjeD0iNDAiIGN5PSIxMiIgcj0iNCIvPjxjaXJjbGUgY3g9IjQwIiBjeT0iMjQiIHI9IjQiLz48Y2lyY2xlIGN4PSI0MCIgY3k9IjM2IiByPSI0Ii8+PC9nPjwvc3ZnPg=="
});
// node_modules/.pnpm/@kubohiroya+turbowarp-arrays@0.1.0/node_modules/@kubohiroya/turbowarp-arrays/lib-module/errors.js
var ArrayError = class extends Error {
	constructor(code, message) {
		super(message);
		this.code = code;
		this.name = "ArrayError";
	}
};
/** By tag and not by class, so that arrays of another window count as well. */
var NAMES$1 = {
	...Object.fromEntries(Object.entries({
		f64: Float64Array,
		f32: Float32Array,
		i32: Int32Array,
		u32: Uint32Array,
		i16: Int16Array,
		u16: Uint16Array,
		i8: Int8Array,
		u8: Uint8Array,
		color: Uint8ClampedArray
	}).map(([kind, { name }]) => [name, kind])),
	BigInt64Array: "i64",
	BigUint64Array: "u64"
};
var tagOf = (array) => Object.prototype.toString.call(array).slice(8, -1);
var kindOf = (array) => NAMES$1[tagOf(array)];
var isNumberArray = (value) => ArrayBuffer.isView(value) && Object.hasOwn(NAMES$1, tagOf(value));
/** Whether the array is all there is in its memory, so that the memory can be handed on with it. */
var isWhole = ({ buffer, byteLength }) => tagOf(buffer) === "ArrayBuffer" && buffer.byteLength === byteLength;
function checkShape(shape, length) {
	if (!(shape.length >= 1 && shape.length <= 3 && shape.every((size) => Number.isSafeInteger(size) && size >= 0) && shape.reduce((product, size) => product * size, 1) === length)) throw new ArrayError("SHAPE", `${length} numbers do not have the shape ${shape.join(" x ")}.`);
	return Object.freeze([...shape]);
}
// node_modules/.pnpm/@kubohiroya+turbowarp-arrays@0.1.0/node_modules/@kubohiroya/turbowarp-arrays/lib-module/table.js
var MAX_BYTES = 268435456;
var MAX_ARRAYS = 4096;
/** Arrays that were given away and still explain what became of them. */
var MAX_REMEMBERED = 256;
var PROBLEMS = {
	lent: ["LENT", "is lent to a task"],
	moved: ["MOVED", "was handed over to a task"],
	lost: ["LOST", "was lost together with the task it was lent to"]
};
/** An array has exactly one owner at a time: this table or whoever took or borrowed it. */
var ArrayTable = class {
	constructor(maxBytes = MAX_BYTES) {
		this.maxBytes = maxBytes;
		this.version = 1;
		this.all = /* @__PURE__ */ new Map();
		this.gone = /* @__PURE__ */ new Set();
		/** Variables are saved with the project. So a reference of another visit must not name an array of this one. */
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
		if (!isNumberArray(given)) throw new ArrayError("INVALID_INPUT", "Only typed arrays can be kept.");
		if (this.count >= 4096) throw new ArrayError("LIMIT", `There are ${MAX_ARRAYS} arrays already. Delete some of them.`);
		if (this.used + given.byteLength > this.maxBytes) throw new ArrayError("LIMIT", `All arrays together can take ${this.maxBytes} bytes. Delete some of them.`);
		const checked = checkShape(shape ?? [given.length], given.length);
		const id = `a${this.nextId++}-${this.visit}`;
		this.all.set(id, {
			owner,
			keep,
			state: "ready",
			...measured(given, checked)
		});
		this.used += given.byteLength;
		return Object.freeze({ $array: id });
	}
	read(ref) {
		const { array, shape } = this.ready(ref);
		return {
			array,
			shape
		};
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
		if (!entry) return void 0;
		const { state, type, shape, length, byteLength } = entry;
		return {
			state,
			type,
			shape,
			length,
			byteLength
		};
	}
	take(ref) {
		const entry = this.ready(ref);
		const { array, shape } = entry;
		this.useUp(ref.$array, entry, "moved");
		return {
			array,
			shape
		};
	}
	lend(ref) {
		const id = ref?.$array;
		const entry = this.ready(ref);
		const { array, shape } = entry;
		entry.array = void 0;
		entry.state = "lent";
		let open = true;
		/** False if the loan has ended or the array was deleted in the meantime. */
		const end = () => {
			const was = open;
			open = false;
			return was && this.all.get(id) === entry;
		};
		return {
			array,
			shape,
			restore: (given, newShape) => {
				if (!isNumberArray(given)) throw new ArrayError("INVALID_INPUT", "Only typed arrays can be given back.");
				const checked = checkShape(newShape ?? (given.length === entry.length ? shape : [given.length]), given.length);
				if (!end()) return;
				this.used += given.byteLength - entry.byteLength;
				Object.assign(entry, { state: "ready" }, measured(given, checked));
			},
			lose: () => {
				if (end()) this.useUp(id, entry, "lost");
			}
		};
	}
	release(ref) {
		return this.remove(ref?.$array);
	}
	parse(value) {
		let given = value;
		if (typeof value === "string") try {
			given = JSON.parse(value);
		} catch {}
		const id = typeof given === "object" && given !== null ? given.$array : void 0;
		if (typeof id !== "string") throw new ArrayError("INVALID_INPUT", `${value === "" ? "An empty value" : "The value"} is not an array.`);
		return { $array: id };
	}
	releaseOwner(owner) {
		for (const [id, entry] of this.all) if (entry.owner === owner) this.remove(id);
	}
	endRun() {
		for (const [id, { keep }] of this.all) if (keep === "run") this.remove(id);
	}
	clear() {
		this.all.clear();
		this.gone.clear();
		this.used = 0;
	}
	ready(ref) {
		const entry = this.all.get(ref?.$array);
		if (!entry) throw new ArrayError("NOT_FOUND", `There is no array ${String(ref?.$array)}. It was deleted, or the project was stopped.`);
		if (entry.state !== "ready") {
			const [code, text] = PROBLEMS[entry.state];
			throw new ArrayError(code, `The array ${ref.$array} ${text}.`);
		}
		return entry;
	}
	useUp(id, entry, state) {
		this.used -= entry.byteLength;
		entry.array = void 0;
		entry.state = state;
		this.gone.add(id);
		if (this.gone.size > MAX_REMEMBERED) this.remove(this.gone.values().next().value);
	}
	remove(id) {
		const entry = this.all.get(id);
		if (!entry) return false;
		if (!this.gone.delete(id)) this.used -= entry.byteLength;
		return this.all.delete(id);
	}
};
function measured(given, shape) {
	const array = isWhole(given) ? given : given.slice();
	return {
		array,
		shape,
		type: kindOf(array),
		length: array.length,
		byteLength: array.byteLength
	};
}
// node_modules/.pnpm/@kubohiroya+turbowarp-arrays@0.1.0/node_modules/@kubohiroya/turbowarp-arrays/lib-module/port.js
/** Other extensions find the arrays under this key of the VM's runtime. */
var ARRAYS_PORT = Symbol.for("@kubohiroya/turbowarp-arrays/arrays/v1");
/**
* Gives the one table of this VM, and makes it if there is none. Each extension that uses arrays carries this function
* and calls it, so the order in which they are loaded does not matter. Whoever makes the table also cleans it up.
*/
function installArrays(runtime) {
	const existing = Reflect.get(runtime, ARRAYS_PORT);
	if (existing) return existing;
	const table = new ArrayTable();
	Object.defineProperty(runtime, ARRAYS_PORT, {
		value: table,
		configurable: true
	});
	runtime.on?.("PROJECT_STOP_ALL", () => table.endRun());
	runtime.on?.("RUNTIME_DISPOSED", () => table.clear());
	runtime.on?.("targetWasRemoved", (target) => {
		if (target) table.releaseOwner(target.id);
	});
	return table;
}
var block_definitions_default = {
	extensionName: "Compute",
	blocks: [
		{
			"opcode": "startItems",
			"blockType": "COMMAND",
			"text": "start computing [FUNCTION] for each item of [ITEMS] arguments [ARGS] on [ENGINE] then call [THEN]",
			"description": "Calls a named function once for every number (or boolean) of a JSON array, in Workers, and goes on at once. When all are done, THEN is called with the arguments `result` (the array of results), `error` (empty text, or what went wrong) and `task`; those it does not declare are left out. The arguments that ARGS leaves out receive, in the order of the definition, the item and its number, counted from 0.",
			"arguments": {
				"FUNCTION": {
					"type": "STRING",
					"defaultValue": "double"
				},
				"ITEMS": {
					"type": "STRING",
					"defaultValue": "[1,2,3]"
				},
				"ARGS": {
					"type": "STRING",
					"defaultValue": "{}"
				},
				"ENGINE": {
					"type": "STRING",
					"defaultValue": "auto",
					"menu": "engines"
				},
				"THEN": {
					"type": "STRING",
					"defaultValue": "show result"
				}
			}
		},
		{
			"opcode": "startCount",
			"blockType": "COMMAND",
			"text": "start computing [FUNCTION] for [COUNT] numbers from 0 arguments [ARGS] on [ENGINE] then call [THEN]",
			"description": "The same without an array: the items are the numbers from 0 to COUNT - 1.",
			"arguments": {
				"FUNCTION": {
					"type": "STRING",
					"defaultValue": "double"
				},
				"COUNT": {
					"type": "NUMBER",
					"defaultValue": 10
				},
				"ARGS": {
					"type": "STRING",
					"defaultValue": "{}"
				},
				"ENGINE": {
					"type": "STRING",
					"defaultValue": "auto",
					"menu": "engines"
				},
				"THEN": {
					"type": "STRING",
					"defaultValue": "show result"
				}
			}
		},
		{
			"opcode": "promiseItems",
			"blockType": "REPORTER",
			"text": "start computing [FUNCTION] for each item of [ITEMS] arguments [ARGS] on [ENGINE]",
			"description": "Starts a task and reports a reference that the `await` blocks of TurboWarp-Named-Functions take. Awaiting it gives the array of results.",
			"arguments": {
				"FUNCTION": {
					"type": "STRING",
					"defaultValue": "double"
				},
				"ITEMS": {
					"type": "STRING",
					"defaultValue": "[1,2,3]"
				},
				"ARGS": {
					"type": "STRING",
					"defaultValue": "{}"
				},
				"ENGINE": {
					"type": "STRING",
					"defaultValue": "auto",
					"menu": "engines"
				}
			}
		},
		{
			"opcode": "promiseCount",
			"blockType": "REPORTER",
			"text": "start computing [FUNCTION] for [COUNT] numbers from 0 arguments [ARGS] on [ENGINE]",
			"description": "The same for the numbers from 0 to COUNT - 1.",
			"arguments": {
				"FUNCTION": {
					"type": "STRING",
					"defaultValue": "double"
				},
				"COUNT": {
					"type": "NUMBER",
					"defaultValue": 10
				},
				"ARGS": {
					"type": "STRING",
					"defaultValue": "{}"
				},
				"ENGINE": {
					"type": "STRING",
					"defaultValue": "auto",
					"menu": "engines"
				}
			}
		},
		{
			"opcode": "lastTask",
			"blockType": "REPORTER",
			"text": "last started task",
			"description": "Reports the number of the task that was started last.",
			"arguments": {}
		},
		{
			"opcode": "taskInfo",
			"blockType": "REPORTER",
			"text": "[INFO] of task [TASK]",
			"description": "Reports the state (queued, running, done, failed or cancelled), the percentage done, the engine that really ran (wasm, js or webgpu), the time in milliseconds, or the error of a task. The last 100 finished tasks are kept.",
			"arguments": {
				"INFO": {
					"type": "STRING",
					"defaultValue": "state",
					"menu": "taskInfo"
				},
				"TASK": {
					"type": "STRING",
					"defaultValue": ""
				}
			}
		},
		{
			"opcode": "cancelTask",
			"blockType": "COMMAND",
			"text": "cancel task [TASK]",
			"description": "Stops a task. Its function in `then call` is not called; an `await` for it reports an error.",
			"arguments": { "TASK": {
				"type": "STRING",
				"defaultValue": ""
			} }
		},
		{
			"opcode": "setTimeLimit",
			"blockType": "COMMAND",
			"text": "set time limit of tasks to [SECONDS] seconds",
			"description": "Tasks that start afterwards, in any sprite, fail with `TIMEOUT` when they take longer, counted from when they begin to run. 0 is no limit. It is 30 seconds when a project is opened.",
			"arguments": { "SECONDS": {
				"type": "NUMBER",
				"defaultValue": "30"
			} }
		},
		{
			"opcode": "startInto",
			"blockType": "COMMAND",
			"text": "start computing [FUNCTION] for [ITEMS] arguments [ARGS] on [ENGINE] into buffer [BUFFER] then call [THEN]",
			"description": "Like the other start blocks, but keeps the results in a buffer, for up to 16,777,216 items. The items are a JSON array, `buffer [BUFFER]`, an array of TurboWarp-Arrays, or a count, where every item is its own number from 0. The function to call afterwards gets the name of the buffer as `result`, or empty text after an error. The buffer changes only when the task is done.",
			"arguments": {
				"FUNCTION": {
					"type": "STRING",
					"defaultValue": "double"
				},
				"ITEMS": {
					"type": "STRING",
					"defaultValue": "1000"
				},
				"ARGS": {
					"type": "STRING",
					"defaultValue": "{}"
				},
				"ENGINE": {
					"type": "STRING",
					"defaultValue": "auto",
					"menu": "engines"
				},
				"BUFFER": {
					"type": "STRING",
					"defaultValue": "results"
				},
				"THEN": {
					"type": "STRING",
					"defaultValue": "show result"
				}
			}
		},
		{
			"opcode": "promiseInto",
			"blockType": "REPORTER",
			"text": "start computing [FUNCTION] for [ITEMS] arguments [ARGS] on [ENGINE] into buffer [BUFFER]",
			"description": "Starts the same work and reports a promise for the name of the buffer, to use with the `await` blocks of Named Functions.",
			"arguments": {
				"FUNCTION": {
					"type": "STRING",
					"defaultValue": "double"
				},
				"ITEMS": {
					"type": "STRING",
					"defaultValue": "1000"
				},
				"ARGS": {
					"type": "STRING",
					"defaultValue": "{}"
				},
				"ENGINE": {
					"type": "STRING",
					"defaultValue": "auto",
					"menu": "engines"
				},
				"BUFFER": {
					"type": "STRING",
					"defaultValue": "results"
				}
			}
		},
		{
			"opcode": "startCollect",
			"blockType": "COMMAND",
			"text": "collect numbers of [ITEMS] where [FUNCTION] is true arguments [ARGS] on [ENGINE] into buffer [BUFFER] then call [THEN]",
			"description": "Looks at every item and puts the numbers of those for which the function returns true into a buffer. They count from 0 and come in rising order, as integers of the type u32. The length of the buffer says how many there are; it is 0 if there is none. The items are the same as for the other buffer blocks. In a table or picture, a number counts through all rows.",
			"arguments": {
				"FUNCTION": {
					"type": "STRING",
					"defaultValue": "wanted"
				},
				"ITEMS": {
					"type": "STRING",
					"defaultValue": "1000"
				},
				"ARGS": {
					"type": "STRING",
					"defaultValue": "{}"
				},
				"ENGINE": {
					"type": "STRING",
					"defaultValue": "auto",
					"menu": "engines"
				},
				"BUFFER": {
					"type": "STRING",
					"defaultValue": "found"
				},
				"THEN": {
					"type": "STRING",
					"defaultValue": "show result"
				}
			}
		},
		{
			"opcode": "promiseCollect",
			"blockType": "REPORTER",
			"text": "collect numbers of [ITEMS] where [FUNCTION] is true arguments [ARGS] on [ENGINE] into buffer [BUFFER]",
			"description": "Starts the same work and reports a promise for the name of the buffer, to use with the `await` blocks of Named Functions.",
			"arguments": {
				"FUNCTION": {
					"type": "STRING",
					"defaultValue": "wanted"
				},
				"ITEMS": {
					"type": "STRING",
					"defaultValue": "1000"
				},
				"ARGS": {
					"type": "STRING",
					"defaultValue": "{}"
				},
				"ENGINE": {
					"type": "STRING",
					"defaultValue": "auto",
					"menu": "engines"
				},
				"BUFFER": {
					"type": "STRING",
					"defaultValue": "found"
				}
			}
		},
		{
			"opcode": "setBuffer",
			"blockType": "COMMAND",
			"text": "set buffer [BUFFER] to [NUMBERS] as [TYPE]",
			"description": "Fills a buffer with the numbers of a JSON array, or a copy of another buffer or of an array of TurboWarp-Arrays. Every number has to fit into the type. Buffers are shared by all sprites and are not saved with the project.",
			"arguments": {
				"BUFFER": {
					"type": "STRING",
					"defaultValue": "numbers"
				},
				"NUMBERS": {
					"type": "STRING",
					"defaultValue": "[1,2,3]"
				},
				"TYPE": {
					"type": "STRING",
					"defaultValue": "f64",
					"menu": "numberTypes"
				}
			}
		},
		{
			"opcode": "buffer",
			"blockType": "REPORTER",
			"text": "buffer [BUFFER]",
			"description": "Names a buffer as the items of a start block, so that its numbers never become text.",
			"arguments": { "BUFFER": {
				"type": "STRING",
				"defaultValue": "numbers"
			} }
		},
		{
			"opcode": "bufferArray",
			"blockType": "REPORTER",
			"text": "copy of buffer [BUFFER] as array",
			"description": "Makes an array for the blocks of TurboWarp-Arrays and the tasks of TurboWarp-Parallel. The results for the items of a picture or a table have its rows and columns. The copy is deleted when the project stops; the buffer stays.",
			"arguments": { "BUFFER": {
				"type": "STRING",
				"defaultValue": "results"
			} }
		},
		{
			"opcode": "bufferItem",
			"blockType": "REPORTER",
			"text": "number [INDEX] (from 0) of buffer [BUFFER]",
			"description": "Reports one number, or true or false. Items are counted from 0, as in the functions. Empty text if there is none.",
			"arguments": {
				"INDEX": {
					"type": "NUMBER",
					"defaultValue": "0"
				},
				"BUFFER": {
					"type": "STRING",
					"defaultValue": "results"
				}
			}
		},
		{
			"opcode": "bufferLength",
			"blockType": "REPORTER",
			"text": "length of buffer [BUFFER]",
			"description": "Reports how many numbers a buffer has, 0 if there is no such buffer.",
			"arguments": { "BUFFER": {
				"type": "STRING",
				"defaultValue": "results"
			} }
		},
		{
			"opcode": "replaceItem",
			"blockType": "COMMAND",
			"text": "replace number [INDEX] (from 0) of buffer [BUFFER] with [VALUE]",
			"description": "Changes one number, converted to the type of the buffer. A task that already started does not see it.",
			"arguments": {
				"INDEX": {
					"type": "NUMBER",
					"defaultValue": "0"
				},
				"BUFFER": {
					"type": "STRING",
					"defaultValue": "numbers"
				},
				"VALUE": {
					"type": "NUMBER",
					"defaultValue": "1"
				}
			}
		},
		{
			"opcode": "deleteBuffer",
			"blockType": "COMMAND",
			"text": "delete buffer [BUFFER]",
			"description": "Frees the memory of a buffer.",
			"arguments": { "BUFFER": {
				"type": "STRING",
				"defaultValue": "results"
			} }
		},
		{
			"opcode": "implement",
			"blockType": "COMMAND",
			"text": "implement function [FUNCTION] in [LANGUAGE] as [SOURCE]",
			"description": "Gives a function a handwritten version: WAT for WebAssembly, WGSL for WebGPU. From then on it is used instead of the blocks by that engine, until the project is closed. Empty text removes it. After an error, which `last compute error` reports with its line, the engine refuses the function.",
			"arguments": {
				"FUNCTION": {
					"type": "STRING",
					"defaultValue": "double"
				},
				"LANGUAGE": {
					"type": "STRING",
					"defaultValue": "wat",
					"menu": "languages"
				},
				"SOURCE": {
					"type": "STRING",
					"defaultValue": "(func (param $x f64) (result f64) (f64.mul (local.get $x) (f64.const 2)))"
				}
			}
		},
		{
			"opcode": "compare",
			"blockType": "REPORTER",
			"text": "first difference between the blocks of [FUNCTION] and [ENGINE] for [ITEMS] arguments [ARGS] tolerance [TOLERANCE]",
			"description": "Waits while the items are worked out twice: from the blocks in JavaScript, and with the engine, handwritten if there is such a version. Reports empty text if all results agree, otherwise JSON such as `{\"item\":3,\"blocks\":5,\"engine\":6}` or `{\"error\":\"…\"}`. The tolerance is relative for results larger than 1; use about 0.00001 for WebGPU with fractions.",
			"arguments": {
				"FUNCTION": {
					"type": "STRING",
					"defaultValue": "double"
				},
				"ITEMS": {
					"type": "STRING",
					"defaultValue": "1000"
				},
				"ARGS": {
					"type": "STRING",
					"defaultValue": "{}"
				},
				"ENGINE": {
					"type": "STRING",
					"defaultValue": "wasm",
					"menu": "compared"
				},
				"TOLERANCE": {
					"type": "NUMBER",
					"defaultValue": "0"
				}
			}
		},
		{
			"opcode": "convertNumber",
			"blockType": "REPORTER",
			"text": "convert [VALUE] to [TYPE]",
			"description": "Reports a number in another type: i32 or u32 (32-bit integers: the fraction is cut off and the rest wraps around), f32 (rounded to 32 bits), or f64 (unchanged). In a converted function it also decides the type that the engine computes with; anywhere else it works the same way.",
			"arguments": {
				"VALUE": {
					"type": "NUMBER",
					"defaultValue": "0"
				},
				"TYPE": {
					"type": "STRING",
					"defaultValue": "i32",
					"menu": "numberTypes"
				}
			}
		},
		{
			"opcode": "bitwise",
			"blockType": "REPORTER",
			"text": "[A] [OPERATION] [B] in [TYPE]",
			"description": "Converts both numbers to 32-bit integers and combines their bits, or shifts those of A by B places (0 to 31). In u32 the result is never negative, and >> fills with zeros; in i32 it keeps the sign.",
			"arguments": {
				"A": {
					"type": "NUMBER",
					"defaultValue": "6"
				},
				"OPERATION": {
					"type": "STRING",
					"defaultValue": "AND",
					"menu": "bitOperations"
				},
				"B": {
					"type": "NUMBER",
					"defaultValue": "3"
				},
				"TYPE": {
					"type": "STRING",
					"defaultValue": "i32",
					"menu": "integerTypes"
				}
			}
		},
		{
			"opcode": "canConvert",
			"blockType": "BOOLEAN",
			"text": "can function [FUNCTION] be converted?",
			"description": "Reports whether the blocks of a function can be converted. If not, `last compute error` names the block in the way.",
			"arguments": { "FUNCTION": {
				"type": "STRING",
				"defaultValue": "double"
			} }
		},
		{
			"opcode": "lastError",
			"blockType": "REPORTER",
			"text": "last compute error",
			"description": "Reports why the last start or conversion check failed, or empty text.",
			"arguments": {}
		}
	],
	menus: {
		"engines": {
			"acceptReporters": true,
			"items": [
				{
					"text": "auto",
					"value": "auto"
				},
				{
					"text": "WebAssembly",
					"value": "wasm"
				},
				{
					"text": "JavaScript",
					"value": "js"
				},
				{
					"text": "WebGPU",
					"value": "webgpu"
				}
			]
		},
		"taskInfo": {
			"acceptReporters": true,
			"items": [
				"state",
				"progress",
				"engine",
				"time",
				"error"
			]
		},
		"numberTypes": {
			"acceptReporters": false,
			"items": [
				"i32",
				"u32",
				"f32",
				"f64"
			]
		},
		"integerTypes": {
			"acceptReporters": false,
			"items": ["i32", "u32"]
		},
		"bitOperations": {
			"acceptReporters": false,
			"items": [
				"AND",
				"OR",
				"XOR",
				"<<",
				">>"
			]
		},
		"languages": {
			"acceptReporters": true,
			"items": [{
				"text": "WAT",
				"value": "wat"
			}, {
				"text": "WGSL",
				"value": "wgsl"
			}]
		},
		"compared": {
			"acceptReporters": true,
			"items": [{
				"text": "WebAssembly",
				"value": "wasm"
			}, {
				"text": "WebGPU",
				"value": "webgpu"
			}]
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
function typeOf$1(expression) {
	switch (expression.op) {
		case "param":
		case "local":
		case "call":
		case "convert":
		case "bits": return expression.type;
		case "true":
		case "false":
		case "lt":
		case "gt":
		case "equals":
		case "and":
		case "or":
		case "not": return "bool";
		case "outer":
		case "read":
		case "size": return "num";
		case "checked": return typeOf$1(expression.value);
		default: return expression.type ?? "num";
	}
}
// src/scratch-math.ts
/** `mod` of the VM: the sign follows the divisor. */
function scratchMod(left, right) {
	const rest = left % right;
	return rest / right < 0 ? rest + right : rest;
}
var degrees = (value) => Math.PI * value / 180;
var tenDigits = (value) => Math.round(value * 1e10) / 1e10;
/** The math blocks, with the formulas of the VM so that every engine reports the same digits. */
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
/** Brings a number into a type. The blocks and the JavaScript engine use the same, so they agree. */
var fit = {
	num: (value) => value,
	f32: Math.fround,
	i32: (value) => value | 0,
	u32: (value) => value >>> 0
};
/** Works on 32 bits. Only `right` depends on the type before the result is brought into it. */
function bitOperation(name, type, left, right) {
	switch (name) {
		case "and": return fit[type](left & right);
		case "or": return fit[type](left | right);
		case "xor": return fit[type](left ^ right);
		case "left": return fit[type](left << right);
		case "right": return type === "i32" ? left >> right : left >>> right;
	}
}
// src/buffers.ts
/** Numbers in one buffer. Up to here WebGPU can tell the places apart. TurboWarp-Arrays limits all arrays together. */
var MAX_BUFFER = 2 ** 24;
var ARRAYS = {
	num: Float64Array,
	f32: Float32Array,
	i32: Int32Array,
	u32: Uint32Array,
	bool: Uint8Array
};
/**
* Numbers kept by name, outside the lists of the project, so that many of them never become text. They are in the table
* of TurboWarp-Arrays. But nobody else gets their references, so that only these blocks change them.
*/
var Buffers = class {
	constructor(arrays) {
		this.arrays = arrays;
		this.all = /* @__PURE__ */ new Map();
	}
	get(name) {
		const entry = this.all.get(name);
		if (!entry) return void 0;
		const { array, shape } = this.arrays.read(entry.ref);
		return {
			type: entry.type,
			numbers: array,
			shape
		};
	}
	/** What an array of TurboWarp-Arrays holds now. */
	given(value) {
		const { array, shape } = this.arrays.read(this.arrays.parse(value));
		if (array instanceof BigInt64Array || array instanceof BigUint64Array) throw new ComputeError("INVALID_INPUT", "Integers of 64 bits cannot be computed with.");
		return {
			type: array instanceof Int32Array ? "i32" : array instanceof Uint32Array ? "u32" : void 0,
			numbers: array,
			shape
		};
	}
	/** Copies the numbers, which have to fit into the type. */
	set(name, type, numbers, shape) {
		if (numbers.length > MAX_BUFFER) throw new ComputeError("LIMIT", `${numbers.length} numbers are more than the ${MAX_BUFFER} a buffer can take.`);
		const made = new ARRAYS[type](numbers);
		const old = this.all.get(name);
		const before = old && this.arrays.read(old.ref);
		this.delete(name);
		try {
			this.all.set(name, {
				type,
				ref: this.arrays.adopt(made, {
					shape,
					keep: "project"
				}),
				length: made.length
			});
		} catch (error) {
			if (before) this.all.set(name, {
				...old,
				ref: this.arrays.adopt(before.array, {
					shape: before.shape,
					keep: "project"
				})
			});
			throw error;
		}
	}
	/** A copy for the blocks of TurboWarp-Arrays and other extensions. It ends with the run, as all arrays of blocks do. */
	toArray(name, owner) {
		const buffer = this.get(name);
		if (!buffer) throw noBuffer(name);
		return this.arrays.adopt(buffer.numbers.slice(), {
			shape: buffer.shape,
			owner
		});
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
// src/read-arrays.ts
/** A place is a 32-bit fraction on a GPU, which holds every whole number only up to here. */
var GPU_LENGTH = 2 ** 24;
/** What every WebGPU device can bind at once. */
var GPU_BYTES = 134217728;
var KINDS = {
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
/** Checks an array and copies it, so that later changes do not reach the task. */
function snapshot({ name, table, picture }, { numbers, shape }, gpu, copied) {
	const invalid = (reason) => new ComputeError("INVALID_INPUT", `The array ${name} ${reason}`);
	const size = (wanted) => wanted.join(" x ");
	if (table && shape.length !== 2) throw invalid(`has ${size(shape)} numbers, and so no rows and columns.`);
	if (picture && (shape.length !== 3 || shape[2] !== 4)) throw invalid(`has ${size(shape)} numbers, which is not a picture.`);
	if (copied) return copied;
	const kind = KINDS[Object.prototype.toString.call(numbers).slice(8, -1)];
	if (gpu && numbers.length > GPU_LENGTH) throw new ComputeError("LIMIT", `The array ${name} has more than the ${GPU_LENGTH} numbers that WebGPU can count.`);
	if ([
		"f64",
		"f32",
		"i32",
		"u32"
	].includes(kind)) {
		const whole = gpu ? GPU_LENGTH : Infinity;
		for (let index = 0; index < numbers.length; index++) {
			const value = numbers[index];
			if (!Number.isFinite(value)) throw invalid(`holds ${value} at ${index} (from 0), which is not a finite number.`);
			if (gpu && (Number.isInteger(value) ? Math.abs(value) > whole : !Number.isFinite(Math.fround(value)))) throw invalid(`holds ${value} at ${index} (from 0). WebGPU works with 32-bit numbers, which hold whole numbers only up to ${GPU_LENGTH}.`);
		}
	}
	return {
		kind,
		numbers: numbers.slice(),
		rows: shape[0],
		columns: shape[1] ?? 1
	};
}
/** Gives each array its address. Functions of two sprites can read the same one, which is there only once then. */
function layOut(arrays, sizeOf) {
	const known = /* @__PURE__ */ new Map();
	let size = 0;
	return {
		addresses: arrays.map((array) => {
			const found = known.get(array.numbers);
			if (found !== void 0) return found;
			const address = size;
			known.set(array.numbers, address);
			size += sizeOf(array);
			return address;
		}),
		size
	};
}
function checkGpuBytes(arrays) {
	const bytes = layOut(arrays, gpuWords).size * 4;
	if (bytes > GPU_BYTES) throw new ComputeError("LIMIT", `The arrays that the function reads take ${bytes} bytes, more than the ${GPU_BYTES} for WebGPU.`);
}
/** How many numbers of an array share 32 bits on a GPU. */
var perWord = (kind) => kind === "u8" || kind === "i8" ? 4 : kind === "u16" || kind === "i16" ? 2 : 1;
var gpuWords = ({ kind, numbers }) => Math.ceil(numbers.length / perWord(kind));
// src/wat.ts
/**
* Assembles handwritten functions in the WebAssembly text format. Only functions of numbers are taken: no
* import, memory, table or global, so what they give depends on their arguments alone.
*/
var TYPE_CODES = {
	i32: 127,
	i64: 126,
	f32: 125,
	f64: 124
};
/** A number without a type has 64 bits. */
var WAT_TYPES = {
	num: "f64",
	f32: "f32",
	i32: "i32",
	u32: "i32",
	bool: "i32"
};
var signatureText = (params, result) => `(${params.join(", ")}) -> ${result || "nothing"}`;
var isList = (item) => item !== void 0 && "items" in item;
function compileError(message, line) {
	return new ComputeError("COMPILE", line === void 0 ? message : `Line ${line}: ${message}`, line === void 0 ? {} : { line });
}
/** Opcodes in the order of their numbers. */
var OPCODES = /* @__PURE__ */ new Map();
function number(first, prefix, names) {
	names.split(" ").forEach((name, index) => OPCODES.set(prefix + name, [first + index]));
}
for (const [type, tests, work] of [[
	"i32",
	69,
	103
], [
	"i64",
	80,
	121
]]) {
	number(tests, `${type}.`, "eqz eq ne lt_s lt_u gt_s gt_u le_s le_u ge_s ge_u");
	number(work, `${type}.`, "clz ctz popcnt add sub mul div_s div_u rem_s rem_u and or xor shl shr_s shr_u rotl rotr");
}
for (const [type, tests, work] of [[
	"f32",
	91,
	139
], [
	"f64",
	97,
	153
]]) {
	number(tests, `${type}.`, "eq ne lt gt le ge");
	number(work, `${type}.`, "abs neg ceil floor trunc nearest sqrt add sub mul div min max copysign");
}
number(167, "", "i32.wrap_i64 i32.trunc_f32_s i32.trunc_f32_u i32.trunc_f64_s i32.trunc_f64_u i64.extend_i32_s i64.extend_i32_u i64.trunc_f32_s i64.trunc_f32_u i64.trunc_f64_s i64.trunc_f64_u f32.convert_i32_s f32.convert_i32_u f32.convert_i64_s f32.convert_i64_u f32.demote_f64 f64.convert_i32_s f64.convert_i32_u f64.convert_i64_s f64.convert_i64_u f64.promote_f32 i32.reinterpret_f32 i64.reinterpret_f64 f32.reinterpret_i32 f64.reinterpret_i64 i32.extend8_s i32.extend16_s i64.extend8_s i64.extend16_s i64.extend32_s");
["i32", "i64"].forEach((to, high) => [
	"f32_s",
	"f32_u",
	"f64_s",
	"f64_u"
].forEach((from, low) => OPCODES.set(`${to}.trunc_sat_${from}`, [252, high * 4 + low])));
for (const [name, code] of [
	["unreachable", 0],
	["nop", 1],
	["return", 15],
	["drop", 26],
	["select", 27]
]) OPCODES.set(name, [code]);
var WITH_INDEX = {
	br: 12,
	br_if: 13,
	call: 16,
	"local.get": 32,
	"local.set": 33,
	"local.tee": 34
};
var BLOCKS = {
	block: 2,
	loop: 3,
	if: 4
};
var ELSE$1 = 5;
var END$1 = 11;
var VOID$1 = 64;
var BR_TABLE = 14;
var MAX_DEPTH$1 = 500;
function assembleWat(source) {
	let items = parse$1(source);
	const [first] = items;
	if (items.length === 1 && isList(first) && textOf(first.items[0]) === "module") items = first.items.slice(1);
	const functions = items.map((item) => {
		if (!isList(item) || textOf(item.items[0]) !== "func") throw compileError(`Only (func …) can stand here, not ${isList(item) ? textOf(item.items[0]) ?? "(" : item.text}.`, item.line);
		return declare(item);
	});
	const names = nameIndex(functions.map(({ made }) => made), "function");
	for (const { made, body, locals } of functions) new Assembler(made, locals, names).run(body);
	return functions.map(({ made }) => made);
}
function parse$1(source) {
	const top = [];
	const open = [];
	let line = 1;
	const token = /\(;|;;[^\n]*|[()]|"(?:[^"\\\n]|\\.)*"|\n|[^\S\n]+|[^\s()";]+|./gu;
	for (let match = token.exec(source); match; match = token.exec(source)) {
		const [text] = match;
		if (text === "\n") line++;
		else if (text === "(;") {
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
		} else if (text === "(") {
			const list = {
				items: [],
				line
			};
			(open.at(-1)?.items ?? top).push(list);
			open.push(list);
			if (open.length > MAX_DEPTH$1) throw compileError("The brackets are nested too deeply.", line);
		} else if (text === ")") {
			if (!open.pop()) throw compileError("This ) has no (.", line);
		} else if (!/^(?:\s|;;)/u.test(text)) (open.at(-1)?.items ?? top).push({
			text,
			line
		});
	}
	const left = open.at(-1);
	if (left) throw compileError("This ( has no ).", left.line);
	return top;
}
var textOf = (item) => item && "text" in item ? item.text : void 0;
function typeOf(item) {
	const text = textOf(item);
	if (text !== void 0 && Object.hasOwn(TYPE_CODES, text)) return text;
	throw compileError(`A type must be i32, i64, f32 or f64, not ${text ?? "("}.`, item.line);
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
	const made = {
		name: void 0,
		line,
		params: [],
		results: [],
		locals: [],
		code: [],
		lines: []
	};
	if (textOf(rest[0])?.startsWith("$")) made.name = textOf(rest.shift());
	const names = [];
	const order = [
		"export",
		"param",
		"result",
		"local"
	];
	let reached = 0;
	for (; isList(rest[0]); rest.shift()) {
		const [head, ...parts] = rest[0].items;
		const at = order.indexOf(textOf(head) ?? "");
		if (at < 0) break;
		if (at < reached) throw compileError(`(${order[at]} …) must come before (${order[reached]} …).`, rest[0].line);
		reached = at;
		if (at === 0) continue;
		const name = at !== 2 && textOf(parts[0])?.startsWith("$") ? textOf(parts.shift()) : void 0;
		if (name !== void 0 && parts.length !== 1) throw compileError(`${name} needs one type.`, rest[0].line);
		const types = parts.map(typeOf);
		(at === 1 ? made.params : at === 2 ? made.results : made.locals).push(...types);
		if (at !== 2) names.push(...types.map(() => ({
			name,
			line: rest[0].line
		})));
	}
	return {
		made,
		body: rest,
		locals: nameIndex(names, "local variable")
	};
}
var Assembler = class {
	constructor(made, locals, functions) {
		this.made = made;
		this.locals = locals;
		this.functions = functions;
		this.labels = [];
		this.items = [];
		this.at = 0;
	}
	run(body) {
		this.sequence(body, this.made.line);
	}
	emit(line, ...code) {
		this.made.lines.push({
			at: this.made.code.length,
			line
		});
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
			const { text } = item;
			if (Object.hasOwn(BLOCKS, text)) {
				this.begin(item);
				open.push({
					line: item.line,
					canElse: text === "if"
				});
			} else if (text === "else" || text === "end") {
				const block = open.at(-1);
				if (!block || text === "else" && !block.canElse) throw compileError(`This ${text} belongs to no block.`, item.line);
				if (textOf(items[this.at])?.startsWith("$") && textOf(items[this.at++]) !== this.labels.at(-1)) throw compileError(`This ${text} names another block.`, item.line);
				if (text === "else") {
					block.canElse = false;
					this.emit(item.line, ELSE$1);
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
		let type = VOID$1;
		const next = this.items[this.at];
		if (isList(next) && textOf(next.items[0]) === "result") {
			if (next.items.length !== 2) throw compileError("A block has one result at most.", next.line);
			type = TYPE_CODES[typeOf(next.items[1])];
			this.at++;
		}
		this.emit(head.line, BLOCKS[head.text], type);
	}
	finish(line) {
		this.labels.pop();
		this.emit(line, END$1);
	}
	folded(list) {
		const [head, ...rest] = list.items;
		if (!head || isList(head)) throw compileError("An instruction must stand after (.", list.line);
		if (!Object.hasOwn(BLOCKS, head.text)) {
			const operands = rest.filter(isList);
			const from = rest.findIndex(isList);
			if (from >= 0 && rest.slice(from).some((item) => !isList(item))) throw compileError(`What ${head.text} works on must be in brackets.`, list.line);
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
			if (then < 0) throw compileError("This if has no (then …).", list.line);
			const label = textOf(rest[0])?.startsWith("$") ? 1 : 0;
			const start = label + (rest[label] && isPart(rest[label], "result") ? 1 : 0);
			this.sequence(rest.slice(start, then), list.line);
			this.begin(head);
			const otherwise = rest[then + 1];
			if (rest.length > then + 2 || otherwise && !isPart(otherwise, "else")) throw compileError("After (then …) there can only be one (else …).", list.line);
			this.sequence(rest[then].items.slice(1), list.line);
			if (otherwise) {
				this.emit(otherwise.line, ELSE$1);
				this.sequence(otherwise.items.slice(1), otherwise.line);
			}
		}
		this.finish(list.line);
		[this.items, this.at] = outer;
	}
	/** One instruction. What follows it is given when it is folded, and otherwise read from the row. */
	plain({ text, line }, operands, given) {
		const next = () => {
			const item = given ? given.shift() : this.items[this.at++];
			if (!item || isList(item)) throw compileError(`Something is missing after ${text}.`, line);
			return item;
		};
		let code;
		const simple = OPCODES.get(text);
		if (simple) code = simple;
		else if (Object.hasOwn(WITH_INDEX, text)) code = [WITH_INDEX[text], ...unsigned(this.index(text, next()))];
		else if (text === "br_table") {
			const isTarget = (item) => /^(?:\$|\d)/u.test(textOf(item) ?? "");
			const targets = [this.index("br", next())];
			while (isTarget(given ? given[0] : this.items[this.at])) targets.push(this.index("br", next()));
			code = [
				BR_TABLE,
				...unsigned(targets.length - 1),
				...targets.flatMap(unsigned)
			];
		} else if (/^[if](?:32|64)\.const$/u.test(text)) code = constant(text.slice(0, 3), next());
		else throw compileError(`${text} cannot be used here.`, line);
		if (given?.length) throw compileError(`${given[0].text} cannot stand after ${text}.`, line);
		for (const operand of operands) this.folded(operand);
		this.emit(line, ...code);
	}
	index(instruction, { text, line }) {
		if (/^\d+$/u.test(text)) return Number(text) >>> 0;
		const found = instruction === "call" ? this.functions.get(text) : instruction.startsWith("local") ? this.locals.get(text) : this.labels.includes(text) ? this.labels.length - 1 - this.labels.lastIndexOf(text) : void 0;
		if (found === void 0) throw compileError(`There is no ${text} here.`, line);
		return found;
	}
};
function constant(type, { text, line }) {
	const plain = text.replace(/(?<=[\da-f])_(?=[\da-f])/giu, "");
	const wrong = () => compileError(`${text} is not a number of the type ${type}.`, line);
	if (type === "i32" || type === "i64") {
		const match = /^([+-]?)(\d+|0x[\da-f]+)$/iu.exec(plain);
		if (!match) throw wrong();
		const bits = type === "i32" ? 32 : 64;
		const value = BigInt(match[2]) * (match[1] === "-" ? -1n : 1n);
		if (value < -(1n << BigInt(bits - 1)) || value >= 1n << BigInt(bits)) throw wrong();
		return [type === "i32" ? 65 : 66, ...signed(BigInt.asIntN(bits, value))];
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
	for (;;) {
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
var VOID = 64;
var GET = 32;
var SET = 33;
var TEE = 34;
var CALL = 16;
var END = 11;
var RETURN = 15;
var UNREACHABLE = 0;
var BLOCK = 2;
var LOOP = 3;
var IF = 4;
var ELSE = 5;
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
var NATIVE = {
	abs: 153,
	ceiling: 155,
	floor: 156,
	sqrt: 159
};
var ARITHMETIC$1 = {
	add: F64_ADD,
	subtract: F64_SUB,
	multiply: 162,
	divide: 163
};
var COMPARISON$1 = {
	lt: F64_LT,
	gt: F64_GT,
	equals: F64_EQ
};
var PROMOTE = 187;
var DEMOTE = 182;
var F32_EQ = 91;
var F32_NE = 92;
var NATIVE32 = {
	abs: 139,
	ceiling: 141,
	floor: 142,
	sqrt: 145
};
var ARITHMETIC32 = {
	add: 146,
	subtract: 147,
	multiply: 148,
	divide: 149
};
var I32_NE = 71;
var I32_LT = 72;
var I32_SUB = 107;
var I32_XOR = 115;
var I32_REM = 111;
var U32_REM = 112;
var INTEGER = {
	add: I32_ADD,
	subtract: I32_SUB,
	multiply: 108
};
var INTEGER_COMPARISON = {
	i32: {
		lt: I32_LT,
		gt: 74,
		equals: 70
	},
	u32: {
		lt: 73,
		gt: 75,
		equals: 70
	}
};
var BITS$1 = {
	and: I32_AND,
	or: I32_OR,
	xor: I32_XOR,
	left: 116
};
var F64_ABS = 153;
var I32_OF_F64 = 170;
var U32_OF_F64 = 171;
var F64_OF_U32 = 184;
/** From a type to f64. A boolean is 1 or 0. */
var TO_F64 = {
	num: [],
	f32: [PROMOTE],
	i32: [F64_OF_I32],
	u32: [F64_OF_U32],
	bool: [F64_OF_I32]
};
/** Only for values that are known to fit. */
var OF_F64 = {
	num: [],
	f32: [DEMOTE],
	i32: [I32_OF_F64],
	u32: [U32_OF_F64],
	bool: [I32_OF_F64]
};
/** Instructions that load a number of an array and make it f64, with the bytes it takes as a power of 2. */
var LOADS = {
	f64: {
		size: 3,
		code: [
			43,
			3,
			0
		]
	},
	f32: {
		size: 2,
		code: [
			42,
			2,
			0,
			PROMOTE
		]
	},
	i32: {
		size: 2,
		code: [
			40,
			2,
			0,
			F64_OF_I32
		]
	},
	u32: {
		size: 2,
		code: [
			40,
			2,
			0,
			F64_OF_U32
		]
	},
	i16: {
		size: 1,
		code: [
			46,
			1,
			0,
			F64_OF_I32
		]
	},
	u16: {
		size: 1,
		code: [
			47,
			1,
			0,
			F64_OF_I32
		]
	},
	i8: {
		size: 0,
		code: [
			44,
			0,
			0,
			F64_OF_I32
		]
	},
	u8: {
		size: 0,
		code: [
			45,
			0,
			0,
			F64_OF_I32
		]
	}
};
var ARRAY_GLOBALS = [
	"address",
	"length",
	"rows",
	"columns"
];
function compileWasm(kernel) {
	const { program, bindings, arrays = [] } = kernel;
	if (isHandwritten(program)) return compileHandwritten({
		program,
		bindings
	});
	const imported = [];
	const importIndex = (name, arity, apply) => {
		const found = imported.findIndex((entry) => entry.name === name);
		return found >= 0 ? found : imported.push({
			name,
			arity,
			apply
		}) - 1;
	};
	const functions = [...program.functions, program];
	const compileAll = () => functions.map((body) => ({
		params: body.params.map(({ type }) => wasmType(type)),
		results: [wasmType(body.result)],
		body: compileFunction(body, importIndex, (index) => imported.length + index, program.outer, arrays)
	}));
	compileAll();
	return {
		bytes: assemble(kernel, compileAll(), imported, functions.length - 1, program.outer),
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
	return {
		bytes: assemble({
			program,
			bindings
		}, compiled, [], at, 0, map),
		imports: {},
		lineAt(offset) {
			let end = map.end;
			for (let index = functions.length - 1; index >= 0; index--) {
				const start = end - compiled[index].body.length;
				const { code, lines, line: first } = functions[index];
				if (offset >= start) return lines.filter(({ at: from }) => end - 1 - code.length + from <= offset).at(-1)?.line ?? first;
				end = start;
			}
		}
	};
}
/** Checks the source of a handwritten function without running it. */
function checkWat(program) {
	const { bytes, lineAt } = compileWasm({
		program,
		bindings: program.params.map((_, arg) => ({ arg }))
	});
	if (WebAssembly.validate(bytes)) return;
	let message = "The function is not valid WebAssembly.";
	try {
		new WebAssembly.Module(bytes);
	} catch (error) {
		message = String(error.message);
	}
	const offset = /@\+(\d+)/u.exec(message)?.[1];
	throw compileError(message.replace(/^.*?failed: /u, "").replace(/ @\+\d+$/u, ""), offset === void 0 ? void 0 : lineAt?.(Number(offset)));
}
var wasmType = (type) => type === "num" ? F64 : type === "f32" ? F32 : I32;
/** Puts `map` after the functions. The end of the last function is noted in `place`. */
function assemble({ program: { params, result }, bindings, arrays = [] }, functions, imported, kernel, outerCount, place) {
	const argCount = bindings.reduce((most, binding) => typeof binding === "object" ? Math.max(most, binding.arg + 1) : most, 0);
	const at = 4 + argCount + outerCount;
	const outer = Array.from({ length: outerCount }, (_, index) => index);
	const position = [
		GET,
		1,
		GET,
		...u32(at),
		F64_OF_I32,
		F64_ADD
	];
	const pass = bindings.flatMap((binding, index) => {
		return [...binding === "index" ? position : binding === "item" ? [
			GET,
			2,
			43,
			3,
			0
		] : [GET, ...u32(4 + binding.arg)], ...OF_F64[params[index].type]];
	});
	const advance = (local, by) => [
		GET,
		...u32(local),
		I32_CONST,
		by,
		I32_ADD,
		SET,
		...u32(local)
	];
	const checked = !place || !["num", "f32"].includes(result) ? [] : [
		TEE,
		...u32(at + 1),
		GET,
		...u32(at + 1),
		F64_SUB,
		...f64(0),
		F64_NE,
		IF,
		VOID,
		UNREACHABLE,
		END,
		GET,
		...u32(at + 1)
	];
	const mapBody = functionBody([I32, F64], [
		...outer.flatMap((index) => [
			GET,
			...u32(4 + argCount + index),
			36,
			...u32(1 + index)
		]),
		BLOCK,
		VOID,
		LOOP,
		VOID,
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
		END,
		END
	]);
	const types = [
		functionType([F64], [F64]),
		functionType([F64, F64], [F64]),
		...functions.map((made) => functionType(made.params, made.results)),
		functionType([
			I32,
			F64,
			I32,
			I32,
			...Array(argCount + outerCount).fill(F64)
		], [])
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
		...section(2, imported.map(({ name, arity }) => [
			...text("m"),
			...text(name),
			0,
			arity - 1
		])),
		...section(3, [...functions, "map"].map((_, index) => u32(2 + index))),
		...section(5, [[0, 1]]),
		...section(6, [
			[
				I32,
				1,
				I32_CONST,
				0,
				END
			],
			...outer.map(() => [
				F64,
				1,
				...f64(0),
				END
			]),
			...Array.from({ length: 1 + arrays.length * ARRAY_GLOBALS.length }, () => [
				I32,
				1,
				I32_CONST,
				0,
				END
			])
		]),
		...section(7, [
			[
				...text("map"),
				0,
				...u32(imported.length + functions.length)
			],
			[
				...text("memory"),
				2,
				0
			],
			[
				...text("at"),
				3,
				0
			],
			[
				...text("outside"),
				3,
				...u32(1 + outerCount)
			],
			...arrays.flatMap((_, array) => ARRAY_GLOBALS.map((name, index) => [
				...text(`${name}${array}`),
				3,
				...u32(arrayGlobal(outerCount, array, index))
			]))
		]),
		...section(10, [...functions.map(({ body }) => body), mapBody])
	]);
	if (place) place.end = bytes.length - mapBody.length;
	return bytes;
}
var arrayGlobal = (outerCount, array, index) => 2 + outerCount + array * ARRAY_GLOBALS.length + index;
function compileFunction({ params, locals, body }, importIndex, functionIndex, outerCount, arrays) {
	const firstLocal = params.length;
	const x = firstLocal + locals.length, y = x + 1, z = x + 2, single = x + 3, m = x + 4, n = x + 5;
	let counters = 0;
	/** The value, or a stop. x - x is 0 for every finite number and nothing else. */
	const finite = (node) => {
		const value = expression(node);
		if (typeOf$1(node) === "f32") return [
			...value,
			TEE,
			...u32(single),
			GET,
			...u32(single),
			ARITHMETIC32.subtract,
			...f32(0),
			F32_NE,
			IF,
			VOID,
			UNREACHABLE,
			END,
			GET,
			...u32(single)
		];
		if (typeOf$1(node) !== "num") return value;
		return [
			...value,
			TEE,
			...u32(x),
			GET,
			...u32(x),
			F64_SUB,
			...f64(0),
			F64_NE,
			IF,
			VOID,
			UNREACHABLE,
			END,
			GET,
			...u32(x)
		];
	};
	/** The value, or 0 for one that is not a number. */
	const usable = (value) => {
		const code = expression(value);
		if (alwaysNumber(value)) return code;
		if (typeOf$1(value) === "f32") return [
			...code,
			SET,
			...u32(single),
			GET,
			...u32(single),
			...f32(0),
			GET,
			...u32(single),
			GET,
			...u32(single),
			F32_EQ,
			SELECT
		];
		return [
			...code,
			SET,
			...u32(x),
			GET,
			...u32(x),
			...f64(0),
			GET,
			...u32(x),
			GET,
			...u32(x),
			F64_EQ,
			SELECT
		];
	};
	const arrayInfo = (array, what) => [35, ...u32(arrayGlobal(outerCount, array, ARRAY_GLOBALS.indexOf(what)))];
	/** A place as an integer, or a stop if there is none. What is no number fails every comparison. */
	const place = (at, array, limit) => [
		...expression(at),
		TEE,
		...u32(x),
		...f64(0),
		F64_GE,
		GET,
		...u32(x),
		...arrayInfo(array, limit),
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
		VOID,
		I32_CONST,
		1,
		36,
		...u32(1 + outerCount),
		UNREACHABLE,
		END,
		GET,
		...u32(x),
		U32_OF_F64
	];
	/** The same as f64, for what has no form of its own for 32 bits. */
	const wide = (value) => [...usable(value), ...TO_F64[typeOf$1(value)]];
	function expression(node) {
		switch (node.op) {
			case "const": return node.type === "f32" ? f32(node.value) : node.type === "i32" || node.type === "u32" ? i32(node.value) : f64(node.value);
			case "true": return [I32_CONST, 1];
			case "false": return [I32_CONST, 0];
			case "param": return [GET, ...u32(node.index)];
			case "local": return [GET, ...u32(firstLocal + node.index)];
			case "number": return [...expression(node.value), ...isInteger(typeOf$1(node)) ? [] : [F64_OF_I32, ...OF_F64[typeOf$1(node)]]];
			case "convert": return convert(node.value, node.type);
			case "outer": return [35, ...u32(1 + node.index)];
			case "size": return [...arrayInfo(node.array, node.what), F64_OF_U32];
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
					...channel === void 0 ? [] : [
						I32_CONST,
						2,
						BITS$1.left,
						I32_CONST,
						channel,
						I32_ADD
					],
					I32_CONST,
					size,
					BITS$1.left,
					I32_ADD,
					...load
				];
			}
			case "checked": return [...finite(node.value), ...!node.whole ? [] : typeOf$1(node) === "f32" ? [
				NATIVE32.floor,
				GET,
				...u32(single),
				F32_NE,
				IF,
				VOID,
				UNREACHABLE,
				END,
				GET,
				...u32(single)
			] : [
				NATIVE.floor,
				GET,
				...u32(x),
				F64_NE,
				IF,
				VOID,
				UNREACHABLE,
				END,
				GET,
				...u32(x)
			]];
			case "call": return [
				...node.args.flatMap(expression),
				CALL,
				...u32(functionIndex(node.index))
			];
			case "not": return [...expression(node.value), I32_EQZ];
			case "and": return [
				...expression(node.left),
				...expression(node.right),
				I32_AND
			];
			case "or": return [
				...expression(node.left),
				...expression(node.right),
				I32_OR
			];
			case "add":
			case "subtract":
			case "multiply":
			case "divide": return [
				...usable(node.left),
				...usable(node.right),
				isInteger(typeOf$1(node)) && node.op !== "divide" ? INTEGER[node.op] : typeOf$1(node) === "f32" ? ARITHMETIC32[node.op] : ARITHMETIC$1[node.op]
			];
			case "mod": {
				const type = typeOf$1(node);
				if (type === "u32") return [
					...expression(node.left),
					...expression(node.right),
					U32_REM
				];
				if (type === "i32") return [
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
				return [
					...wide(node.left),
					...wide(node.right),
					CALL,
					...u32(importIndex("mod", 2, scratchMod)),
					...OF_F64[type]
				];
			}
			case "bits": return [
				...expression(node.left),
				...expression(node.right),
				node.name === "right" ? node.type === "i32" ? 117 : 118 : BITS$1[node.name]
			];
			case "math": {
				const type = typeOf$1(node);
				if (isInteger(type)) return [
					I32_CONST,
					0,
					...expression(node.value),
					TEE,
					...u32(n),
					I32_SUB,
					GET,
					...u32(n),
					GET,
					...u32(n),
					I32_CONST,
					0,
					I32_LT,
					SELECT
				];
				const native = (type === "f32" ? NATIVE32 : NATIVE)[node.name];
				if (native !== void 0) return [...usable(node.value), native];
				if (node.name === "round") return [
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
					...f64(.5),
					F64_GE,
					SELECT,
					GET,
					...u32(y),
					F64_COPYSIGN,
					...OF_F64[type]
				];
				return [
					...wide(node.value),
					CALL,
					...u32(importIndex(node.name, 1, scratchMath[node.name])),
					...OF_F64[type]
				];
			}
			case "lt":
			case "gt":
			case "equals": {
				const type = typeOf$1(node.left);
				if (isInteger(type)) return [
					...expression(node.left),
					...expression(node.right),
					INTEGER_COMPARISON[type][node.op]
				];
				const code = [
					...expression(node.left),
					...TO_F64[type],
					...expression(node.right),
					...TO_F64[type]
				];
				if (alwaysNumber(node.left) && alwaysNumber(node.right)) return [...code, COMPARISON$1[node.op]];
				return [
					...code,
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
					VOID,
					UNREACHABLE,
					END,
					GET,
					...u32(x),
					GET,
					...u32(y),
					COMPARISON$1[node.op]
				];
			}
		}
	}
	function convert(value, type) {
		const from = typeOf$1(value);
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
				ELSE,
				GET,
				...u32(x),
				CALL,
				...u32(importIndex("i32", 1, fit.i32)),
				I32_OF_F64,
				END
			];
		}
		return from === type ? expression(value) : [
			...expression(value),
			...TO_F64[from],
			...OF_F64[type]
		];
	}
	const stack = (statements) => statements.flatMap(statement);
	function statement(node) {
		switch (node.op) {
			case "set": return [
				...expression(node.value),
				SET,
				...u32(firstLocal + node.index)
			];
			case "if": return [
				...expression(node.condition),
				IF,
				VOID,
				...stack(node.then),
				...node.otherwise.length ? [ELSE, ...stack(node.otherwise)] : [],
				END
			];
			case "until": return [
				BLOCK,
				VOID,
				LOOP,
				VOID,
				...expression(node.condition),
				BR_IF,
				1,
				...stack(node.body),
				BR,
				0,
				END,
				END
			];
			case "repeat": {
				const left = n + 1 + counters++;
				return [
					...usable(node.times),
					SET,
					...u32(left),
					BLOCK,
					VOID,
					LOOP,
					VOID,
					GET,
					...u32(left),
					...f64(.5),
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
					END,
					END
				];
			}
			case "return": return [...finite(node.value), RETURN];
		}
	}
	const code = stack(body);
	return functionBody([
		...locals.map(wasmType),
		F64,
		F64,
		F64,
		F32,
		I32,
		I32,
		...Array(counters).fill(F64)
	], [...code, UNREACHABLE]);
}
/** Whether a value is a number for sure, so that no check is needed. Input is checked before a task starts. */
function alwaysNumber(value) {
	if ([
		"const",
		"param",
		"number",
		"outer",
		"checked",
		"call",
		"read",
		"size"
	].includes(value.op)) return true;
	if (value.op === "convert") return alwaysNumber(value.value) || isInteger(value.type);
	if (isInteger(typeOf$1(value))) return true;
	return value.op === "math" && [
		"abs",
		"floor",
		"ceiling",
		"round"
	].includes(value.name);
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
	for (;;) {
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
var functionType = (params, results) => [
	96,
	...u32(params.length),
	...params,
	...u32(results.length),
	...results
];
function functionBody(locals, code) {
	const content = [
		...u32(locals.length),
		...locals.flatMap((type) => [1, type]),
		...code,
		END
	];
	return [...u32(content.length), ...content];
}
function section(id, entries) {
	if (entries.length === 0) return [];
	const content = [...u32(entries.length), ...entries.flat()];
	return [
		id,
		...u32(content.length),
		...content
	];
}
// src/handwritten-wgsl.ts
/** A number without a type has 32 bits. */
var WGSL_TYPES = {
	num: "f32",
	f32: "f32",
	i32: "i32",
	u32: "u32",
	bool: "bool"
};
/** Names of what is put around a function begin with this, so nothing written by hand can meet them. */
var RESERVED = "compute_";
/** Refuses what reaches beyond a function, and reads the types of `fn kernel`. */
function readWgsl(source) {
	const tokens = tokenize(source);
	const text = (index) => tokens[index]?.text;
	tokens.forEach(({ text: word, line }, index) => {
		if (word === "@") throw compileError("Attributes (@…) cannot be used here.", line);
		if ([
			"enable",
			"requires",
			"diagnostic",
			"override"
		].includes(word)) throw compileError(`${word} cannot be used here.`, line);
		if (word.startsWith("compute_")) throw compileError(`Names cannot begin with ${RESERVED}.`, line);
		if (word === "var" && text(index + 1) === "<" && !["private", "function"].includes(text(index + 2) ?? "")) throw compileError(`Memory of the kind ${text(index + 2)} cannot be used here.`, line);
	});
	const start = tokens.findIndex(({ text: word }, index) => word === "fn" && text(index + 1) === "kernel");
	if (start < 0) throw compileError("There is no fn kernel.");
	const end = tokens.findIndex(({ text: word }, index) => index > start && word === "{");
	if (end < 0) throw compileError("This fn has no {.", tokens[start].line);
	const close = tokens.findIndex(({ text: word }, index) => index > start && word === ")");
	const words = (from, to) => tokens.slice(from, to).map((token) => token.text);
	return {
		params: words(start + 3, close).join(" ").split(",").map((param) => param.split(":")[1]?.trim() ?? "").filter(Boolean),
		result: text(close + 1) === "->" ? words(close + 2, end).join("") : ""
	};
}
function tokenize(source) {
	const tokens = [];
	let line = 1;
	const token = /\/\*|\/\/[^\n]*|\n|[^\S\n]+|[\p{L}_][\p{L}\p{N}_]*|[\d.][\w.]*|->|./gu;
	for (let match = token.exec(source); match; match = token.exec(source)) {
		const [text] = match;
		if (text === "\n") line++;
		else if (text === "/*") {
			const start = line;
			for (let depth = 1; depth > 0;) {
				const next = /\/\*|\*\/|\n/gu;
				next.lastIndex = token.lastIndex;
				const found = next.exec(source);
				if (!found) throw compileError("This comment has no end.", start);
				if (found[0] === "\n") line++;
				else depth += found[0] === "/*" ? 1 : -1;
				token.lastIndex = next.lastIndex;
			}
		} else if (!/^(?:\s|\/\/)/u.test(text)) tokens.push({
			text,
			line
		});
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
/** Checks what can be known without a GPU. */
function checkWgsl(program) {
	writtenText(program);
}
// src/conversion-notes.ts
/** Where an editor finds, on the VM's runtime, the blocks that keep a function from being converted. */
var CONVERSION_NOTES_PORT = Symbol.for("@kubohiroya/turbowarp-compute/conversion-notes/v1");
var COLLECTS = /* @__PURE__ */ new Set(["startCollect", "promiseCollect"]);
var STARTS = /* @__PURE__ */ new Set([
	...COLLECTS,
	"startItems",
	"startCount",
	"startInto",
	"promiseItems",
	"promiseCount",
	"promiseInto"
]);
/** What a person typed or chose in the input, unless there is a reporter in it. */
function typed$1(block, name, blocks) {
	const inside = blocks[block.inputs?.[name]?.block ?? ""];
	if (!inside || inside.opcode !== "text" && !inside.shadow) return void 0;
	return String(Object.values(inside.fields ?? {})[0]?.value ?? "");
}
/** The functions that need their blocks converted, each named once for each sprite. */
function readUses(targets, extensionId) {
	const starts = [];
	const written = /* @__PURE__ */ new Set();
	const key = ({ callee, targetId }, language = "") => JSON.stringify([
		callee,
		targetId,
		language
	]);
	for (const { id: targetId, blocks: { _blocks: blocks } } of targets) for (const block of Object.values(blocks)) {
		if (!block.opcode.startsWith(`${extensionId}_`)) continue;
		const name = block.opcode.slice(extensionId.length + 1);
		const starting = STARTS.has(name);
		if (!starting && name !== "compare" && name !== "implement") continue;
		const callee = typed$1(block, "FUNCTION", blocks);
		if (!callee) continue;
		if (name === "implement") {
			const language = typed$1(block, "LANGUAGE", blocks);
			if (typed$1(block, "SOURCE", blocks)?.trim() === "") continue;
			for (const each of language === void 0 ? ["wat", "wgsl"] : [language]) written.add(key({
				callee,
				targetId
			}, each));
			continue;
		}
		const engine = starting ? typed$1(block, "ENGINE", blocks) : "js";
		starts.push({
			callee,
			targetId,
			...COLLECTS.has(name) ? { collect: true } : {},
			language: engine === "js" ? void 0 : engine === "webgpu" ? "wgsl" : "wat"
		});
	}
	const uses = /* @__PURE__ */ new Map();
	for (const { language, ...use } of starts) if (language === void 0 || !written.has(key(use, language))) uses.set(key(use), {
		...uses.get(key(use)),
		...use
	});
	return [...uses.values()];
}
function noteText(callee, error, locale) {
	const { reason, japanese } = error.place;
	return /^ja(?:-|$)/iu.test(locale) ? `関数 ${callee} を計算用に変換できません：${japanese ?? error.message}` : `${callee} cannot be converted for computing: ${reason ?? error.message}`;
}
// src/function-port.ts
/** The port of TurboWarp-Named-Functions, as far as this extension uses it. */
var FUNCTION_CALLS_PORT = Symbol.for("@kubohiroya/turbowarp-named-functions/function-calls/v1");
/** Names the opcode of the `call` blocks that have one input for each argument. */
var CALL_BLOCKS_PORT = Symbol.for("@kubohiroya/turbowarp-named-functions/call-blocks/v1");
/** Calls a function through whichever of the two the installed version offers, and gives why it failed, if it did. */
async function callFunction(port, callee, args, targetId) {
	try {
		if (!port.callResult) {
			if (!port.call) throw new Error("This version of TurboWarp-Named-Functions offers no way to call it.");
			await port.call(callee, args, targetId);
			return;
		}
		const result = await port.callResult(callee, args, targetId);
		return result.ok || result.code === "CANCELLED" ? void 0 : result.message;
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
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
var COMPARISON = {
	operator_lt: "lt",
	operator_gt: "gt",
	operator_equals: "equals"
};
var LITERALS = /* @__PURE__ */ new Set([
	"math_number",
	"math_integer",
	"math_whole_number",
	"math_positive_number",
	"math_angle",
	"text"
]);
/** The blocks of the Temporary Variables extension that belong to one running script. */
var LOCAL = {
	set: "lmsTempVars2_setThreadVariable",
	change: "lmsTempVars2_changeThreadVariable",
	get: "lmsTempVars2_getThreadVariable"
};
var CONVERT = `${extensionConfig.id}_convertNumber`;
var BITS = `${extensionConfig.id}_bitwise`;
var BIT_OPERATIONS = {
	AND: "and",
	OR: "or",
	XOR: "xor",
	"<<": "left",
	">>": "right"
};
/** The types by their names in the blocks. `f64` is a number without a type that asks for its 64 bits. */
var NUMBER_TYPES = {
	i32: "i32",
	u32: "u32",
	f32: "f32",
	f64: "num"
};
/** Types of a JSON Schema with their formats, which are those of OpenAPI. */
var FORMATS = {
	integer: {
		int32: "i32",
		uint32: "u32"
	},
	number: {
		float: "f32",
		double: "f64"
	}
};
var BUFFER = {
	item: `${extensionConfig.id}_bufferItem`,
	length: `${extensionConfig.id}_bufferLength`
};
/** The blocks of TurboWarp-Arrays that read. */
var ARRAY = {
	item: "kubohiroyaarrays_item",
	at: "kubohiroyaarrays_at",
	pixel: "kubohiroyaarrays_pixel",
	info: "kubohiroyaarrays_info"
};
var SIZES = {
	length: 0,
	rows: 0,
	columns: 0
};
var CHANNELS = {
	red: 0,
	green: 1,
	blue: 2,
	opacity: 3
};
var MAX_BLOCKS = 5e3;
var MAX_DEPTH = 200;
var NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/iu;
/** The declared type of a number, if there is one. */
function formatOf(rule, what, japanese) {
	if (rule?.format === void 0) return void 0;
	const formats = FORMATS[String(rule.type)] ?? {};
	const found = Object.hasOwn(formats, String(rule.format)) ? formats[String(rule.format)] : void 0;
	if (found) return found;
	const format = JSON.stringify(rule.format);
	throw new ComputeError("NOT_CONVERTIBLE", `${what} has the format ${format}, but an integer can only be int32 or uint32, and a number float or double.`, { japanese: `${japanese}の format は ${format} ですが、使えるのは integer なら int32・uint32、number なら float・double だけです` });
}
/** The arguments of a function in the order of its definition, as this extension can pass them. */
function parametersOf(source) {
	const properties = source.parameters.properties ?? {};
	return Object.entries(properties).map(([name, rule]) => {
		const type = rule?.type;
		if (type === "boolean") return {
			name,
			type: "bool"
		};
		if (type === "number" || type === "integer") return {
			name,
			type: NUMBER_TYPES[formatOf(rule, `Argument ${name} of ${source.name}`, `${source.name} の引数 ${name}`) ?? "f64"]
		};
		throw new ComputeError("NOT_CONVERTIBLE", `Argument ${name} of ${source.name} must be a number or a boolean.`, { japanese: `${source.name} の引数 ${name} は、数か真偽値でなければなりません` });
	});
}
/** The type of the number that a definition promises, if it names one. */
function returnTypeOf(source) {
	const returned = formatOf(source.returns, `The result of ${source.name}`, `${source.name} の戻り値`);
	return returned && NUMBER_TYPES[returned];
}
/** Whether the definition asks for 64 bits somewhere. */
function wantsDouble({ parameters, returns }) {
	return [...Object.values(parameters.properties ?? {}), returns].some((rule) => rule?.format === "double");
}
/** The JSON Schema type of an argument. */
function ruleOf(source, name) {
	return String(source.parameters.properties[name]?.type);
}
/** Turns the script of a function into a program, or throws a ComputeError that names the block in the way. */
function lowerFunction(source, project) {
	const shared = {
		project,
		functions: [],
		known: /* @__PURE__ */ new Map(),
		outer: [],
		arrays: [],
		double: false,
		count: 0
	};
	return {
		program: {
			version: 2,
			...new Lowering(source, shared).run(),
			functions: shared.functions,
			outer: shared.outer.length,
			...shared.double ? { double: true } : {}
		},
		outer: shared.outer,
		arrays: shared.arrays
	};
}
var Lowering = class Lowering {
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
		if (!hat) throw new ComputeError("NOT_CONVERTIBLE", `The script of ${this.source.name} is gone.`, { japanese: `${this.source.name} のスクリプトがありません` });
		const { statements, returns } = this.stack(hat.next, /* @__PURE__ */ new Set(), 0);
		if (!returns || this.result === void 0) this.fail(hat, "Not every way through the function ends in a return block", "「返す」に着かずに終わる道筋があります");
		const returned = this.source.returns?.type;
		if (returned !== void 0 && (this.result === "bool" ? returned !== "boolean" : returned !== "number" && returned !== "integer")) throw new ComputeError("NOT_CONVERTIBLE", `${this.source.name} is defined to return ${JSON.stringify(returned)}, but its blocks return a ${this.result === "bool" ? "boolean" : "number"}.`, { japanese: `${this.source.name} の戻り値の型は ${JSON.stringify(returned)} ですが、ブロックは${this.result === "bool" ? "真偽値" : "数"}を返しています` });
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
		for (let id = first; id;) {
			const block = this.enter(id, depth);
			const bool = (input) => this.condition(block, input, assigned, depth);
			if (block.opcode === LOCAL.set || block.opcode === LOCAL.change) {
				const name = this.literal(block, "VAR");
				const change = block.opcode === LOCAL.change;
				const added = this.input(block, change ? "NUM" : "STRING", assigned, depth);
				const known = this.locals.get(name)?.type;
				let value = change ? asNumber(added) : added;
				if (known && known !== "bool" && typeOf$1(value) !== "bool") value = this.bring(block, value, known, [`The thread variable ${name}`, `スレッド変数 ${name} `]);
				const { index, type } = this.local(block, name, typeOf$1(value));
				if (change) value = {
					op: "add",
					...typed(type),
					left: {
						op: "local",
						index,
						type
					},
					right: value
				};
				statements.push({
					op: "set",
					index,
					value
				});
				assigned.add(name);
			} else if (block.opcode === "control_if" || block.opcode === "control_if_else") {
				const condition = bool("CONDITION");
				const then = this.stack(block.inputs?.SUBSTACK?.block, assigned, depth + 1);
				const otherwise = this.stack(block.opcode === "control_if" ? null : block.inputs?.SUBSTACK2?.block, assigned, depth + 1);
				statements.push({
					op: "if",
					condition,
					then: then.statements,
					otherwise: otherwise.statements
				});
				if (then.returns && otherwise.returns) return {
					statements,
					assigned,
					returns: true
				};
				if (then.returns) assigned = otherwise.assigned;
				else if (otherwise.returns) assigned = then.assigned;
				else assigned = new Set([...then.assigned].filter((name) => otherwise.assigned.has(name)));
			} else if (block.opcode === "control_repeat_until") {
				const condition = bool("CONDITION");
				statements.push({
					op: "until",
					condition,
					body: this.stack(block.inputs?.SUBSTACK?.block, assigned, depth + 1).statements
				});
			} else if (block.opcode === "control_repeat") {
				const counted = asNumber(this.input(block, "TIMES", assigned, depth));
				const times = typeOf$1(counted) === "num" ? counted : {
					op: "convert",
					type: "num",
					value: counted
				};
				statements.push({
					op: "repeat",
					times,
					body: this.stack(block.inputs?.SUBSTACK?.block, assigned, depth + 1).statements
				});
			} else if (block.opcode === this.port.returnOpcode) {
				let value = this.input(block, "VALUE", assigned, depth);
				const wanted = this.promised ?? this.result;
				if (wanted && wanted !== "bool" && typeOf$1(value) !== "bool") value = this.bring(block, value, wanted, [`The result of ${this.source.name}`, `${this.source.name} の戻り値`]);
				const type = typeOf$1(value);
				if (this.result !== void 0 && this.result !== type) this.fail(block, "The function returns a number in one place and a boolean in another", "数を返す所と真偽値を返す所があります");
				this.result = type;
				statements.push({
					op: "return",
					value
				});
				return {
					statements,
					assigned,
					returns: true
				};
			} else this.fail(block, "This block cannot be converted", "このブロックは変換できません");
			id = block.next;
		}
		return {
			statements,
			assigned,
			returns: false
		};
	}
	expression(id, assigned, depth) {
		const block = this.enter(id, depth);
		const { opcode } = block;
		const number = (input) => asNumber(this.input(block, input, assigned, depth + 1));
		const argument = this.port.argumentName(block, this.blocks);
		if (argument !== void 0) {
			const index = this.params.findIndex(({ name }) => name === argument);
			const param = this.params[index];
			if (!param) this.fail(block, `The function has no argument ${argument}`, `関数に引数 ${argument} がありません`);
			return {
				op: "param",
				index,
				type: param.type
			};
		}
		if (LITERALS.has(opcode)) {
			const text = String(Object.values(block.fields ?? {})[0]?.value ?? "").trim();
			if (text === "" && opcode !== "text") return {
				op: "const",
				value: 0
			};
			if (!NUMBER.test(text) || !Number.isFinite(Number(text))) this.fail(block, `${JSON.stringify(text)} is not a number`, `${JSON.stringify(text)} は数ではありません`);
			return {
				op: "const",
				value: Number(text)
			};
		}
		if (opcode === "data_variable") return this.variable(block);
		if (opcode === this.shared.project.callOpcode) return this.call(block, assigned, depth);
		if (opcode === LOCAL.get) {
			const name = this.literal(block, "VAR");
			const local = this.locals.get(name);
			if (!local || !assigned.has(name)) this.fail(block, `The thread variable ${name} may be read before it is set`, `スレッド変数 ${name} を、値を入れる前に読むことがあります`);
			return {
				op: "local",
				...local
			};
		}
		if (Object.hasOwn(ARITHMETIC, opcode)) {
			const op = ARITHMETIC[opcode];
			const { type, left, right } = this.pair(block, number("NUM1"), number("NUM2"));
			if (op === "divide" && isInteger(type)) return {
				op,
				left: into(left, "num"),
				right: into(right, "num")
			};
			return {
				op,
				...typed(type),
				left,
				right
			};
		}
		if (Object.hasOwn(COMPARISON, opcode)) {
			const { left, right } = this.pair(block, number("OPERAND1"), number("OPERAND2"));
			return {
				op: COMPARISON[opcode],
				left,
				right
			};
		}
		const bool = (input) => this.condition(block, input, assigned, depth + 1);
		switch (opcode) {
			case "operator_round": return this.math(block, "round", number("NUM"));
			case "operator_mathop": {
				const name = String(block.fields?.OPERATOR?.value);
				if (!MATH_FUNCTIONS.includes(name)) this.fail(block, `Unknown operation ${name}`, `${name} という計算はありません`);
				return this.math(block, name, number("NUM"));
			}
			case "operator_and": return {
				op: "and",
				left: bool("OPERAND1"),
				right: bool("OPERAND2")
			};
			case "operator_or": return {
				op: "or",
				left: bool("OPERAND1"),
				right: bool("OPERAND2")
			};
			case "operator_not": return {
				op: "not",
				value: bool("OPERAND")
			};
			case ARRAY.item: return {
				op: "read",
				array: this.array(block, "ARRAY"),
				at: [into(number("INDEX"), "num")]
			};
			case ARRAY.at: return {
				op: "read",
				array: this.array(block, "ARRAY", "table"),
				at: [into(number("ROW"), "num"), into(number("COLUMN"), "num")]
			};
			case ARRAY.pixel: return {
				op: "read",
				array: this.array(block, "PICTURE", "picture"),
				at: [into(number("Y"), "num"), into(number("X"), "num")],
				channel: CHANNELS[this.choice(block, "CHANNEL", CHANNELS)]
			};
			case ARRAY.info: {
				const info = String(block.fields?.INFO?.value);
				if (!Object.hasOwn(SIZES, info)) this.fail(block, `Only the length, rows and columns can be computed with, not ${info}`, "計算に使えるのは、長さ・行数・列数だけです");
				return {
					op: "size",
					array: this.array(block, "ARRAY"),
					what: info
				};
			}
			case BUFFER.item: return {
				op: "read",
				array: this.buffer(block),
				at: [into(number("INDEX"), "num")]
			};
			case BUFFER.length: return {
				op: "size",
				array: this.buffer(block),
				what: "length"
			};
			case CONVERT: {
				const name = this.choice(block, "TYPE", NUMBER_TYPES);
				if (name === "f64") this.shared.double = true;
				return into(number("VALUE"), NUMBER_TYPES[name]);
			}
			case BITS: {
				const type = this.choice(block, "TYPE", {
					i32: 0,
					u32: 0
				});
				return {
					op: "bits",
					name: BIT_OPERATIONS[this.choice(block, "OPERATION", BIT_OPERATIONS)],
					type,
					left: into(number("A"), type),
					right: into(number("B"), type)
				};
			}
			default: return this.fail(block, "This block cannot be converted", "このブロックは変換できません");
		}
	}
	input(block, name, assigned, depth) {
		const id = block.inputs?.[name]?.block;
		if (!id) this.fail(block, `${name} is empty`, `${name} が空です`);
		return this.expression(id, assigned, depth + 1);
	}
	choice(block, name, choices) {
		const value = String(block.fields?.[name]?.value);
		if (!Object.hasOwn(choices, value)) this.fail(block, `Unknown choice ${value}`, `${value} という選択肢はありません`);
		return value;
	}
	/** Rounding leaves an integer as it is; the other functions give fractions. */
	math(block, name, value) {
		const type = typeOf$1(value);
		if (isInteger(type)) {
			if ([
				"floor",
				"ceiling",
				"round"
			].includes(name) || name === "abs" && type === "u32") return value;
			if (name !== "abs") this.fail(block, `${name} does not take ${NAMES[type]}; convert it to f32 or f64 first`, `${name} は ${NAMES[type]} を受け取れません。先に f32 か f64 に変換してください`);
		}
		return {
			op: "math",
			name,
			...typed(type),
			value
		};
	}
	/** Gives both sides one type. Only typed numbers and booleans follow the other side. */
	pair(block, left, right) {
		const types = [typeOf$1(left), typeOf$1(right)];
		if (types[0] === types[1]) return {
			type: types[0],
			left,
			right
		};
		if (follows(left)) return {
			type: types[1],
			left: this.bring(block, left, types[1], OTHER_SIDE),
			right
		};
		if (follows(right)) return {
			type: types[0],
			left,
			right: this.bring(block, right, types[0], OTHER_SIDE)
		};
		return this.fail(block, `${NAMES[types[0]]} and ${NAMES[types[1]]} cannot be mixed; convert one of them first`, `${JAPANESE_NAMES[types[0]]}と${JAPANESE_NAMES[types[1]]}は混ぜられません。先に片方を変換してください`);
	}
	bring(block, value, type, whats) {
		if (typeOf$1(value) === type) return value;
		const [what, japanese] = whats;
		if (!follows(value)) this.fail(block, `${what} is ${NAMES[type]}, but the value is ${NAMES[typeOf$1(value)]}; convert it first`, `${japanese}は${JAPANESE_NAMES[type]}ですが、値は${JAPANESE_NAMES[typeOf$1(value)]}です。先に変換してください`);
		if (value.op === "const" && (isInteger(type) ? fit[type](value.value) !== value.value : !Number.isFinite(fit[type](value.value)))) this.fail(block, `${what} is ${NAMES[type]}, which cannot hold ${value.value}`, `${japanese}は${JAPANESE_NAMES[type]}なので、${value.value} を入れられません`);
		return into(value, type);
	}
	/** The array has to be in a variable, as its value at the start can be read before the task. */
	array(block, input, shape) {
		const inside = this.blocks[block.inputs?.[input]?.block ?? ""];
		const { id, value } = inside?.opcode === "data_variable" ? inside.fields?.VARIABLE ?? {} : {};
		if (typeof id !== "string") this.fail(block, "The array must be given as a variable", "配列データは、変数に入れてから、その変数をここに入れてください");
		const { targetId } = this.source;
		return this.reading({
			name: String(value),
			variable: {
				targetId,
				id,
				name: String(value)
			}
		}, shape);
	}
	buffer(block) {
		return this.reading({ name: this.literal(block, "BUFFER", "The buffer", "バッファーの名前") });
	}
	reading(wanted, shape) {
		const { arrays } = this.shared;
		const found = arrays.findIndex(({ name, variable }) => wanted.variable ? variable?.id === wanted.variable.id && variable.targetId === wanted.variable.targetId : !variable && name === wanted.name);
		const index = found >= 0 ? found : arrays.push({
			...wanted,
			table: false,
			picture: false
		}) - 1;
		if (shape) arrays[index][shape] = true;
		return index;
	}
	variable(block) {
		const { id, value } = block.fields?.VARIABLE ?? {};
		if (typeof id !== "string") this.fail(block, "The variable is missing", "変数がありません");
		const { targetId } = this.source;
		const { outer } = this.shared;
		const found = outer.findIndex((other) => other.id === id && other.targetId === targetId);
		return {
			op: "outer",
			index: found >= 0 ? found : outer.push({
				targetId,
				id,
				name: String(value)
			}) - 1
		};
	}
	/** The block carries the name of the function and which input holds which argument. */
	call(block, assigned, depth) {
		const saved = block.mutation?.blockInfo?.namedFunction;
		if (typeof saved?.name !== "string" || !Array.isArray(saved.parameters)) this.fail(block, "The function to call is missing", "呼び出す関数がありません");
		const source = this.port.resolve(saved.name, this.source.targetId);
		if (!source) this.fail(block, `There is no function ${saved.name} here`, `ここから呼べる関数 ${saved.name} がありません`);
		const inputs = new Map(saved.parameters.map(({ input, name }) => [name, input]));
		const { shared } = this;
		const key = keyOf(source);
		if (shared.known.get(key) === "converting") this.fail(block, `${source.name} calls itself`, `${source.name} が自分自身を呼んでいます`);
		let index = shared.known.get(key);
		if (index === void 0) {
			const body = new Lowering(source, shared).run();
			index = shared.functions.push(body) - 1;
			shared.known.set(key, index);
		}
		const { params, result } = shared.functions[index];
		if (inputs.size !== params.length || params.some(({ name }) => !inputs.has(name))) this.fail(block, `The arguments of ${source.name} have changed since this block was made`, `このブロックを作った後に、${source.name} の引数が変わっています`);
		const args = params.map(({ name, type }) => {
			const input = inputs.get(name);
			if (type === "bool") return this.condition(block, input, assigned, depth);
			const given = this.input(block, input, assigned, depth);
			if (typeOf$1(given) === "bool") this.fail(block, `Argument ${name} of ${source.name} must be a number`, `${source.name} の引数 ${name} は数でなければなりません`);
			const value = this.bring(block, given, type, [`Argument ${name} of ${source.name}`, `${source.name} の引数 ${name} `]);
			if (isInteger(type)) return value;
			return {
				op: "checked",
				whole: ruleOf(source, name) === "integer",
				value
			};
		});
		const called = {
			op: "call",
			index,
			type: result,
			args
		};
		return source.returns?.type === "integer" && !isInteger(result) ? {
			op: "checked",
			whole: true,
			value: called
		} : called;
	}
	/** An empty slot for a condition counts as false. */
	condition(block, name, assigned, depth) {
		if (!block.inputs?.[name]?.block) return { op: "false" };
		const value = this.input(block, name, assigned, depth);
		if (typeOf$1(value) !== "bool") this.fail(block, `${name} must be a boolean`, `${name} は真偽値でなければなりません`);
		return value;
	}
	literal(block, name, what = name, japanese = `${name} `) {
		const text = this.blocks[block.inputs?.[name]?.block ?? ""];
		if (text?.opcode !== "text") this.fail(block, `${what} must be typed text`, `${japanese}には、ブロックではなく文字を直接入れてください`);
		return String(text.fields?.TEXT?.value ?? "");
	}
	local(block, name, type) {
		const known = this.locals.get(name);
		if (known && known.type !== type) {
			const [both, japanese] = known.type === "bool" || type === "bool" ? ["numbers and booleans", "数と真偽値"] : [`${NAMES[known.type]} and ${NAMES[type]}`, `${JAPANESE_NAMES[known.type]}と${JAPANESE_NAMES[type]}`];
			this.fail(block, `The thread variable ${name} holds both ${both}`, `スレッド変数 ${name} に${japanese}の両方を入れています`);
		}
		const local = known ?? {
			index: this.locals.size,
			type
		};
		this.locals.set(name, local);
		return local;
	}
	enter(id, depth) {
		const block = this.blocks[id];
		if (!block) throw new ComputeError("NOT_CONVERTIBLE", `Block ${id} is missing.`, { japanese: "続きのブロックが見つかりません" });
		if (++this.shared.count > MAX_BLOCKS || depth > MAX_DEPTH) this.fail(block, "The function is too large", "関数が大きすぎます");
		return block;
	}
};
var keyOf = ({ targetId, blockId }) => JSON.stringify([targetId, blockId]);
var NAMES = {
	num: "a number without a type",
	f32: "f32",
	i32: "i32",
	u32: "u32"
};
var JAPANESE_NAMES = {
	num: "型を指定しない数",
	f32: " f32 ",
	i32: " i32 ",
	u32: " u32 "
};
var OTHER_SIDE = ["The other side", "もう一方"];
var typed = (type) => type === "num" ? {} : { type };
/** Numbers typed into a block, and booleans, have no type of their own. */
var follows = (value) => (value.op === "const" || value.op === "number") && value.type === void 0;
function into(value, type) {
	if (typeOf$1(value) === type) return value;
	if (value.op === "const") return {
		op: "const",
		value: fit[type](value.value),
		...typed(type)
	};
	if (value.op === "number") return {
		op: "number",
		value: value.value,
		...typed(type)
	};
	return {
		op: "convert",
		type,
		value
	};
}
function asNumber(value) {
	return typeOf$1(value) === "bool" ? {
		op: "number",
		value
	} : value;
}
// src/input.ts
/** Arrays travel as JSON text on the main thread, which larger ones would hold up. */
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
/**
* Gives every parameter its source: a value of the arguments or, for those left out, the item and then its
* number, in the order of the definition.
*/
function bindArguments(source, params, text, counted) {
	const values = parse(text, "The arguments");
	if (typeof values !== "object" || values === null || Array.isArray(values)) throw invalid("The arguments must be a JSON object.");
	const given = values;
	for (const name of Object.keys(given)) if (!params.some((param) => param.name === name)) throw invalid(`${source.name} has no argument ${name}.`);
	const ruled = ({ name, type }) => ({
		rule: ruleOf(source, name),
		type
	});
	const args = [];
	const free = params.filter(({ name }) => !Object.hasOwn(given, name));
	if (free.length < 1 || free.length > 2) throw invalid(`Leave out one or two arguments of ${source.name} for the item and its number; ${free.length} are left out.`);
	const numbered = counted ? free[0] : free[1];
	if (numbered && numbered.type === "bool") throw invalid(`Argument ${numbered.name} receives a number.`);
	return {
		bindings: params.map((param) => {
			if (param === free[0]) return "item";
			if (param === free[1]) return "index";
			return { arg: args.push(toNumber(given[param.name], ruled(param), () => `Argument ${param.name}`)) - 1 };
		}),
		args,
		itemRule: ruled(free[0])
	};
}
function readGiven(value, buffers) {
	const given = parse(value, "The items");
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
/** Checks the items and copies them, so that later changes do not reach the task. */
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
	if (count > max) throw new ComputeError("LIMIT", `${count} items are more than the ${max} a task ${max === 1e5 ? "without a buffer " : ""}can take.`);
}
/** `what` is asked only for an error, as making a text for each of millions of items takes longer than the check. */
function toNumber(value, { rule, type }, what, item) {
	const name = () => what(item);
	if (rule === "boolean") {
		if (typeof value !== "boolean") throw invalid(`${name()} must be true or false.`, item);
		return value ? 1 : 0;
	}
	if (typeof value !== "number" || !Number.isFinite(value)) throw invalid(`${name()} must be a number.`, item);
	if (rule === "integer" && !Number.isInteger(value)) throw invalid(`${name()} must be a whole number.`, item);
	if (type === "bool") return value;
	const fitting = fit[type](value);
	if (isInteger(type) ? fitting !== value : !Number.isFinite(fitting)) throw invalid(`${name()} is ${value}, which does not fit into ${type}.`, item);
	return fitting;
}
// src/japanese-labels.ts
/** Japanese labels, by opcode or menu text. Chosen here because `Scratch.translate.setup` replaces those of other extensions. */
var japaneseLabels = {
	startItems: "計算を開始 関数 [FUNCTION] を [ITEMS] の各項目に 引数 [ARGS] 実行先 [ENGINE] 終わったら [THEN] を呼ぶ",
	startCount: "計算を開始 関数 [FUNCTION] を 0 から [COUNT] 個の番号に 引数 [ARGS] 実行先 [ENGINE] 終わったら [THEN] を呼ぶ",
	promiseItems: "計算を開始 関数 [FUNCTION] を [ITEMS] の各項目に 引数 [ARGS] 実行先 [ENGINE]",
	promiseCount: "計算を開始 関数 [FUNCTION] を 0 から [COUNT] 個の番号に 引数 [ARGS] 実行先 [ENGINE]",
	lastTask: "最後に開始した計算",
	taskInfo: "計算 [TASK] の [INFO]",
	cancelTask: "計算 [TASK] を取り消す",
	startInto: "計算を開始 関数 [FUNCTION] を [ITEMS] に 引数 [ARGS] 実行先 [ENGINE] 結果をバッファー [BUFFER] に入れ 終わったら [THEN] を呼ぶ",
	promiseInto: "計算を開始 関数 [FUNCTION] を [ITEMS] に 引数 [ARGS] 実行先 [ENGINE] 結果をバッファー [BUFFER] に入れる",
	startCollect: "番号を集める 関数 [FUNCTION] が真になる [ITEMS] の番号を 引数 [ARGS] 実行先 [ENGINE] バッファー [BUFFER] に入れ 終わったら [THEN] を呼ぶ",
	promiseCollect: "番号を集める 関数 [FUNCTION] が真になる [ITEMS] の番号を 引数 [ARGS] 実行先 [ENGINE] バッファー [BUFFER] に入れる",
	setBuffer: "バッファー [BUFFER] を [NUMBERS] にする（[TYPE]）",
	buffer: "バッファー [BUFFER]",
	bufferArray: "バッファー [BUFFER] を配列データに写す",
	bufferItem: "バッファー [BUFFER] の [INDEX] 番（0から）",
	bufferLength: "バッファー [BUFFER] の長さ",
	replaceItem: "バッファー [BUFFER] の [INDEX] 番（0から）を [VALUE] にする",
	deleteBuffer: "バッファー [BUFFER] を消す",
	implement: "関数 [FUNCTION] を [LANGUAGE] で実装 [SOURCE]",
	compare: "関数 [FUNCTION] を [ITEMS] に 引数 [ARGS] ブロックと実行先 [ENGINE] の最初の違い 許す差 [TOLERANCE]",
	setTimeLimit: "計算の期限を [SECONDS] 秒にする",
	convertNumber: "[VALUE] を [TYPE] に変換",
	bitwise: "[A] [OPERATION] [B]（[TYPE]）",
	canConvert: "関数 [FUNCTION] は変換できる？",
	lastError: "計算の最後のエラー"
};
var japaneseMenuTexts = {
	auto: "自動",
	state: "状態",
	progress: "進み（%）",
	engine: "実行先",
	time: "時間（ミリ秒）",
	error: "エラー"
};
function isJapanese(translate) {
	const language = translate.language;
	return typeof language === "string" && /^ja\b/iu.test(language);
}
// node_modules/.pnpm/comlink@4.4.2/node_modules/comlink/dist/esm/comlink.mjs
/**
* @license
* Copyright 2019 Google LLC
* SPDX-License-Identifier: Apache-2.0
*/
var proxyMarker = Symbol("Comlink.proxy");
var createEndpoint = Symbol("Comlink.endpoint");
var releaseProxy = Symbol("Comlink.releaseProxy");
var finalizer = Symbol("Comlink.finalizer");
var throwMarker = Symbol("Comlink.thrown");
var isObject = (val) => typeof val === "object" && val !== null || typeof val === "function";
/**
* Allows customizing the serialization of certain values.
*/
var transferHandlers = /* @__PURE__ */ new Map([["proxy", {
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
}], ["throw", {
	canHandle: (value) => isObject(value) && throwMarker in value,
	serialize({ value }) {
		let serialized;
		if (value instanceof Error) serialized = {
			isError: true,
			value: {
				message: value.message,
				name: value.name,
				stack: value.stack
			}
		};
		else serialized = {
			isError: false,
			value
		};
		return [serialized, []];
	},
	deserialize(serialized) {
		if (serialized.isError) throw Object.assign(new Error(serialized.value.message), serialized.value);
		throw serialized.value;
	}
}]]);
function isAllowedOrigin(allowedOrigins, origin) {
	for (const allowedOrigin of allowedOrigins) {
		if (origin === allowedOrigin || allowedOrigin === "*") return true;
		if (allowedOrigin instanceof RegExp && allowedOrigin.test(origin)) return true;
	}
	return false;
}
function expose(obj, ep = globalThis, allowedOrigins = ["*"]) {
	ep.addEventListener("message", function callback(ev) {
		if (!ev || !ev.data) return;
		if (!isAllowedOrigin(allowedOrigins, ev.origin)) {
			console.warn(`Invalid origin '${ev.origin}' for comlink proxy`);
			return;
		}
		const { id, type, path } = Object.assign({ path: [] }, ev.data);
		const argumentList = (ev.data.argumentList || []).map(fromWireValue);
		let returnValue;
		try {
			const parent = path.slice(0, -1).reduce((obj, prop) => obj[prop], obj);
			const rawValue = path.reduce((obj, prop) => obj[prop], obj);
			switch (type) {
				case "GET":
					returnValue = rawValue;
					break;
				case "SET":
					parent[path.slice(-1)[0]] = fromWireValue(ev.data.value);
					returnValue = true;
					break;
				case "APPLY":
					returnValue = rawValue.apply(parent, argumentList);
					break;
				case "CONSTRUCT":
					returnValue = proxy(new rawValue(...argumentList));
					break;
				case "ENDPOINT":
					{
						const { port1, port2 } = new MessageChannel();
						expose(obj, port2);
						returnValue = transfer(port1, [port1]);
					}
					break;
				case "RELEASE":
					returnValue = void 0;
					break;
				default: return;
			}
		} catch (value) {
			returnValue = {
				value,
				[throwMarker]: 0
			};
		}
		Promise.resolve(returnValue).catch((value) => {
			return {
				value,
				[throwMarker]: 0
			};
		}).then((returnValue) => {
			const [wireValue, transferables] = toWireValue(returnValue);
			ep.postMessage(Object.assign(Object.assign({}, wireValue), { id }), transferables);
			if (type === "RELEASE") {
				ep.removeEventListener("message", callback);
				closeEndPoint(ep);
				if (finalizer in obj && typeof obj[finalizer] === "function") obj[finalizer]();
			}
		}).catch((error) => {
			const [wireValue, transferables] = toWireValue({
				value: /* @__PURE__ */ new TypeError("Unserializable return value"),
				[throwMarker]: 0
			});
			ep.postMessage(Object.assign(Object.assign({}, wireValue), { id }), transferables);
		});
	});
	if (ep.start) ep.start();
}
function isMessagePort(endpoint) {
	return endpoint.constructor.name === "MessagePort";
}
function closeEndPoint(endpoint) {
	if (isMessagePort(endpoint)) endpoint.close();
}
function wrap(ep, target) {
	const pendingListeners = /* @__PURE__ */ new Map();
	ep.addEventListener("message", function handleMessage(ev) {
		const { data } = ev;
		if (!data || !data.id) return;
		const resolver = pendingListeners.get(data.id);
		if (!resolver) return;
		try {
			resolver(data);
		} finally {
			pendingListeners.delete(data.id);
		}
	});
	return createProxy(ep, pendingListeners, [], target);
}
function throwIfProxyReleased(isReleased) {
	if (isReleased) throw new Error("Proxy has been released and is not useable");
}
function releaseEndpoint(ep) {
	return requestResponseMessage(ep, /* @__PURE__ */ new Map(), { type: "RELEASE" }).then(() => {
		closeEndPoint(ep);
	});
}
var proxyCounter = /* @__PURE__ */ new WeakMap();
var proxyFinalizers = "FinalizationRegistry" in globalThis && new FinalizationRegistry((ep) => {
	const newCount = (proxyCounter.get(ep) || 0) - 1;
	proxyCounter.set(ep, newCount);
	if (newCount === 0) releaseEndpoint(ep);
});
function registerProxy(proxy, ep) {
	const newCount = (proxyCounter.get(ep) || 0) + 1;
	proxyCounter.set(ep, newCount);
	if (proxyFinalizers) proxyFinalizers.register(proxy, ep, proxy);
}
function unregisterProxy(proxy) {
	if (proxyFinalizers) proxyFinalizers.unregister(proxy);
}
function createProxy(ep, pendingListeners, path = [], target = function() {}) {
	let isProxyReleased = false;
	const proxy = new Proxy(target, {
		get(_target, prop) {
			throwIfProxyReleased(isProxyReleased);
			if (prop === releaseProxy) return () => {
				unregisterProxy(proxy);
				releaseEndpoint(ep);
				pendingListeners.clear();
				isProxyReleased = true;
			};
			if (prop === "then") {
				if (path.length === 0) return { then: () => proxy };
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
			if (last === createEndpoint) return requestResponseMessage(ep, pendingListeners, { type: "ENDPOINT" }).then(fromWireValue);
			if (last === "bind") return createProxy(ep, pendingListeners, path.slice(0, -1));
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
	registerProxy(proxy, ep);
	return proxy;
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
	for (const [name, handler] of transferHandlers) if (handler.canHandle(value)) {
		const [serializedValue, transferables] = handler.serialize(value);
		return [{
			type: "HANDLER",
			name,
			value: serializedValue
		}, transferables];
	}
	return [{
		type: "RAW",
		value
	}, transferCache.get(value) || []];
}
function fromWireValue(value) {
	switch (value.type) {
		case "HANDLER": return transferHandlers.get(value.name).deserialize(value.value);
		case "RAW": return value.value;
	}
}
function requestResponseMessage(ep, pendingListeners, msg, transfers) {
	return new Promise((resolve) => {
		const id = generateUUID();
		pendingListeners.set(id, resolve);
		if (ep.start) ep.start();
		ep.postMessage(Object.assign({ id }, msg), transfers);
	});
}
function generateUUID() {
	return new Array(4).fill(0).map(() => Math.floor(Math.random() * Number.MAX_SAFE_INTEGER).toString(16)).join("-");
}
// src/collect.ts
/** Puts the findings of ranges together, which are done in any order. */
function join(parts) {
	const joined = new Uint32Array([...parts.values()].reduce((sum, { length }) => sum + length, 0));
	let size = 0;
	for (const [, part] of [...parts].sort(([a], [b]) => a - b)) {
		joined.set(part, size);
		size += part.length;
	}
	return joined;
}
// src/manager.ts
var DEFAULT_TIMEOUT_MS = 3e4;
/** The Worker of the GPU keeps the time itself. It is ended only if it does not answer after this long. */
var GRACE_MS = 1e3;
/** A timer cannot wait longer. */
var MAX_TIMEOUT_MS = 2 ** 31 - 1 - GRACE_MS;
/** Ranges for each Worker: enough to even out items of different cost. */
var RANGES_PER_WORKER = 4;
/** Work that a GPU has begun cannot be stopped. So a task begins with few items, and takes more while they are quick. */
var GPU_RANGE = 16384;
/** How long one submission should take, and how much larger the next one may be: later items can cost more. */
var GPU_TARGET_MS = 50;
var GPU_GROWTH = 4;
/** More in one submission is hardly faster, and a GPU takes at most 65,535 groups of 64 at once. */
var GPU_LARGEST = 1048576;
/** A Worker keeps every kernel it was sent. It is replaced after this many. */
var MAX_KERNELS = 64;
/**
* Shares the ranges of tasks out to a few Workers and puts the results back together. It runs on the main
* thread, where it only keeps the books: a Worker that does not answer can always be ended from here.
*/
var TaskManager = class {
	constructor(options) {
		this.options = options;
		this.tasks = /* @__PURE__ */ new Map();
		this.slots = /* @__PURE__ */ new Set();
		this.kernelIds = /* @__PURE__ */ new Map();
		this.nextId = 1;
		const cores = globalThis.navigator?.hardwareConcurrency ?? 2;
		this.size = {
			cpu: Math.max(1, options.workers ?? Math.min(4, cores - 1)),
			gpu: 1
		};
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
			waiting: ranges(total, lane === "gpu" ? 1 : this.size.cpu * RANGES_PER_WORKER),
			size: lane === "gpu" ? GPU_RANGE : Infinity,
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
		for (;;) {
			let task, fewest = Infinity;
			for (const candidate of this.tasks.values()) {
				const slots = this.slotsOf(candidate.lane);
				const held = slots.filter((slot) => slot.task === candidate).length;
				const free = slots.length < this.size[candidate.lane] || slots.some((slot) => !slot.task);
				if (candidate.waiting.length > 0 && free && held < fewest) [task, fewest] = [candidate, held];
			}
			if (!task) return;
			let slot = this.slotsOf(task.lane).find((candidate) => !candidate.task);
			if (!slot) try {
				slot = this.start(task.lane);
			} catch (error) {
				this.settle(task, new ComputeError("UNAVAILABLE", `A Worker cannot be started here: ${messageOf(error)}`));
				continue;
			}
			this.tasks.delete(task.id);
			this.tasks.set(task.id, task);
			this.run(slot, task, take(task));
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
		const { kernel, engine, input, args, outer = [], arrays } = task.request;
		const limit = limitOf(task);
		if (task.started === void 0) {
			task.started = this.now();
			if (limit) task.timer = setTimeout(() => this.settle(task, timeout(limit)), limit + (task.lane === "gpu" ? GRACE_MS : 0));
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
				...known ? {} : { prepare: {
					kernel,
					engine
				} },
				...arrays ? {
					task: task.id,
					...sent ? {} : { arrays }
				} : {},
				...limit && task.lane === "gpu" ? { limitMs: Math.max(1, limit - (this.now() - task.started)) } : {},
				range: {
					start,
					count,
					args,
					outer,
					..."items" in input ? { items: input.items.slice(start, start + count) } : {}
				}
			})]);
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
	accept(task, start, count, response) {
		if (!this.tasks.has(task.id)) return;
		task.engine = response.engine;
		task.workMs += response.ms;
		if ("failed" in response) {
			this.settle(task, response.failed === "TIMEOUT" ? timeout(limitOf(task)) : new ComputeError(response.failed, response.message));
			return;
		}
		if ("fault" in response) {
			this.settle(task, response.outside ? new ComputeError("OUTSIDE", `Item ${response.fault} (from 0) reads a place that an array does not have.`, { item: response.fault }) : new ComputeError("NUMERIC", `Item ${response.fault} (from 0) gives a value that is not a finite number, or compares one.`, { item: response.fault }));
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
		for (const slot of [...this.slots]) if (slot.task === task) this.end(slot, error ?? /* @__PURE__ */ new Error("Settled"));
		for (const slot of this.slots) if (slot.arrays.delete(task.id)) slot.api.forget(task.id).catch(() => {});
		const stats = {
			totalMs: this.now() - task.submitted,
			workMs: task.workMs,
			...task.engine ? { engine: task.engine } : {}
		};
		const outcome = !error ? {
			state: "done",
			values: task.request.kernel.collect ? join(task.found) : task.values,
			stats
		} : {
			state: error.code === "CANCELLED" ? "cancelled" : "failed",
			error,
			stats
		};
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
		slot.fail?.(error ?? /* @__PURE__ */ new Error("Ended"));
	}
};
var limitOf = ({ request: { timeoutMs = DEFAULT_TIMEOUT_MS } }) => Math.min(timeoutMs, MAX_TIMEOUT_MS);
var timeout = (ms) => new ComputeError("TIMEOUT", `The task did not finish within ${ms / 1e3} seconds.`);
/** Takes the next range, and leaves what is too much for now. */
function take({ waiting, size }) {
	const { start, count } = waiting.shift();
	if (count > size) waiting.unshift({
		start: start + size,
		count: count - size
	});
	return {
		start,
		count: Math.min(count, size)
	};
}
/** From what the last range took. Much shorter ones would only add trips to the GPU. */
function nextSize(count, ms) {
	return Math.min(GPU_LARGEST, Math.max(GPU_RANGE, Math.floor(count * Math.min(GPU_GROWTH, GPU_TARGET_MS / Math.max(ms, .1)))));
}
function ranges(total, parts) {
	const count = Math.min(total, parts);
	const edge = (index) => Math.floor(index * total / count);
	return Array.from({ length: count }, (_, index) => ({
		start: edge(index),
		count: edge(index + 1) - edge(index)
	}));
}
/** What a callback throws must not stop the other tasks. */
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
var worker_source_default = "\"use strict\";(()=>{var Et=Symbol(\"Comlink.proxy\"),ln=Symbol(\"Comlink.endpoint\"),fn=Symbol(\"Comlink.releaseProxy\"),ze=Symbol(\"Comlink.finalizer\"),_e=Symbol(\"Comlink.thrown\"),At=e=>typeof e==\"object\"&&e!==null||typeof e==\"function\",mn={canHandle:e=>At(e)&&e[Et],serialize(e){let{port1:t,port2:n}=new MessageChannel;return Me(e,t),[n,[n]]},deserialize(e){return e.start(),yn(e)}},pn={canHandle:e=>At(e)&&_e in e,serialize({value:e}){let t;return e instanceof Error?t={isError:!0,value:{message:e.message,name:e.name,stack:e.stack}}:t={isError:!1,value:e},[t,[]]},deserialize(e){throw e.isError?Object.assign(new Error(e.value.message),e.value):e.value}},$t=new Map([[\"proxy\",mn],[\"throw\",pn]]);function dn(e,t){for(let n of e)if(t===n||n===\"*\"||n instanceof RegExp&&n.test(t))return!0;return!1}function Me(e,t=globalThis,n=[\"*\"]){t.addEventListener(\"message\",function o(a){if(!a||!a.data)return;if(!dn(n,a.origin)){console.warn(`Invalid origin '${a.origin}' for comlink proxy`);return}let{id:i,type:s,path:u}=Object.assign({path:[]},a.data),r=(a.data.argumentList||[]).map(Y),l;try{let p=u.slice(0,-1).reduce((d,c)=>d[c],e),h=u.reduce((d,c)=>d[c],e);switch(s){case\"GET\":l=h;break;case\"SET\":p[u.slice(-1)[0]]=Y(a.data.value),l=!0;break;case\"APPLY\":l=h.apply(p,r);break;case\"CONSTRUCT\":{let d=new h(...r);l=wn(d)}break;case\"ENDPOINT\":{let{port1:d,port2:c}=new MessageChannel;Me(e,c),l=ve(d,[d])}break;case\"RELEASE\":l=void 0;break;default:return}}catch(p){l={value:p,[_e]:0}}Promise.resolve(l).catch(p=>({value:p,[_e]:0})).then(p=>{let[h,d]=Ie(p);t.postMessage(Object.assign(Object.assign({},h),{id:i}),d),s===\"RELEASE\"&&(t.removeEventListener(\"message\",o),_t(t),ze in e&&typeof e[ze]==\"function\"&&e[ze]())}).catch(p=>{let[h,d]=Ie({value:new TypeError(\"Unserializable return value\"),[_e]:0});t.postMessage(Object.assign(Object.assign({},h),{id:i}),d)})}),t.start&&t.start()}function hn(e){return e.constructor.name===\"MessagePort\"}function _t(e){hn(e)&&e.close()}function yn(e,t){let n=new Map;return e.addEventListener(\"message\",function(a){let{data:i}=a;if(!i||!i.id)return;let s=n.get(i.id);if(s)try{s(i)}finally{n.delete(i.id)}}),qe(e,n,[],t)}function $e(e){if(e)throw new Error(\"Proxy has been released and is not useable\")}function Tt(e){return ee(e,new Map,{type:\"RELEASE\"}).then(()=>{_t(e)})}var Te=new WeakMap,Re=\"FinalizationRegistry\"in globalThis&&new FinalizationRegistry(e=>{let t=(Te.get(e)||0)-1;Te.set(e,t),t===0&&Tt(e)});function bn(e,t){let n=(Te.get(t)||0)+1;Te.set(t,n),Re&&Re.register(e,t,e)}function gn(e){Re&&Re.unregister(e)}function qe(e,t,n=[],o=function(){}){let a=!1,i=new Proxy(o,{get(s,u){if($e(a),u===fn)return()=>{gn(i),Tt(e),t.clear(),a=!0};if(u===\"then\"){if(n.length===0)return{then:()=>i};let r=ee(e,t,{type:\"GET\",path:n.map(l=>l.toString())}).then(Y);return r.then.bind(r)}return qe(e,t,[...n,u])},set(s,u,r){$e(a);let[l,p]=Ie(r);return ee(e,t,{type:\"SET\",path:[...n,u].map(h=>h.toString()),value:l},p).then(Y)},apply(s,u,r){$e(a);let l=n[n.length-1];if(l===ln)return ee(e,t,{type:\"ENDPOINT\"}).then(Y);if(l===\"bind\")return qe(e,t,n.slice(0,-1));let[p,h]=wt(r);return ee(e,t,{type:\"APPLY\",path:n.map(d=>d.toString()),argumentList:p},h).then(Y)},construct(s,u){$e(a);let[r,l]=wt(u);return ee(e,t,{type:\"CONSTRUCT\",path:n.map(p=>p.toString()),argumentList:r},l).then(Y)}});return bn(i,e),i}function xn(e){return Array.prototype.concat.apply([],e)}function wt(e){let t=e.map(Ie);return[t.map(n=>n[0]),xn(t.map(n=>n[1]))]}var Rt=new WeakMap;function ve(e,t){return Rt.set(e,t),e}function wn(e){return Object.assign(e,{[Et]:!0})}function Ie(e){for(let[t,n]of $t)if(n.canHandle(e)){let[o,a]=n.serialize(e);return[{type:\"HANDLER\",name:t,value:o},a]}return[{type:\"RAW\",value:e},Rt.get(e)||[]]}function Y(e){switch(e.type){case\"HANDLER\":return $t.get(e.name).deserialize(e.value);case\"RAW\":return e.value}}function ee(e,t,n,o){return new Promise(a=>{let i=En();t.set(i,a),e.start&&e.start(),e.postMessage(Object.assign({id:i},n),o)})}function En(){return new Array(4).fill(0).map(()=>Math.floor(Math.random()*Number.MAX_SAFE_INTEGER).toString(16)).join(\"-\")}function It(e,t){let n=new Uint32Array(e.length),o=0;for(let a=0;a<e.length;a++)e[a]&&(n[o++]=t+a);return n.slice(0,o)}var P=e=>e===\"i32\"||e===\"u32\";var V=e=>\"language\"in e;function T(e){switch(e.op){case\"param\":case\"local\":case\"call\":case\"convert\":case\"bits\":return e.type;case\"true\":case\"false\":case\"lt\":case\"gt\":case\"equals\":case\"and\":case\"or\":case\"not\":return\"bool\";case\"outer\":case\"read\":case\"size\":return\"num\";case\"checked\":return T(e.value);default:return e.type??\"num\"}}var ue=class extends Error{constructor(n,o,a={}){super(o);this.code=n;this.place=a;this.name=\"ComputeError\"}};var te={i32:127,i64:126,f32:125,f64:124},Ke={num:\"f64\",f32:\"f32\",i32:\"i32\",u32:\"i32\",bool:\"i32\"},ne=(e,t)=>`(${e.join(\", \")}) -> ${t||\"nothing\"}`,U=e=>e!==void 0&&\"items\"in e;function E(e,t){return new ue(\"COMPILE\",t===void 0?e:`Line ${t}: ${e}`,t===void 0?{}:{line:t})}var Ce=new Map;function ce(e,t,n){n.split(\" \").forEach((o,a)=>Ce.set(t+o,[e+a]))}for(let[e,t,n]of[[\"i32\",69,103],[\"i64\",80,121]])ce(t,`${e}.`,\"eqz eq ne lt_s lt_u gt_s gt_u le_s le_u ge_s ge_u\"),ce(n,`${e}.`,\"clz ctz popcnt add sub mul div_s div_u rem_s rem_u and or xor shl shr_s shr_u rotl rotr\");for(let[e,t,n]of[[\"f32\",91,139],[\"f64\",97,153]])ce(t,`${e}.`,\"eq ne lt gt le ge\"),ce(n,`${e}.`,\"abs neg ceil floor trunc nearest sqrt add sub mul div min max copysign\");ce(167,\"\",\"i32.wrap_i64 i32.trunc_f32_s i32.trunc_f32_u i32.trunc_f64_s i32.trunc_f64_u i64.extend_i32_s i64.extend_i32_u i64.trunc_f32_s i64.trunc_f32_u i64.trunc_f64_s i64.trunc_f64_u f32.convert_i32_s f32.convert_i32_u f32.convert_i64_s f32.convert_i64_u f32.demote_f64 f64.convert_i32_s f64.convert_i32_u f64.convert_i64_s f64.convert_i64_u f64.promote_f32 i32.reinterpret_f32 i64.reinterpret_f64 f32.reinterpret_i32 f64.reinterpret_i64 i32.extend8_s i32.extend16_s i64.extend8_s i64.extend16_s i64.extend32_s\");[\"i32\",\"i64\"].forEach((e,t)=>[\"f32_s\",\"f32_u\",\"f64_s\",\"f64_u\"].forEach((n,o)=>Ce.set(`${e}.trunc_sat_${n}`,[252,t*4+o])));for(let[e,t]of[[\"unreachable\",0],[\"nop\",1],[\"return\",15],[\"drop\",26],[\"select\",27]])Ce.set(e,[t]);var Mt={br:12,br_if:13,call:16,\"local.get\":32,\"local.set\":33,\"local.tee\":34},je={block:2,loop:3,if:4},vt=5,An=11,$n=64,_n=14,Tn=500;function Ct(e){let t=Rn(e),[n]=t;t.length===1&&U(n)&&C(n.items[0])===\"module\"&&(t=n.items.slice(1));let o=t.map(i=>{if(!U(i)||C(i.items[0])!==\"func\"){let s=U(i)?C(i.items[0])??\"(\":i.text;throw E(`Only (func \\u2026) can stand here, not ${s}.`,i.line)}return In(i)}),a=kt(o.map(({made:i})=>i),\"function\");for(let{made:i,body:s,locals:u}of o)new Ve(i,u,a).run(s);return o.map(({made:i})=>i)}function Rn(e){let t=[],n=[],o=1,a=/\\(;|;;[^\\n]*|[()]|\"(?:[^\"\\\\\\n]|\\\\.)*\"|\\n|[^\\S\\n]+|[^\\s()\";]+|./gu;for(let s=a.exec(e);s;s=a.exec(e)){let[u]=s;if(u===`\n`)o++;else if(u===\"(;\"){let r=o,l=1;for(;l>0;){let p=/\\(;|;\\)|\\n/gu;p.lastIndex=a.lastIndex;let h=p.exec(e);if(!h)throw E(\"This comment has no end.\",r);h[0]===`\n`?o++:l+=h[0]===\"(;\"?1:-1,a.lastIndex=p.lastIndex}}else if(u===\"(\"){let r={items:[],line:o};if((n.at(-1)?.items??t).push(r),n.push(r),n.length>Tn)throw E(\"The brackets are nested too deeply.\",o)}else if(u===\")\"){if(!n.pop())throw E(\"This ) has no (.\",o)}else/^(?:\\s|;;)/u.test(u)||(n.at(-1)?.items??t).push({text:u,line:o})}let i=n.at(-1);if(i)throw E(\"This ( has no ).\",i.line);return t}var C=e=>e&&\"text\"in e?e.text:void 0;function Pt(e){let t=C(e);if(t!==void 0&&Object.hasOwn(te,t))return t;throw E(`A type must be i32, i64, f32 or f64, not ${t??\"(\"}.`,e.line)}function kt(e,t){let n=new Map;return e.forEach(({name:o,line:a},i)=>{if(o!==void 0){if(n.has(o))throw E(`There are two of the ${t} ${o}.`,a);n.set(o,i)}}),n}function In({items:e,line:t}){let n=e.slice(1),o={name:void 0,line:t,params:[],results:[],locals:[],code:[],lines:[]};C(n[0])?.startsWith(\"$\")&&(o.name=C(n.shift()));let a=[],i=[\"export\",\"param\",\"result\",\"local\"],s=0;for(;U(n[0]);n.shift()){let[u,...r]=n[0].items,l=i.indexOf(C(u)??\"\");if(l<0)break;if(l<s)throw E(`(${i[l]} \\u2026) must come before (${i[s]} \\u2026).`,n[0].line);if(s=l,l===0)continue;let p=l!==2&&C(r[0])?.startsWith(\"$\")?C(r.shift()):void 0;if(p!==void 0&&r.length!==1)throw E(`${p} needs one type.`,n[0].line);let h=r.map(Pt);(l===1?o.params:l===2?o.results:o.locals).push(...h),l!==2&&a.push(...h.map(()=>({name:p,line:n[0].line})))}return{made:o,body:n,locals:kt(a,\"local variable\")}}var Ve=class{constructor(t,n,o){this.made=t;this.locals=n;this.functions=o;this.labels=[];this.items=[];this.at=0}run(t){this.sequence(t,this.made.line)}emit(t,...n){this.made.lines.push({at:this.made.code.length,line:t});for(let o of n)this.made.code.push(o)}sequence(t,n){let o=[this.items,this.at];[this.items,this.at]=[t,0];let a=[];for(;this.at<t.length;){let s=t[this.at++];if(U(s)){this.folded(s);continue}let{text:u}=s;if(Object.hasOwn(je,u))this.begin(s),a.push({line:s.line,canElse:u===\"if\"});else if(u===\"else\"||u===\"end\"){let r=a.at(-1);if(!r||u===\"else\"&&!r.canElse)throw E(`This ${u} belongs to no block.`,s.line);if(C(t[this.at])?.startsWith(\"$\")&&C(t[this.at++])!==this.labels.at(-1))throw E(`This ${u} names another block.`,s.line);u===\"else\"?(r.canElse=!1,this.emit(s.line,vt)):(a.pop(),this.finish(s.line))}else this.plain(s,[])}let i=a.at(-1);if(i)throw E(\"This block has no end.\",i.line??n);[this.items,this.at]=o}begin(t){this.labels.push(C(this.items[this.at])?.startsWith(\"$\")?C(this.items[this.at++]):void 0);let n=$n,o=this.items[this.at];if(U(o)&&C(o.items[0])===\"result\"){if(o.items.length!==2)throw E(\"A block has one result at most.\",o.line);n=te[Pt(o.items[1])],this.at++}this.emit(t.line,je[t.text],n)}finish(t){this.labels.pop(),this.emit(t,An)}folded(t){let[n,...o]=t.items;if(!n||U(n))throw E(\"An instruction must stand after (.\",t.line);if(!Object.hasOwn(je,n.text)){let i=o.filter(U),s=o.findIndex(U);if(s>=0&&o.slice(s).some(u=>!U(u)))throw E(`What ${n.text} works on must be in brackets.`,t.line);this.plain(n,i,o.filter(u=>!U(u)));return}let a=[this.items,this.at];if([this.items,this.at]=[o,0],n.text!==\"if\")this.begin(n),this.sequence(o.slice(this.at),t.line);else{let i=(p,h)=>U(p)&&C(p.items[0])===h,s=o.findIndex(p=>i(p,\"then\"));if(s<0)throw E(\"This if has no (then \\u2026).\",t.line);let u=C(o[0])?.startsWith(\"$\")?1:0,r=u+(o[u]&&i(o[u],\"result\")?1:0);this.sequence(o.slice(r,s),t.line),this.begin(n);let l=o[s+1];if(o.length>s+2||l&&!i(l,\"else\"))throw E(\"After (then \\u2026) there can only be one (else \\u2026).\",t.line);this.sequence(o[s].items.slice(1),t.line),l&&(this.emit(l.line,vt),this.sequence(l.items.slice(1),l.line))}this.finish(t.line),[this.items,this.at]=a}plain({text:t,line:n},o,a){let i=()=>{let r=a?a.shift():this.items[this.at++];if(!r||U(r))throw E(`Something is missing after ${t}.`,n);return r},s,u=Ce.get(t);if(u)s=u;else if(Object.hasOwn(Mt,t))s=[Mt[t],...De(this.index(t,i()))];else if(t===\"br_table\"){let r=p=>/^(?:\\$|\\d)/u.test(C(p)??\"\"),l=[this.index(\"br\",i())];for(;r(a?a[0]:this.items[this.at]);)l.push(this.index(\"br\",i()));s=[_n,...De(l.length-1),...l.flatMap(De)]}else if(/^[if](?:32|64)\\.const$/u.test(t))s=Mn(t.slice(0,3),i());else throw E(`${t} cannot be used here.`,n);if(a?.length)throw E(`${a[0].text} cannot stand after ${t}.`,n);for(let r of o)this.folded(r);this.emit(n,...s)}index(t,{text:n,line:o}){if(/^\\d+$/u.test(n))return Number(n)>>>0;let a=t===\"call\"?this.functions.get(n):t.startsWith(\"local\")?this.locals.get(n):this.labels.includes(n)?this.labels.length-1-this.labels.lastIndexOf(n):void 0;if(a===void 0)throw E(`There is no ${n} here.`,o);return a}};function Mn(e,{text:t,line:n}){let o=t.replace(/(?<=[\\da-f])_(?=[\\da-f])/giu,\"\"),a=()=>E(`${t} is not a number of the type ${e}.`,n);if(e===\"i32\"||e===\"i64\"){let l=/^([+-]?)(\\d+|0x[\\da-f]+)$/iu.exec(o);if(!l)throw a();let p=e===\"i32\"?32:64,h=BigInt(l[2])*(l[1]===\"-\"?-1n:1n);if(h<-(1n<<BigInt(p-1))||h>=1n<<BigInt(p))throw a();return[e===\"i32\"?65:66,...vn(BigInt.asIntN(p,h))]}let i=/^([+-]?)(inf|nan)$/u.exec(o);if(!i&&!/^[+-]?(?:\\d+\\.?\\d*(?:e[+-]?\\d+)?|0x[\\da-f]+)$/iu.test(o))throw a();let s=i?i[2]===\"inf\"?1/0:NaN:Number(o.replace(/^[+-]/u,\"\")),u=o.startsWith(\"-\")?-s:s,r=e===\"f32\"?new Uint8Array(Float32Array.of(u).buffer):new Uint8Array(Float64Array.of(u).buffer);if(!i&&!Number.isFinite(e===\"f32\"?Math.fround(u):u))throw a();return[e===\"f32\"?67:68,...r]}function De(e){let t=[];do{let n=e&127;e>>>=7,t.push(e?n|128:n)}while(e);return t}function vn(e){let t=[];for(;;){let n=Number(e&127n);if(e>>=7n,e===(n&64?-1n:0n))return[...t,n];t.push(n|128)}}var Ot={num:\"f32\",f32:\"f32\",i32:\"i32\",u32:\"u32\",bool:\"bool\"},St=\"compute_\";function Ut(e){let t=Cn(e),n=r=>t[r]?.text;t.forEach(({text:r,line:l},p)=>{if(r===\"@\")throw E(\"Attributes (@\\u2026) cannot be used here.\",l);if([\"enable\",\"requires\",\"diagnostic\",\"override\"].includes(r))throw E(`${r} cannot be used here.`,l);if(r.startsWith(St))throw E(`Names cannot begin with ${St}.`,l);if(r===\"var\"&&n(p+1)===\"<\"&&![\"private\",\"function\"].includes(n(p+2)??\"\"))throw E(`Memory of the kind ${n(p+2)} cannot be used here.`,l)});let o=t.findIndex(({text:r},l)=>r===\"fn\"&&n(l+1)===\"kernel\");if(o<0)throw E(\"There is no fn kernel.\");let a=t.findIndex(({text:r},l)=>l>o&&r===\"{\");if(a<0)throw E(\"This fn has no {.\",t[o].line);let i=t.findIndex(({text:r},l)=>l>o&&r===\")\"),s=(r,l)=>t.slice(r,l).map(p=>p.text);return{params:s(o+3,i).join(\" \").split(\",\").map(r=>r.split(\":\")[1]?.trim()??\"\").filter(Boolean),result:n(i+1)===\"->\"?s(i+2,a).join(\"\"):\"\"}}function Cn(e){let t=[],n=1,o=/\\/\\*|\\/\\/[^\\n]*|\\n|[^\\S\\n]+|[\\p{L}_][\\p{L}\\p{N}_]*|[\\d.][\\w.]*|->|./gu;for(let a=o.exec(e);a;a=o.exec(e)){let[i]=a;if(i===`\n`)n++;else if(i===\"/*\"){let s=n;for(let u=1;u>0;){let r=/\\/\\*|\\*\\/|\\n/gu;r.lastIndex=o.lastIndex;let l=r.exec(e);if(!l)throw E(\"This comment has no end.\",s);l[0]===`\n`?n++:u+=l[0]===\"/*\"?1:-1,o.lastIndex=r.lastIndex}}else/^(?:\\s|\\/\\/)/u.test(i)||t.push({text:i,line:n})}return t}var He=64,Pn=`\nstruct compute_Span { start: u32, count: u32 }\n@group(0) @binding(0) var<uniform> compute_span: compute_Span;\n@group(0) @binding(1) var<storage, read> compute_args: array<u32>;\n@group(0) @binding(2) var<storage, read> compute_items: array<u32>;\n@group(0) @binding(3) var<storage, read_write> compute_results: array<u32>;\n@group(0) @binding(4) var<storage, read_write> compute_fault: atomic<u32>;\n@group(0) @binding(5) var<storage, read> compute_data: array<u32>;\nvar<private> compute_failed: bool;\nvar<private> compute_outside: bool;\nfn compute_stop() { compute_failed = true; }\n`,kn=`\nfn ok(x: f32) -> f32 { if ((bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u) { compute_stop(); } return x; }\nfn whole(x: f32) -> f32 { if (floor(ok(x)) != x) { compute_stop(); } return x; }\n// A constant that went through a function is no constant any more, so sums of them are not worked out early.\nfn k(x: f32) -> f32 { return x; }\nfn ki(x: i32) -> i32 { return x; }\nfn ku(x: u32) -> u32 { return x; }\nfn lt(a: f32, b: f32) -> bool { return ok(a) < ok(b); }\nfn gt(a: f32, b: f32) -> bool { return ok(a) > ok(b); }\nfn equals(a: f32, b: f32) -> bool { return ok(a) == ok(b); }\n// A quotient may be a little off, which matters before rounding down. If a whole one fits, it is the right one.\nfn divide(a: f32, b: f32) -> f32 {\n  if (ok(b) == 0f) { compute_stop(); return 0f; }\n  let q = a / b;\n  let near = round(q);\n  return select(q, near, near * b == a);\n}\nfn modulo(a: f32, b: f32) -> f32 {\n  var rest = ok(a) - b * floor(divide(a, b));\n  if (b > 0f) {\n    if (rest < 0f) { rest += b; }\n    if (rest >= b) { rest -= b; }\n  } else {\n    if (rest > 0f) { rest += b; }\n    if (rest <= b) { rest -= b; }\n  }\n  return rest;\n}\nfn moduloi(a: i32, b: i32) -> i32 {\n  if (b == 0) { compute_stop(); return 0; }\n  let rest = a % b;\n  return select(rest, rest + b, rest != 0 && (rest ^ b) < 0);\n}\nfn modulou(a: u32, b: u32) -> u32 { if (b == 0u) { compute_stop(); return 0u; } return a % b; }\n// Cuts off the fraction and wraps around. A number this large is a multiple of 256, so nothing is rounded.\nfn integer(x: f32) -> i32 {\n  let cut = trunc(ok(x));\n  if (abs(cut) < 2147483648f) { return i32(cut); }\n  return bitcast<i32>(u32(cut - floor(cut * 2.3283064365386963e-10f) * 4294967296f));\n}\nfn halves(x: f32) -> f32 { let low = floor(ok(x)); return select(low, low + 1f, x - low >= 0.5f); }\nfn root(x: f32) -> f32 { if (ok(x) < 0f) { compute_stop(); return 0f; } return sqrt(x); }\nfn ln(x: f32) -> f32 { if (ok(x) <= 0f) { compute_stop(); return 0f; } return log(x); }\n// Sine of x degrees and some quarter turns, exact at every quarter.\nfn wave(x: f32, quarters: f32) -> f32 {\n  let q = round(ok(x) / 90f);\n  let rest = (x - q * 90f) * 0.017453292f;\n  let turn = q + quarters - 4f * floor((q + quarters) * 0.25f);\n  let size = select(sin(rest), cos(rest), turn == 1f || turn == 3f);\n  return select(size, -size, turn >= 2f);\n}\nfn unit(x: f32) -> f32 { if (abs(ok(x)) > 1f) { compute_stop(); return 0f; } return x; }\n`,Ft=[\"start\",\"length\",\"rows\",\"columns\"],Sn={f64:e=>`bitcast<f32>(${e(0)})`,f32:e=>`bitcast<f32>(${e(0)})`,i32:e=>`f32(bitcast<i32>(${e(0)}))`,u32:e=>`f32(${e(0)})`,i16:e=>`f32(extractBits(bitcast<i32>(${e(1)}), (at & 1u) * 16u, 16u))`,u16:e=>`f32(extractBits(${e(1)}, (at & 1u) * 16u, 16u))`,i8:e=>`f32(extractBits(bitcast<i32>(${e(2)}), (at & 3u) * 8u, 8u))`,u8:e=>`f32(extractBits(${e(2)}, (at & 3u) * 8u, 8u))`};function On(e,t){return e.length?`\nfn place(x: f32, size: u32) -> u32 {\n  if ((bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u || x < 0f || x >= f32(size) || floor(x) != x) {\n    if (!compute_failed) { compute_outside = true; }\n    compute_stop();\n    return 0u;\n  }\n  return u32(x);\n}\n${e.map((n,o)=>`${Ft.map((a,i)=>`fn ${a}${o}() -> u32 { return compute_args[${t+o*Ft.length+i}]; }`).join(`\n`)}\nfn read${o}(at: u32) -> f32 { return ${Sn[n](a=>`compute_data[start${o}() + (at >> ${a}u)]`)}; }`).join(`\n`)}`:\"\"}var Un={abs:e=>`abs(${e})`,floor:e=>`floor(ok(${e}))`,ceiling:e=>`ceil(ok(${e}))`,round:e=>`halves(${e})`,sqrt:e=>`root(${e})`,sin:e=>`wave(${e}, 0f)`,cos:e=>`wave(${e}, 1f)`,tan:e=>`divide(wave(${e}, 0f), wave(${e}, 1f))`,asin:e=>`(asin(unit(${e})) * 57.29578f)`,acos:e=>`(acos(unit(${e})) * 57.29578f)`,atan:e=>`(atan(ok(${e})) * 57.29578f)`,ln:e=>`ln(${e})`,log:e=>`(ln(${e}) * 0.4342945f)`,\"e ^\":e=>`ok(exp(ok(${e})))`,\"10 ^\":e=>`ok(pow(10f, ok(${e})))`},Fn={lt:\"<\",gt:\">\",equals:\"==\"},Nn={and:\"&\",or:\"|\",xor:\"^\"},Ln={add:\"+\",subtract:\"-\",multiply:\"*\"},Nt=\"if (compute_failed) { break; }\",F=e=>Ot[e],Wn=e=>`${F(e)}()`;function Wt({program:e,bindings:t,arrays:n=[]}){let o=t.map((i,s)=>{let u=e.params[s].type;if(i===\"index\")return`${F(u)}(compute_span.start + id.x)`;let r=i===\"item\"?\"compute_items[id.x]\":`compute_args[${i.arg}]`;return u===\"bool\"?`(${r} != 0u)`:`bitcast<${F(u)}>(${r})`}),a=t.filter(i=>typeof i==\"object\").length;return`${V(e)?Bn(e):`${kn}${On(n,a+e.outer)}\n${e.functions.map((i,s)=>Lt(`f${s}`,i,a)).join(`\n`)}\n${Lt(\"kernel\",e,a)}`}\n${Pn}\n@compute @workgroup_size(${He})\nfn compute_main(@builtin(global_invocation_id) id: vec3<u32>) {\n  if (id.x >= compute_span.count) { return; }\n  let result = kernel(${o.join(\", \")});\n  let bits = ${e.result===\"bool\"?\"u32(result)\":\"bitcast<u32>(result)\"};\n  compute_results[id.x] = bits;${F(e.result)===\"f32\"?`\n  if ((bits & 0x7f800000u) == 0x7f800000u) { compute_stop(); }`:\"\"}\n  if (compute_failed) { atomicMin(&compute_fault, id.x * 2u + select(1u, 0u, compute_outside)); }\n}\n`}function Bn({source:e,params:t,result:n}){let o=Ut(e),a=ne(o.params,o.result),i=ne(t.map(({type:s})=>F(s)),F(n));if(a!==i)throw E(`kernel is ${a}, but the definition of the function needs ${i}.`);return e}function Lt(e,{params:t,locals:n,result:o,body:a},i){let s=0,u=c=>[\"num\",\"f32\"].includes(T(c))?`ok(${r(c)})`:r(c);function r(c){switch(c.op){case\"const\":return P(T(c))?`${c.type===\"i32\"?\"ki(i32\":\"ku(u32\"}(${c.value}))`:`k(${Gn(c.value)})`;case\"true\":case\"false\":return c.op;case\"param\":return`p${c.index}`;case\"local\":return`v${c.index}`;case\"outer\":return`bitcast<f32>(compute_args[${i+c.index}])`;case\"size\":return`f32(${c.what}${c.array}())`;case\"read\":{let{array:g,at:[$,A],channel:_}=c;if(!A)return`read${g}(place(${r($)}, length${g}()))`;let R=`place(${r($)}, rows${g}()) * columns${g}() + place(${r(A)}, columns${g}())`;return`read${g}(${_===void 0?R:`(${R}) * 4u + ${_}u`})`}case\"number\":return`${F(T(c))}(${r(c.value)})`;case\"convert\":return l(c.value,c.type);case\"bits\":return p(c);case\"checked\":return`${c.whole?\"whole\":\"ok\"}(${r(c.value)})`;case\"call\":return`f${c.index}(${c.args.map(r).join(\", \")})`;case\"not\":return`!(${r(c.value)})`;case\"and\":return`(${r(c.left)} & ${r(c.right)})`;case\"or\":return`(${r(c.left)} | ${r(c.right)})`;case\"add\":case\"subtract\":case\"multiply\":return`(${r(c.left)} ${Ln[c.op]} ${r(c.right)})`;case\"divide\":return`divide(${r(c.left)}, ${r(c.right)})`;case\"mod\":return`modulo${T(c)===\"i32\"?\"i\":T(c)===\"u32\"?\"u\":\"\"}(${r(c.left)}, ${r(c.right)})`;case\"math\":return P(T(c))?`abs(${r(c.value)})`:Un[c.name](r(c.value));case\"lt\":case\"gt\":case\"equals\":return P(T(c.left))?`(${r(c.left)} ${Fn[c.op]} ${r(c.right)})`:`${c.op}(${r(c.left)}, ${r(c.right)})`}}function l(c,g){let $=T(c),A=r(c);return F($)===F(g)?A:g===\"num\"||g===\"f32\"?`f32(${A})`:P($)?`bitcast<${g}>(${A})`:g===\"i32\"?`integer(${A})`:`bitcast<u32>(integer(${A}))`}function p({name:c,type:g,left:$,right:A}){if(c===\"left\"||c===\"right\"){let _=g===\"i32\"?`bitcast<u32>(${r(A)})`:r(A);return`(${r($)} ${c===\"left\"?\"<<\":\">>\"} (${_} & 31u))`}return`(${r($)} ${Nn[c]} ${r(A)})`}let h=c=>c.map(d).join(`\n`);function d(c){switch(c.op){case\"set\":return`v${c.index} = ${r(c.value)};`;case\"if\":return`if (${r(c.condition)}) {\n${h(c.then)}\n} else {\n${h(c.otherwise)}\n}`;case\"until\":return`loop {\nif (${r(c.condition)}) { break; }\n${Nt}\n${h(c.body)}\n}`;case\"repeat\":{let g=`r${s++}`;return`var ${g} = u32(max(0f, halves(${r(c.times)})));\nloop {\nif (${g} == 0u) { break; }\n${Nt}\n${g} -= 1u;\n${h(c.body)}\n}`}case\"return\":return`return ${u(c.value)};`}}return`fn ${e}(${t.map(({type:c},g)=>`p${g}: ${F(c)}`).join(\", \")}) -> ${F(o)} {\n${n.map((c,g)=>`var v${g}: ${F(c)};`).join(`\n`)}\n${h(a)}\nreturn ${Wn(o)};\n}`}var Gn=e=>`${Math.fround(e)}f`;var Ur=2**24,Fr=128*1024*1024;function le(e,t){let n=new Map,o=0;return{addresses:e.map(i=>{let s=n.get(i.numbers);if(s!==void 0)return s;let u=o;return n.set(i.numbers,u),o+=t(i),u}),size:o}}var zn=e=>e===\"u8\"||e===\"i8\"?4:e===\"u16\"||e===\"i16\"?2:1,Ye=({kind:e,numbers:t})=>Math.ceil(t.length/zn(e));var L=class extends Error{constructor(n,o){super(o);this.code=n}},Bt=4294967295,Pe=4,re;function qn(){re??(re=jn().then(t=>(t.lost.then(()=>Qe(e)),t),t=>{throw Qe(e),t}));let e=re;return re}function Qe(e){re===e&&(re=void 0)}async function jn(){let t=await globalThis.navigator?.gpu?.requestAdapter({powerPreference:\"high-performance\"});if(!t)throw new L(\"UNAVAILABLE\",\"WebGPU cannot be used here.\");try{return await t.requestDevice()}catch(n){throw new L(\"UNAVAILABLE\",`WebGPU cannot be used here: ${Ze(n)}`)}}function Gt(e){let t=Wt(e),n,o=async a=>{if(a.count===0)return{values:new Float64Array(0)};let i=await qn();try{return n?.device!==i&&(n=await Dn(i,t,V(e.program)?e.program.source.split(`\n`).length:0)),await Yn(n,e,a)}catch(s){throw await Jn(i)?new L(\"DEVICE_LOST\",\"The GPU was lost in the middle of the task. Starting it again may work.\"):s instanceof L?s:new L(\"UNAVAILABLE\",`WebGPU failed: ${Ze(s)}`)}};return(a,i)=>i===void 0?o(a):Vn(i,o(a))}async function Dn(e,t,n){let o=e.createBindGroupLayout({entries:[\"uniform\",\"read-only-storage\",\"read-only-storage\",\"storage\",\"storage\",\"read-only-storage\"].map((i,s)=>({binding:s,visibility:GPUShaderStage.COMPUTE,buffer:{type:i}}))}),a=e.createShaderModule({code:t});try{let i=await e.createComputePipelineAsync({layout:e.createPipelineLayout({bindGroupLayouts:[o]}),compute:{module:a,entryPoint:\"compute_main\"}});return{device:e,layout:o,pipeline:i}}catch(i){let{messages:s}=await a.getCompilationInfo(),u=s.find(({type:r})=>r===\"error\");throw new L(\"COMPILE\",`${u&&u.lineNum<=n?`Line ${u.lineNum}`:\"The GPU does not take the function\"}: ${u?.message??Ze(i)}`)}}async function Vn(e,t){let n=re,o,a=new Promise((i,s)=>{o=setTimeout(()=>{Qe(n),n?.then(u=>u.destroy(),()=>{}),s(new L(\"TIMEOUT\",\"The GPU did not finish in time.\"))},e)});try{return await Promise.race([t,a])}finally{clearTimeout(o)}}var ke=new Map;function Xe(e){ke.get(e)?.buffer.destroy(),ke.delete(e)}function Kn(e,t){let n=ke.get(t);if(n?.device===e)return n.buffer;Xe(t);let{addresses:o,size:a}=le(t,Ye),i=e.createBuffer({size:Math.max(4,a*4),usage:GPUBufferUsage.STORAGE,mappedAtCreation:!0}),s=i.getMappedRange();return t.forEach(({kind:u,numbers:r},l)=>{let p=o[l]*4;u===\"f64\"?new Float32Array(s,p,r.length).set(r):new Uint8Array(s,p).set(new Uint8Array(r.buffer,r.byteOffset,r.byteLength))}),i.unmap(),ke.set(t,{device:e,buffer:i}),i}function Hn(e){let{addresses:t}=le(e,Ye);return e.flatMap(({numbers:n,rows:o,columns:a},i)=>[t[i],n.length,o,a])}async function Yn({device:e,layout:t,pipeline:n},o,{start:a,count:i,items:s,args:u,outer:r,arrays:l=[]}){let p=[],h=(A,_)=>{let R=typeof _==\"number\"?_:Math.max(4,_.byteLength),w=e.createBuffer({size:R,usage:A|GPUBufferUsage.COPY_DST});return p.push(w),typeof _!=\"number\"&&e.queue.writeBuffer(w,0,_),w},{STORAGE:d,UNIFORM:c,COPY_SRC:g,MAP_READ:$}=GPUBufferUsage;try{e.pushErrorScope(\"validation\"),e.pushErrorScope(\"out-of-memory\");let{program:{params:A,result:_},bindings:R}=o,w=A[R.indexOf(\"item\")]?.type,y=w?Xn(s??Qn(a,i),w):new Uint32Array(0),Z=A.filter((N,Ge)=>typeof R[Ge]==\"object\").map(({type:N})=>N),B=h(d|g,i*4),ge=h(d|g,Uint32Array.of(Bt)),J=h($,Pe+i*4),f=[h(c,Uint32Array.of(a,i)),h(d,Zn([...u,...r,...Hn(l)],N=>Z[N]??(N<u.length+r.length?\"num\":\"u32\"))),h(d,y),B,ge,l.length?Kn(e,l):h(d,4)],x=e.createCommandEncoder(),M=x.beginComputePass();M.setPipeline(n),M.setBindGroup(0,e.createBindGroup({layout:t,entries:f.map((N,Ge)=>({binding:Ge,resource:{buffer:N}}))})),M.dispatchWorkgroups(Math.ceil(i/He)),M.end(),x.copyBufferToBuffer(ge,0,J,0,Pe),x.copyBufferToBuffer(B,0,J,Pe,i*4),e.queue.submit([x.finish()]);let[xe,...we]=await Promise.all([J.mapAsync(GPUMapMode.READ).then(()=>{},N=>N),e.popErrorScope(),e.popErrorScope()]),Ee=we.find(N=>N)??xe;if(Ee)throw new Error(Ee.message);let Ae=J.getMappedRange(),[Be]=new Uint32Array(Ae,0,1);return Be!==Bt?{fault:a+(Be>>>1),...Be%2?{}:{outside:!0}}:{values:new Float64Array(new zt[_](Ae,Pe,i))}}finally{for(let A of p)A.destroy()}}var zt={num:Float32Array,f32:Float32Array,i32:Int32Array,u32:Uint32Array,bool:Uint32Array};function Qn(e,t){let n=new Float64Array(t);for(let o=0;o<t;o++)n[o]=e+o;return n}function Xn(e,t){let n=new Uint32Array(e.length);return new zt[t](n.buffer).set(e),n}function Zn(e,t){let n=new Uint32Array(e.length),o={num:new Float32Array(n.buffer),i32:new Int32Array(n.buffer),u32:n};for(let a=0;a<e.length;a++){let i=t(a);o[i===\"f32\"?\"num\":i===\"bool\"?\"u32\":i][a]=e[a]}return n}function Jn(e){return Promise.race([e.lost.then(()=>!0),new Promise(t=>{setTimeout(()=>t(!1),100)})])}var Ze=e=>e instanceof Error?e.message:String(e);function oe(e,t){let n=e%t;return n/t<0?n+t:n}var Je=e=>Math.PI*e/180,et=e=>Math.round(e*1e10)/1e10,Se={abs:Math.abs,floor:Math.floor,ceiling:Math.ceil,sqrt:Math.sqrt,round:Math.round,sin:e=>et(Math.sin(Je(e))),cos:e=>et(Math.cos(Je(e))),tan:e=>{let t=e%360;return t===90||t===-270?1/0:t===-90||t===270?-1/0:et(Math.tan(Je(t)))},asin:e=>Math.asin(e)*180/Math.PI,acos:e=>Math.acos(e)*180/Math.PI,atan:e=>Math.atan(e)*180/Math.PI,ln:Math.log,log:e=>Math.log(e)/Math.LN10,\"e ^\":Math.exp,\"10 ^\":e=>Math.pow(10,e)},G={num:e=>e,f32:Math.fround,i32:e=>e|0,u32:e=>e>>>0};function qt(e,t,n,o){switch(e){case\"and\":return G[t](n&o);case\"or\":return G[t](n|o);case\"xor\":return G[t](n^o);case\"left\":return G[t](n<<o);case\"right\":return t===\"i32\"?n>>o:n>>>o}}function Dt({program:e,bindings:t}){let n={outer:[],functions:[],arrays:[]};for(let i of e.functions)n.functions.push(jt(i,n));let o=jt(e,n),a=[];return({start:i,count:s,items:u,args:r,outer:l,arrays:p=[]})=>{let h=new Float64Array(s);n.outer=l,n.arrays=p;for(let d=0;d<s;d++){t.forEach((c,g)=>{a[g]=c===\"index\"?i+d:c===\"item\"?u?u[d]:i+d:r[c.arg]});try{h[d]=o(a)}catch(c){if(c===Oe)return{fault:i+d};if(c===Vt)return{fault:i+d,outside:!0};throw c}}return{values:h}}}var Oe=Symbol(\"A number that cannot be used\"),Vt=Symbol(\"A place that an array does not have\"),I=e=>e!==e?0:e;function rt(e){if(e!==e)throw Oe;return e}function Kt(e){if(!Number.isFinite(e))throw Oe;return e}function er(e){if(!Number.isInteger(e))throw Oe;return e}function tt(e,t){if(!(Number.isInteger(e)&&e>=0&&e<t))throw Vt;return e}function jt({params:e,locals:t,body:n},o){let a=new Float64Array(e.length+t.length),i=fe(n,e.length,o);return s=>(a.set(s),a.fill(0,e.length),Kt(i(a)))}function fe(e,t,n){let o=e.map(a=>tr(a,t,n));return a=>{for(let i of o){let s=i(a);if(s!==void 0)return s}}}function tr(e,t,n){let o=a=>Ht(a,t,n);switch(e.op){case\"set\":{let a=o(e.value),i=t+e.index;return s=>{s[i]=a(s)}}case\"if\":{let a=o(e.condition),i=fe(e.then,t,n),s=fe(e.otherwise,t,n);return u=>a(u)?i(u):s(u)}case\"until\":{let a=o(e.condition),i=fe(e.body,t,n);return s=>{for(;!a(s);){let u=i(s);if(u!==void 0)return u}}}case\"repeat\":{let a=o(e.times),i=fe(e.body,t,n);return s=>{for(let u=I(a(s));u>=.5;u--){let r=i(s);if(r!==void 0)return r}}}case\"return\":return o(e.value)}}function Ht(e,t,n){let o=s=>Ht(s,t,n);switch(e.op){case\"const\":{let{value:s}=e;return()=>s}case\"true\":return()=>1;case\"false\":return()=>0;case\"param\":{let{index:s}=e;return u=>u[s]}case\"local\":{let s=t+e.index;return u=>u[s]}case\"number\":return o(e.value);case\"convert\":{let s=o(e.value),u=G[e.type];return r=>u(s(r))}case\"outer\":{let{index:s}=e;return()=>n.outer[s]}case\"size\":{let{array:s,what:u}=e;return()=>{let r=n.arrays[s];return u===\"length\"?r.numbers.length:r[u]}}case\"read\":{let{array:s,channel:u}=e,[r,l]=e.at.map(o);return l?p=>{let{numbers:h,rows:d,columns:c}=n.arrays[s],g=tt(r(p),d)*c+tt(l(p),c);return h[u===void 0?g:g*4+u]}:p=>{let{numbers:h}=n.arrays[s];return h[tt(r(p),h.length)]}}case\"checked\":{let s=o(e.value);return e.whole?u=>er(s(u)):u=>Kt(s(u))}case\"call\":{let s=n.functions[e.index],u=e.args.map(o);return r=>s(u.map(l=>l(r)))}case\"not\":{let s=o(e.value);return u=>s(u)^1}case\"math\":{let s=o(e.value),u=Se[e.name],r=G[e.type??\"num\"];return l=>r(u(I(s(l))))}}let a=o(e.left),i=o(e.right);if(e.op===\"bits\"){let{name:s,type:u}=e;return r=>qt(s,u,a(r),i(r))}if(\"type\"in e&&e.type){let s=G[e.type],u=P(e.type);switch(e.op){case\"add\":return r=>s(I(a(r))+I(i(r)));case\"subtract\":return r=>s(I(a(r))-I(i(r)));case\"multiply\":return u?r=>s(Math.imul(a(r),i(r))):r=>s(I(a(r))*I(i(r)));case\"divide\":return r=>s(I(a(r))/I(i(r)));case\"mod\":return u?r=>s(rt(oe(a(r),i(r)))):r=>s(oe(I(a(r)),I(i(r))))}}switch(e.op){case\"add\":return s=>I(a(s))+I(i(s));case\"subtract\":return s=>I(a(s))-I(i(s));case\"multiply\":return s=>I(a(s))*I(i(s));case\"divide\":return s=>I(a(s))/I(i(s));case\"mod\":return s=>oe(I(a(s)),I(i(s)));case\"lt\":return s=>nt(a(s),i(s),(u,r)=>u<r);case\"gt\":return s=>nt(a(s),i(s),(u,r)=>u>r);case\"equals\":return s=>nt(a(s),i(s),(u,r)=>u===r);case\"and\":return s=>a(s)&i(s);case\"or\":return s=>a(s)|i(s)}}function nt(e,t,n){return rt(e),rt(t),n(e,t)?1:0}var O=124,tn=125,q=127,k=64,b=32,K=33,z=34,pe=16,v=11,nr=15,H=0,ut=2,ct=3,j=4,Yt=5,lt=12,ft=13,me=27,S=65,ot=69,rr=78,ae=106,de=113,mt=114,pt=97,he=98,dt=99,or=100,st=102,bt=160,ye=161,sr=166,D=183,Ue={abs:153,ceiling:155,floor:156,sqrt:159},ir={add:bt,subtract:ye,multiply:162,divide:163},Qt={lt:dt,gt:or,equals:pt},nn=187,ar=182,ur=91,Xt=92,Zt={abs:139,ceiling:141,floor:142,sqrt:145},Jt={add:146,subtract:147,multiply:148,divide:149},cr=71,ht=72,rn=107,on=115,lr=111,fr=112,en={add:ae,subtract:rn,multiply:108},mr={i32:{lt:ht,gt:74,equals:70},u32:{lt:73,gt:75,equals:70}},it={and:de,or:mt,xor:on,left:116},pr=153,Le=170,sn=171,We=184,se={num:[],f32:[nn],i32:[D],u32:[We],bool:[D]},ie={num:[],f32:[ar],i32:[Le],u32:[sn],bool:[Le]},dr={f64:{size:3,code:[43,3,0]},f32:{size:2,code:[42,2,0,nn]},i32:{size:2,code:[40,2,0,D]},u32:{size:2,code:[40,2,0,We]},i16:{size:1,code:[46,1,0,D]},u16:{size:1,code:[47,1,0,D]},i8:{size:0,code:[44,0,0,D]},u8:{size:0,code:[45,0,0,D]}},be=[\"address\",\"length\",\"rows\",\"columns\"],hr=65536;function yr(e){let{program:t,bindings:n,arrays:o=[]}=e;if(V(t))return br({program:t,bindings:n});let a=[],i=(l,p,h)=>{let d=a.findIndex(c=>c.name===l);return d>=0?d:a.push({name:l,arity:p,apply:h})-1},s=[...t.functions,t],u=()=>s.map(l=>({params:l.params.map(({type:p})=>yt(p)),results:[yt(l.result)],body:gr(l,i,p=>a.length+p,t.outer,o)}));u();let r=u();return{bytes:an(e,r,a,s.length-1,t.outer),imports:Object.fromEntries(a.map(({name:l,apply:p})=>[l,p]))}}function br({program:e,bindings:t}){let n=Ct(e.source),o=n.length===1?0:n.findIndex(({name:d})=>d===\"$kernel\");if(o<0)throw E(n.length?\"One of the functions must have the name $kernel.\":\"There is no function.\");let{params:a,results:i,line:s}=n[o],u=ne(a,i.join(\" \")),r=ne(e.params.map(({type:d})=>Ke[d]),Ke[e.result]);if(u!==r)throw E(`The function is ${u}, but its definition needs ${r}.`,s);let l=n.map(d=>({params:d.params.map(c=>te[c]),results:d.results.map(c=>te[c]),body:xt(d.locals.map(c=>te[c]),d.code)})),p={end:0};return{bytes:an({program:e,bindings:t},l,[],o,0,p),imports:{},lineAt(d){let c=p.end;for(let g=n.length-1;g>=0;g--){let $=c-l[g].body.length,{code:A,lines:_,line:R}=n[g];if(d>=$)return _.filter(({at:w})=>c-1-A.length+w<=d).at(-1)?.line??R;c=$}}}}var yt=e=>e===\"num\"?O:e===\"f32\"?tn:q;function an({program:{params:e,result:t},bindings:n,arrays:o=[]},a,i,s,u,r){let l=n.reduce((w,y)=>typeof y==\"object\"?Math.max(w,y.arg+1):w,0),p=4+l+u,h=Array.from({length:u},(w,y)=>y),d=[b,1,b,...m(p),D,bt],c=n.flatMap((w,y)=>[...w===\"index\"?d:w===\"item\"?[b,2,43,3,0]:[b,...m(4+w.arg)],...ie[e[y].type]]),g=(w,y)=>[b,...m(w),S,y,ae,K,...m(w)],$=!r||![\"num\",\"f32\"].includes(t)?[]:[z,...m(p+1),b,...m(p+1),ye,...W(0),he,j,k,H,v,b,...m(p+1)],A=xt([q,O],[...h.flatMap(w=>[b,...m(4+l+w),36,...m(1+w)]),ut,k,ct,k,b,...m(p),b,0,rr,ft,1,b,...m(p),36,0,b,3,...c,pe,...m(i.length+s),...se[t],...$,57,3,0,...g(2,8),...g(3,8),...g(p,1),lt,0,v,v]),_=[Fe([O],[O]),Fe([O,O],[O]),...a.map(w=>Fe(w.params,w.results)),Fe([q,O,q,q,...Array(l+u).fill(O)],[])],R=new Uint8Array([0,97,115,109,1,0,0,0,...X(1,_),...X(2,i.map(({name:w,arity:y})=>[...Q(\"m\"),...Q(w),0,y-1])),...X(3,[...a,\"map\"].map((w,y)=>m(2+y))),...X(5,[[0,1]]),...X(6,[[q,1,S,0,v],...h.map(()=>[O,1,...W(0),v]),...Array.from({length:1+o.length*be.length},()=>[q,1,S,0,v])]),...X(7,[[...Q(\"map\"),0,...m(i.length+a.length)],[...Q(\"memory\"),2,0],[...Q(\"at\"),3,0],[...Q(\"outside\"),3,...m(1+u)],...o.flatMap((w,y)=>be.map((Z,B)=>[...Q(`${Z}${y}`),3,...m(un(u,y,B))]))]),...X(10,[...a.map(({body:w})=>w),A])]);return r&&(r.end=R.length-A.length),R}var un=(e,t,n)=>2+e+t*be.length+n;function gr({params:e,locals:t,body:n},o,a,i,s){let u=e.length,r=u+t.length,l=r+1,p=r+2,h=r+3,d=r+4,c=r+5,g=0,$=f=>{let x=y(f);return T(f)===\"f32\"?[...x,z,...m(h),b,...m(h),Jt.subtract,...at(0),Xt,j,k,H,v,b,...m(h)]:T(f)!==\"num\"?x:[...x,z,...m(r),b,...m(r),ye,...W(0),he,j,k,H,v,b,...m(r)]},A=f=>{let x=y(f);return Ne(f)?x:T(f)===\"f32\"?[...x,K,...m(h),b,...m(h),...at(0),b,...m(h),b,...m(h),ur,me]:[...x,K,...m(r),b,...m(r),...W(0),b,...m(r),b,...m(r),pt,me]},_=(f,x)=>[35,...m(un(i,f,be.indexOf(x)))],R=(f,x,M)=>[...y(f),z,...m(r),...W(0),st,b,...m(r),..._(x,M),We,dt,de,b,...m(r),Ue.floor,b,...m(r),pt,de,ot,j,k,S,1,36,...m(1+i),H,v,b,...m(r),sn],w=f=>[...A(f),...se[T(f)]];function y(f){switch(f.op){case\"const\":return f.type===\"f32\"?at(f.value):f.type===\"i32\"||f.type===\"u32\"?xr(f.value):W(f.value);case\"true\":return[S,1];case\"false\":return[S,0];case\"param\":return[b,...m(f.index)];case\"local\":return[b,...m(u+f.index)];case\"number\":return[...y(f.value),...P(T(f))?[]:[D,...ie[T(f)]]];case\"convert\":return Z(f.value,f.type);case\"outer\":return[35,...m(1+f.index)];case\"size\":return[..._(f.array,f.what),We];case\"read\":{let{array:x,at:[M,xe],channel:we}=f,{size:Ee,code:Ae}=dr[s[x]];return[..._(x,\"address\"),...xe?[...R(M,x,\"rows\"),..._(x,\"columns\"),en.multiply,...R(xe,x,\"columns\"),ae]:R(M,x,\"length\"),...we===void 0?[]:[S,2,it.left,S,we,ae],S,Ee,it.left,ae,...Ae]}case\"checked\":return[...$(f.value),...f.whole?T(f)===\"f32\"?[Zt.floor,b,...m(h),Xt,j,k,H,v,b,...m(h)]:[Ue.floor,b,...m(r),he,j,k,H,v,b,...m(r)]:[]];case\"call\":return[...f.args.flatMap(y),pe,...m(a(f.index))];case\"not\":return[...y(f.value),ot];case\"and\":return[...y(f.left),...y(f.right),de];case\"or\":return[...y(f.left),...y(f.right),mt];case\"add\":case\"subtract\":case\"multiply\":case\"divide\":return[...A(f.left),...A(f.right),P(T(f))&&f.op!==\"divide\"?en[f.op]:T(f)===\"f32\"?Jt[f.op]:ir[f.op]];case\"mod\":{let x=T(f);return x===\"u32\"?[...y(f.left),...y(f.right),fr]:x===\"i32\"?[...y(f.left),...y(f.right),z,...m(d),lr,z,...m(c),b,...m(d),ae,b,...m(c),b,...m(c),S,0,cr,b,...m(c),b,...m(d),on,S,0,ht,de,me]:[...w(f.left),...w(f.right),pe,...m(o(\"mod\",2,oe)),...ie[x]]}case\"bits\":return[...y(f.left),...y(f.right),f.name===\"right\"?f.type===\"i32\"?117:118:it[f.name]];case\"math\":{let x=T(f);if(P(x))return[S,0,...y(f.value),z,...m(c),rn,b,...m(c),b,...m(c),S,0,ht,me];let M=(x===\"f32\"?Zt:Ue)[f.name];return M!==void 0?[...A(f.value),M]:f.name===\"round\"?[...w(f.value),z,...m(l),Ue.floor,z,...m(p),...W(1),bt,b,...m(p),b,...m(l),b,...m(p),ye,...W(.5),st,me,b,...m(l),sr,...ie[x]]:[...w(f.value),pe,...m(o(f.name,1,Se[f.name])),...ie[x]]}case\"lt\":case\"gt\":case\"equals\":{let x=T(f.left);if(P(x))return[...y(f.left),...y(f.right),mr[x][f.op]];let M=[...y(f.left),...se[x],...y(f.right),...se[x]];return Ne(f.left)&&Ne(f.right)?[...M,Qt[f.op]]:[...M,K,...m(l),K,...m(r),b,...m(r),b,...m(r),he,b,...m(l),b,...m(l),he,mt,j,k,H,v,b,...m(r),b,...m(l),Qt[f.op]]}}}function Z(f,x){let M=T(f);return P(x)?P(M)?y(f):[...y(f),...se[M],z,...m(r),pr,...W(2**31),dt,j,q,b,...m(r),Le,Yt,b,...m(r),pe,...m(o(\"i32\",1,G.i32)),Le,v]:M===x?y(f):[...y(f),...se[M],...ie[x]]}let B=f=>f.flatMap(ge);function ge(f){switch(f.op){case\"set\":return[...y(f.value),K,...m(u+f.index)];case\"if\":return[...y(f.condition),j,k,...B(f.then),...f.otherwise.length?[Yt,...B(f.otherwise)]:[],v];case\"until\":return[ut,k,ct,k,...y(f.condition),ft,1,...B(f.body),lt,0,v,v];case\"repeat\":{let x=c+1+g++;return[...A(f.times),K,...m(x),ut,k,ct,k,b,...m(x),...W(.5),st,ot,ft,1,...B(f.body),b,...m(x),...W(1),ye,K,...m(x),lt,0,v,v]}case\"return\":return[...$(f.value),nr]}}let J=B(n);return xt([...t.map(yt),O,O,O,tn,q,q,...Array(g).fill(O)],[...J,H])}function gt(e){let{bytes:t,imports:n}=yr(e),{exports:o}=new WebAssembly.Instance(new WebAssembly.Module(t),{m:n}),a=o.memory,i=o.at,s=o.map,u=d=>o[d],r,l=0,p=d=>{let c=Math.ceil((d-a.buffer.byteLength)/hr);c>0&&a.grow(c)},h=d=>{let{addresses:c,size:g}=le(d,({numbers:$})=>Math.ceil($.byteLength/8)*8);l=g,p(l),d.forEach(({numbers:$,rows:A,columns:_},R)=>{new Uint8Array(a.buffer).set(new Uint8Array($.buffer,$.byteOffset,$.byteLength),c[R]),[c[R],$.length,A,_].forEach((w,y)=>{u(`${be[y]}${R}`).value=w})}),r=d};return({start:d,count:c,items:g,args:$,outer:A,arrays:_})=>{_&&_!==r&&h(_);let R=c*8;if(p(l+R*2),e.bindings.includes(\"item\")){let w=new Float64Array(a.buffer,l,c);if(g)w.set(g);else for(let y=0;y<c;y++)w[y]=d+y}try{s(c,d,l,l+R,...$,...A)}catch(w){if(w instanceof WebAssembly.RuntimeError){let y=u(\"outside\").value===1;return u(\"outside\").value=0,{fault:d+i.value,...y?{outside:y}:{}}}throw w}return{values:new Float64Array(a.buffer,l+R,c).slice()}}}function Ne(e){return[\"const\",\"param\",\"number\",\"outer\",\"checked\",\"call\",\"read\",\"size\"].includes(e.op)?!0:e.op===\"convert\"?Ne(e.value)||P(e.type):P(T(e))?!0:e.op===\"math\"&&[\"abs\",\"floor\",\"ceiling\",\"round\"].includes(e.name)}function m(e){let t=[];do{let n=e&127;e>>>=7,t.push(e?n|128:n)}while(e);return t}var W=e=>[68,...new Uint8Array(new Float64Array([e]).buffer)],at=e=>[67,...new Uint8Array(new Float32Array([e]).buffer)];function xr(e){let t=[S];for(e|=0;;){let n=e&127;if(e>>=7,e===(n&64?-1:0))return[...t,n];t.push(n|128)}}var Q=e=>{let t=[...e].map(n=>n.charCodeAt(0));return[...m(t.length),...t]},Fe=(e,t)=>[96,...m(e.length),...e,...m(t.length),...t];function xt(e,t){let n=[...m(e.length),...e.flatMap(o=>[1,o]),...t,v];return[...m(n.length),...n]}function X(e,t){if(t.length===0)return[];let n=[...m(t.length),...t.flat()];return[e,...m(n.length),...n]}function wr(){let e=new Map,t=new Map;return{forget(n){let o=t.get(n);o&&Xe(o),t.delete(n)},async run({id:n,prepare:o,range:a,task:i,arrays:s,limitMs:u}){let r=e.get(n);if(!r){if(!o)throw new Error(\"The kernel was not sent.\");r={...Er(o.kernel,o.engine),collect:o.kernel.collect},e.set(n,r)}i!==void 0&&s&&t.set(i,s);let l=i===void 0?void 0:t.get(i),p=performance.now(),h;try{h=await r.run(l?{...a,arrays:l}:a,u),r.collect&&\"values\"in h&&(h={found:It(h.values,a.start)})}catch(c){if(!(c instanceof L))throw c;h={failed:c.code,message:c.message}}let d={...h,engine:r.engine,ms:performance.now()-p};return\"values\"in d?ve(d,[d.values.buffer]):\"found\"in d?ve(d,[d.found.buffer]):d}}}function Er(e,t){if(t===\"webgpu\")return{engine:\"webgpu\",run:Gt(e)};if(V(e.program))return{engine:\"wasm\",run:gt(e)};if(t!==\"js\")try{return{engine:\"wasm\",run:gt(e)}}catch(n){if(t===\"wasm\")throw new Error(`WebAssembly cannot be used here: ${String(n)}`)}return{engine:\"js\",run:Dt(e)}}var cn=()=>Me(wr());cn();})();\n/*! Bundled license information:\n\ncomlink/dist/esm/comlink.mjs:\n  (**\n   * @license\n   * Copyright 2019 Google LLC\n   * SPDX-License-Identifier: Apache-2.0\n   *)\n*/\n";
// src/make-worker.ts
/** The Worker travels inside the extension file, so it needs no address of its own. */
function makeWorker() {
	const url = URL.createObjectURL(new Blob([worker_source_default], { type: "text/javascript" }));
	try {
		return new Worker(url);
	} finally {
		URL.revokeObjectURL(url);
	}
}
// src/signature.ts
/** A handwritten function with the types that the definition gives it. Without `returns`, it gives a number. */
function handwritten(source, language, text) {
	const returned = source.returns?.type;
	if (returned !== void 0 && ![
		"number",
		"integer",
		"boolean"
	].includes(String(returned))) throw new ComputeError("NOT_CONVERTIBLE", `${source.name} is defined to return ${JSON.stringify(returned)}, not a number or a boolean.`);
	return {
		language,
		source: text,
		params: parametersOf(source),
		result: returned === "boolean" ? "bool" : returnTypeOf(source) ?? "num",
		...wantsDouble(source) ? { double: true } : {}
	};
}
// src/single-precision.ts
/** Up to here a 32-bit number holds every whole number. */
var LARGEST_WHOLE = 2 ** 24;
var fits = (value) => Number.isInteger(value) ? Math.abs(value) <= LARGEST_WHOLE : Number.isFinite(Math.fround(value));
/** Refuses, before a task starts, numbers that would become others on a GPU. */
function checkSinglePrecision(program, input, args, outer, bindings) {
	if (program.double) throw new ComputeError("NOT_CONVERTIBLE", "The function asks for numbers of 64 bits (f64 or the format double), which WebGPU does not have.");
	const plain = (binding) => program.params[bindings.findIndex(binding)]?.type === "num";
	const check = (value, what, item) => {
		if (fits(value)) return;
		throw new ComputeError("INVALID_INPUT", `${typeof what === "string" ? what : what()} is ${value}. WebGPU works with 32-bit numbers, which hold whole numbers only up to ${LARGEST_WHOLE}.`, item === void 0 ? {} : { item });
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
	for (const { body } of [...program.functions, program]) JSON.stringify(body, (_, node) => {
		const { op, value, type } = node ?? {};
		if (op === "const" && type === void 0) check(value, "A number in the function");
		return node;
	});
}
// src/extension.ts
var KEPT_TASKS = 100;
var blockDefinitions = block_definitions_default.blocks;
var ComputeExtension = class {
	constructor(scratch, manager) {
		this.scratch = scratch;
		this.tasks = /* @__PURE__ */ new Map();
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
			for (const task of this.tasks.values()) if (task.targetId === target.id) task.handle?.cancel("The sprite that started the task is gone.");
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
				arguments: Object.fromEntries(Object.entries(block.arguments).map(([name, { type, ...rest }]) => [name, {
					type: this.scratch.ArgumentType[type],
					...rest
				}]))
			})),
			menus: Object.fromEntries(Object.entries(menus).map(([name, { acceptReporters, items }]) => [name, {
				acceptReporters,
				items: items.map((item) => {
					const { text, value } = typeof item === "string" ? {
						text: item,
						value: item
					} : item;
					return {
						text: menuText(text),
						value
					};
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
		this.startThenCall(args, () => readGiven(args.ITEMS, this.buffers), util, {
			...this.target(args),
			collect: true
		});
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
		return this.startPromise(args, () => readGiven(args.ITEMS, this.buffers), util, {
			...this.target(args),
			collect: true
		});
	}
	target({ BUFFER }) {
		return { buffer: this.scratch.Cast.toString(BUFFER) };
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
			case "state": return task.state;
			case "progress": return task.progress;
			case "engine": return task.engine;
			case "time": return task.ms;
			case "error": return task.error;
			default: return "";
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
			const text = this.scratch.Cast.toString(SOURCE);
			const key = implementationKey(source, language);
			this.implementations.delete(key);
			if (text.trim() === "") return;
			try {
				const program = handwritten(source, language, text);
				if (language === "wat") checkWat(program);
				else checkWgsl(program);
				this.implementations.set(key, { source: text });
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
			const requests = ["js", engine].map((choice) => this.request({
				...args,
				ENGINE: choice
			}, given, util.target.id, MAX_BUFFER));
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
			return JSON.stringify({
				item,
				blocks: shown(blocks[item]),
				engine: shown(found[item])
			});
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
			const input = readItems(given, {
				rule: "number",
				type
			}, MAX_BUFFER);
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
		this.attempt(() => this.buffers.replace(this.scratch.Cast.toString(BUFFER), this.scratch.Cast.toNumber(INDEX), this.scratch.Cast.toNumber(VALUE)));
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
		return bitOperation(BIT_OPERATIONS[this.scratch.Cast.toString(OPERATION)] ?? "and", type, this.into(A, type), this.into(B, type));
	}
	/** The same as a converted function does. */
	into(value, type) {
		return fit[NUMBER_TYPES[this.scratch.Cast.toString(type)] ?? "num"](this.scratch.Cast.toNumber(value));
	}
	lastError() {
		return this.error;
	}
	startThenCall(args, input, util, into) {
		const callee = this.scratch.Cast.toString(args.THEN);
		const targetId = util.target.id;
		this.start(args, input, into, targetId, (outcome, task) => {
			if (outcome.state !== "cancelled") this.callBack(callee, targetId, outcome, task, into);
		});
	}
	startPromise(args, input, util, into) {
		const port = this.port();
		if (!port) {
			this.error = describe(noPort());
			return "";
		}
		return JSON.stringify(port.adopt(new Promise((resolve, reject) => {
			this.start(args, input, into, util.target.id, (outcome) => {
				if (outcome.state === "done") resolve(outcome.result);
				else reject(new Error(outcome.error));
			});
		})));
	}
	/** Every start makes a task, also one that cannot run, so that its end is always reported the same way. */
	start(args, input, into, targetId, settled) {
		const task = {
			id: ++this.taskCount,
			targetId,
			state: "queued",
			progress: 0,
			engine: "",
			ms: 0,
			error: ""
		};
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
			const { request, program, source } = this.request(args, given, targetId, into ? MAX_BUFFER : MAX_ITEMS, into?.collect);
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
					finish(outcome.state === "done" ? this.keep(outcome.values, program, source, into, shapeOf(given)) : {
						state: outcome.state,
						error: describe(outcome.error)
					});
				}
			});
		} catch (error) {
			this.error = describe(error);
			queueMicrotask(() => finish({
				state: "failed",
				error: describe(error)
			}));
		}
	}
	request(args, given, targetId, max, collect) {
		const engine = readEngine(this.scratch.Cast.toString(args.ENGINE));
		const { source, program, outer: variables, arrays: sources } = this.programFor(args.FUNCTION, engine, targetId);
		if (collect) checkCondition(source, program);
		const { bindings, args: values, itemRule } = bindArguments(source, program.params, args.ARGS, "count" in given);
		const outer = variables.map((variable) => this.read(variable));
		const input = readItems(given, itemRule, max);
		if (engine === "webgpu") checkSinglePrecision(program, input, values, outer, bindings);
		const arrays = this.readArrays(sources, engine === "webgpu");
		if (engine === "webgpu") checkGpuBytes(arrays);
		const reading = arrays.length > 0;
		return {
			request: {
				kernel: {
					program,
					bindings,
					...collect ? { collect } : {},
					...reading ? { arrays: arrays.map(({ kind }) => kind) } : {}
				},
				input,
				args: values,
				outer,
				...reading ? { arrays } : {},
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
		return {
			source,
			program: handwritten(source, language, written.source),
			outer: [],
			arrays: []
		};
	}
	/** The outcome of a task that is done, in the buffer if there is one. */
	keep(values, program, source, into, shape) {
		if (into?.collect) return this.store(into.buffer, "u32", values, void 0);
		const item = ["num", "f32"].includes(program.result) && source.returns?.type === "integer" ? firstFraction(values) : -1;
		if (item >= 0) return {
			state: "failed",
			error: describe(new ComputeError("NUMERIC", `Item ${item} (from 0) gives ${values[item]}, not a whole number.`, { item }))
		};
		if (!into) return {
			state: "done",
			result: program.result === "bool" ? Array.from(values, (value) => value === 1) : [...values]
		};
		return this.store(into.buffer, program.result, values, shape);
	}
	store(name, type, values, shape) {
		try {
			this.buffers.set(name, type, values, shape);
			return {
				state: "done",
				result: name
			};
		} catch (error) {
			return {
				state: "failed",
				error: describe(error)
			};
		}
	}
	callBack(callee, targetId, outcome, task, into) {
		const port = this.port();
		if (!port || !this.runtime?.getTargetById(targetId)) return;
		const all = {
			result: outcome.state === "done" ? outcome.result : into ? "" : [],
			error: outcome.state === "done" ? "" : outcome.error,
			task: task.id
		};
		const declared = port.resolve(callee, targetId)?.parameters.properties ?? {};
		callFunction(port, callee, Object.fromEntries(Object.entries(all).filter(([name]) => Object.hasOwn(declared, name))), targetId).then((failure) => {
			if (failure !== void 0) this.error = `The function to call afterwards failed: ${failure}`;
		});
	}
	conversionNotes(targetId, locale) {
		const notes = /* @__PURE__ */ new Map();
		if (!this.runtime || !this.port()) return [];
		const originals = this.runtime.targets.filter(({ isOriginal }) => isOriginal !== false);
		for (const { callee, targetId: from, collect } of readUses(originals, extensionConfig.id)) {
			let source;
			try {
				source = this.port()?.resolve(callee, from);
				if (!source) continue;
				const { program } = this.convert(callee, from);
				if (collect) checkCondition(source, program);
			} catch (error) {
				if (!source || !(error instanceof ComputeError)) continue;
				const place = error.place.blockId && error.place.targetId ? error.place : source;
				if (place.targetId === targetId && !notes.has(place.blockId)) notes.set(place.blockId, {
					blockId: place.blockId,
					message: noteText(callee, error, locale)
				});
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
		return {
			source,
			...lowerFunction(source, {
				port,
				callOpcode: calls?.opcode,
				blocksOf: (id) => this.runtime?.getTargetById(id)?.blocks._blocks ?? {}
			})
		};
	}
	/** A variable that holds a number, as a number or as typed text. */
	read({ targetId, id, name }) {
		const value = this.runtime?.getTargetById(targetId)?.lookupVariableById(id)?.value;
		const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
		if (typeof number !== "number" || !Number.isFinite(number)) throw new ComputeError("INVALID_INPUT", `The variable ${name} must hold a number.`);
		return number;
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
/** A loop, as `findIndex` takes several times as long for millions of numbers. */
function firstFraction(values) {
	for (let index = 0; index < values.length; index++) if (!Number.isInteger(values[index])) return index;
	return -1;
}
/** There is one result for each item. So a picture or a table stays one. */
var shapeOf = (given) => "buffer" in given ? given.buffer.shape : void 0;
/** Clones share the blocks of their sprite, and so what was written for them. */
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
		japanese: `番号を集めるには、${name} は数ではなく、真か偽を返さなければなりません`
	});
}
var noPort = () => new ComputeError("UNAVAILABLE", "Add TurboWarp-Named-Functions 0.22.0 or newer to the project.");
function describe(error) {
	if (error instanceof Error && "code" in error) return `${String(error.code)}: ${error.message}`;
	return String(error);
}
Object.freeze({
	formatVersion: 1,
	id: extensionConfig.id,
	unsandboxed: extensionConfig.unsandboxed ? "required" : "not-needed"
});
/** The caller owns initialization order and registration; this function does not register. */
function createExtension(scratch) {
	return new ComputeExtension(scratch);
}
// src/index.ts
if (extensionConfig.unsandboxed && !Scratch.extensions.unsandboxed) throw new Error(`${extensionConfig.name} must run unsandboxed.`);
Scratch.extensions.register(createExtension(Scratch));

})(Scratch);
