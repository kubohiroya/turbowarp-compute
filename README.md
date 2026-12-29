# TurboWarp-Compute

<img src="assets/block-icon.svg" alt="One function shared out to several workers" width="64" height="64">

English | [日本語](README.ja.md)

Run a function made of blocks on thousands of numbers at once. The blocks are converted to WebAssembly, shared out to Workers, and the results come back to a function of your choice while the project keeps running.

[Open the Mandelbrot sample in TurboWarp Plus Editor](https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang=en&project_url=https%3A%2F%2Fkubohiroya.github.io%2Fturbowarp-compute%2Fsamples%2Fmandelbrot.sb3) · [Download the SB3](https://kubohiroya.github.io/turbowarp-compute/samples/mandelbrot.sb3)

[Compare JavaScript, WebAssembly and WebGPU side by side](https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang=en&project_url=https%3A%2F%2Fkubohiroya.github.io%2Fturbowarp-compute%2Fsamples%2Fmandelbrot-compare.sb3) · [Download the SB3](https://kubohiroya.github.io/turbowarp-compute/samples/mandelbrot-compare.sb3): choose width, height and limit, and the green flag starts all three at once. Press 1 to run them one after another, which gives the times of each engine alone.

## What it does

1. Define a function with [TurboWarp-Named-Functions](https://github.com/kubohiroya/turbowarp-named-functions) that takes numbers or booleans and returns one.
2. Start computing it for every item of an array, or for the numbers 0, 1, 2, …
3. When all are done, another function receives `result`, `error` and `task`. Or use the reporter blocks and `await` the results.

```text
define function [escape]  arguments: i, width, height, limit
  ... return (n)

start computing [escape] for [43200] numbers from 0
  arguments [{"width":240,"height":180,"limit":128}] on [auto] then call [draw]

define function [draw]  arguments: result, error, task
```

`i` is not among the given arguments, so it receives the item. If two are left out, the second receives the number of the item.

The function that receives the results runs like any other script. To draw thousands of points at once, put the loop in a custom block that runs without screen refresh, as the sample does; otherwise most of them are drawn one per frame.

### Blocks that can be converted

- Numbers, function arguments, arithmetic, `mod`, `round`, comparisons, `and`, `or`, `not`, and the math block (`abs`, `sqrt`, `sin`, …)
- `if`, `if else`, `repeat`, `repeat until`, and `return`
- `convert to` and the bit operations of this extension
- Thread variables of the Temporary Variables extension: set, change, and read
- Reading an ordinary variable that holds a number. Every item sees the value it had when the task started.
- `call` blocks with one input for each argument, if the other function can be converted too and no function calls itself

Anything else is refused, and the error names the block: setting ordinary variables, lists, text, random numbers, sprites, calls that take JSON. So is a way through the function without `return`, and a thread variable that may be read before it is set.

### Results

- `auto` uses WebAssembly, or JavaScript where a page forbids WebAssembly. Both give exactly the same numbers. `engine of task` tells which one ran.
- An item whose result is not a finite number, or that compares such a value, fails the task. The error gives its number, counted from 0.
- The stop button, the green flag and deleting the clone cancel its tasks; the function to call afterwards is not called.

### Number types

Without a type, a number has 64 bits on the CPU and 32 bits on WebGPU. A type makes all engines compute the same way:

| Type | Argument or result in the definition | Values |
|---|---|---|
| i32 | `{"type":"integer","format":"int32"}` | whole numbers from -2,147,483,648 to 2,147,483,647 |
| u32 | `{"type":"integer","format":"uint32"}` | whole numbers from 0 to 4,294,967,295 |
| f32 | `{"type":"number","format":"float"}` | 32 bits, about 7 digits |
| f64 | `{"type":"number","format":"double"}` | 64 bits; not on WebGPU |

- `convert (x) to [i32]` gives a value a type. A thread variable has the type of the first value it is set to, so start with `convert (0) to [i32]`.
- Different types cannot be mixed in one block; the error names it. Numbers typed into a block follow the other side.
- Integers wrap around when they get too large. Dividing two integers gives a fraction without a type.
- `(a) [AND] (b) in [u32]` combines or shifts bits. The operations are `AND`, `OR`, `XOR`, `<<` and `>>`.
- Results in i32 and u32 are exactly the same on all three engines.
- An ordinary `call function` knows no types: only the two blocks above convert there. Convert after every step that can overflow if it has to give the same result, and keep products below 2 ** 53.

### WebGPU

Choose `WebGPU` for long work on many items; for little work, starting the GPU takes longer than it saves. `auto` never chooses it, and it is never replaced by another engine, because its results differ slightly:

- Numbers without a type have 32 bits, about 7 digits. Items, arguments, variables and constants that are whole numbers above 16,777,216, or too large, are refused at the start.
- Where Scratch goes on with infinity or 0, such as after dividing by 0 or `sqrt` of -1, the task fails and names the item.
- One item may go round its loops 100,000 times in all.
- It needs a browser with WebGPU and a page from HTTPS. Otherwise the task fails with `UNAVAILABLE`.

## Requirements and safety

- The extension runs unsandboxed, because it reads the blocks of the function.
- TurboWarp-Named-Functions 0.22.0 or newer must be in the project.
- An array can have up to 100,000 items, 16 tasks can wait, and a task may take 30 seconds.
- Only the `type` and `format` of an argument are checked, not other rules of its schema.
- Handwritten WebAssembly or WGSL is planned but not available ([design, in Japanese](docs/design.ja.md)).

## Load the extension

Load it unsandboxed from `https://cdn.jsdelivr.net/npm/@kubohiroya/turbowarp-compute@0.3.0/dist/compute.js`. WebGPU, variables and calls need 0.2.0 or newer, number types 0.3.0.

## Block reference

<!-- BEGIN GENERATED BLOCKS -->

### `start computing [FUNCTION] for each item of [ITEMS] arguments [ARGS] on [ENGINE] then call [THEN]`

Calls a named function once for every number (or boolean) of a JSON array, in Workers, and goes on at once. When all are done, THEN is called with the arguments `result` (the array of results), `error` (empty text, or what went wrong) and `task`; those it does not declare are left out. The arguments that ARGS leaves out receive, in the order of the definition, the item and its number, counted from 0.

| Property | Value |
|---|---|
| Type | Command |
| Opcode | `startItems` |
| `FUNCTION` | String, default: `double` |
| `ITEMS` | String, default: `[1,2,3]` |
| `ARGS` | String, default: `{}` |
| `ENGINE` | String, default: `auto` |
| `THEN` | String, default: `show result` |

### `start computing [FUNCTION] for [COUNT] numbers from 0 arguments [ARGS] on [ENGINE] then call [THEN]`

The same without an array: the items are the numbers from 0 to COUNT - 1.

| Property | Value |
|---|---|
| Type | Command |
| Opcode | `startCount` |
| `FUNCTION` | String, default: `double` |
| `COUNT` | Number, default: `10` |
| `ARGS` | String, default: `{}` |
| `ENGINE` | String, default: `auto` |
| `THEN` | String, default: `show result` |

### `start computing [FUNCTION] for each item of [ITEMS] arguments [ARGS] on [ENGINE]`

Starts a task and reports a reference that the `await` blocks of TurboWarp-Named-Functions take. Awaiting it gives the array of results.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `promiseItems` |
| `FUNCTION` | String, default: `double` |
| `ITEMS` | String, default: `[1,2,3]` |
| `ARGS` | String, default: `{}` |
| `ENGINE` | String, default: `auto` |

### `start computing [FUNCTION] for [COUNT] numbers from 0 arguments [ARGS] on [ENGINE]`

The same for the numbers from 0 to COUNT - 1.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `promiseCount` |
| `FUNCTION` | String, default: `double` |
| `COUNT` | Number, default: `10` |
| `ARGS` | String, default: `{}` |
| `ENGINE` | String, default: `auto` |

### `last started task`

Reports the number of the task that was started last.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `lastTask` |

### `[INFO] of task [TASK]`

Reports the state (queued, running, done, failed or cancelled), the percentage done, the engine that really ran (wasm, js or webgpu), the time in milliseconds, or the error of a task. The last 100 finished tasks are kept.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `taskInfo` |
| `INFO` | String, default: `state` |
| `TASK` | String, default: `` |

### `cancel task [TASK]`

Stops a task. Its function in `then call` is not called; an `await` for it reports an error.

| Property | Value |
|---|---|
| Type | Command |
| Opcode | `cancelTask` |
| `TASK` | String, default: `` |

### `convert [VALUE] to [TYPE]`

Reports a number in another type: i32 or u32 (32-bit integers: the fraction is cut off and the rest wraps around), f32 (rounded to 32 bits), or f64 (unchanged). In a converted function it also decides the type that the engine computes with; anywhere else it works the same way.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `convertNumber` |
| `VALUE` | Number, default: `0` |
| `TYPE` | String, default: `i32` |

### `[A] [OPERATION] [B] in [TYPE]`

Converts both numbers to 32-bit integers and combines their bits, or shifts those of A by B places (0 to 31). In u32 the result is never negative, and >> fills with zeros; in i32 it keeps the sign.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `bitwise` |
| `A` | Number, default: `6` |
| `OPERATION` | String, default: `AND` |
| `B` | Number, default: `3` |
| `TYPE` | String, default: `i32` |

### `can function [FUNCTION] be converted?`

Reports whether the blocks of a function can be converted. If not, `last compute error` names the block in the way.

| Property | Value |
|---|---|
| Type | Boolean |
| Opcode | `canConvert` |
| `FUNCTION` | String, default: `double` |

### `last compute error`

Reports why the last start or conversion check failed, or empty text.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `lastError` |

<!-- END GENERATED BLOCKS -->

## Development

```bash
pnpm install
pnpm run check
pnpm run test:browser
```

## License

MPL-2.0. The bundle contains Comlink under the Apache License 2.0; see [docs/NOTICES.txt](docs/NOTICES.txt).
