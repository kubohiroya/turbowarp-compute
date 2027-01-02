# TurboWarp-Compute

<img src="assets/block-icon.svg" alt="One function shared out to several workers" width="64" height="64">

English | [日本語](README.ja.md)

Run a function made of blocks on thousands of numbers at once. The blocks are converted to WebAssembly, shared out to Workers, and the results come back to a function of your choice while the project keeps running.

[Open the Mandelbrot sample in TurboWarp Plus Editor](https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang=en&project_url=https%3A%2F%2Fkubohiroya.github.io%2Fturbowarp-compute%2Fsamples%2Fmandelbrot.sb3) · [Download the SB3](https://kubohiroya.github.io/turbowarp-compute/samples/mandelbrot.sb3)

[Compare JavaScript, WebAssembly and WebGPU side by side](https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang=en&project_url=https%3A%2F%2Fkubohiroya.github.io%2Fturbowarp-compute%2Fsamples%2Fmandelbrot-compare.sb3) · [Download the SB3](https://kubohiroya.github.io/turbowarp-compute/samples/mandelbrot-compare.sb3): choose width, height and limit, and the green flag starts all three at once. Press 1 to run them one after another, which gives the times of each engine alone.

[Blur a photo, reading the pixels around each one](https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang=en&project_url=https%3A%2F%2Fkubohiroya.github.io%2Fturbowarp-compute%2Fsamples%2Fphoto-blur.sb3)

[Step all cells of the Game of Life together](https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang=en&project_url=https%3A%2F%2Fkubohiroya.github.io%2Fturbowarp-compute%2Fsamples%2Flife.sb3) · [Download the SB3](https://kubohiroya.github.io/turbowarp-compute/samples/life.sb3): the green flag scatters 43,200 cells at random and keeps stepping them. The slider `steps` says how many generations to step for each picture.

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
- The blocks of TurboWarp-Arrays that read a number or the size of an array, see [Read arrays inside a function](#read-arrays-inside-a-function).

Anything else is refused, and the error names the block: setting ordinary variables, lists, text, random numbers, sprites, calls that take JSON. So is a way through the function without `return`, and a thread variable that may be read before it is set.

In TurboWarp Plus Editor, a function that is used for computing and cannot be converted gets a red "!" on the block in the way. Point at it to read why. Functions not used for computing get none, nor do those written by hand for the engine.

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
- Loops have no limit, as is usual on a GPU. A loop that never ends cannot be stopped: the stop button and the time limit end the task, but the GPU may stay busy and slow down the screen. Quit the browser then.
- It needs a browser with WebGPU and a page from HTTPS. Otherwise the task fails with `UNAVAILABLE`.

### Number buffers

Lists and JSON are slow for hundreds of thousands of numbers. A buffer keeps them outside the project, by name:

```text
start computing [height] for [1048576] arguments [{}] on [auto] into buffer [map] then call [next]
number [5] (from 0) of buffer [map]
start computing [smooth] for (buffer [map]) arguments [{}] on [auto] into buffer [map] then call [draw]
```

- The items are a JSON array, `buffer [name]`, an array of TurboWarp-Arrays, or a count. Results of one task can be the items of the next.
- A task takes a copy of its items, and the buffer changes only when the task is done.
- A buffer holds up to 16,777,216 numbers. All buffers and arrays of TurboWarp-Arrays together take up to 256 MiB: a number without a type takes 8 bytes, one of `f32`, `i32` or `u32` 4. So give large results a type. Buffers are shared by all sprites and are not saved with the project.

### Collect the numbers of matching items

A function that returns true or false can pick items. Their numbers go into a buffer:

```text
collect numbers of [5] where [odd] is true arguments [{}] on [auto] into buffer [found] then call [show]

define odd (number)
  return (((number) mod 2) = 1)
```

Here `found` holds 1 and 3.

- The numbers count from 0 and always come in rising order, whatever works them out. In a table, a number is `row * columns + column`.
- `length of buffer [found]` is how many there are. It is 0 if there is none, which is no error.
- A number says where an item is, not what it is. The numbers can be the items of the next task, whose function reads the array at that place.
- A function that returns a number is refused. Compare it with something, as in `(number) = 1`.

### Pictures and arrays of other extensions

Start blocks also take arrays of [TurboWarp-Arrays](https://github.com/kubohiroya/turbowarp-arrays), such as the picture of a costume or a result of [TurboWarp-Parallel](https://github.com/kubohiroya/turbowarp-parallel). `copy of buffer [name] as array` gives the results back to them.

```text
set [photo] to (costume [photo] as picture with width [200])
start computing [brighter] for (photo) arguments [{}] on [auto] into buffer [out] then call [show]

define function [show]
  look like picture (copy of array (copy of buffer [out] as array) as [color])
```

- Every number of the array is an item. In a picture, these are red, green, blue and opacity, pixel by pixel, so the number of an item says which one it is: `(number) mod 4` is 3 for an opacity.
- The results keep the rows and columns of the array.
- The stop button deletes arrays. Buffers stay until the project is closed.

### Read arrays inside a function

A function can read any number of an array, not only its own item, as for the pixels around one or the cells of a board. Put the array into a variable and use the blocks of TurboWarp-Arrays:

```text
start computing [blur] for (photo) arguments [{"reach":3}] on [auto] into buffer [blurred] then call [show]

define blur (value) (number) (reach)
  ...
  change thread variable [sum] by (item (...) of (photo))
```

- These blocks can be used: one number by its place, by row and column, or as a channel of a pixel; the length, rows and columns of an array; and a number and the length of a buffer.
- The array is copied when the task starts. Later changes do not reach the task, and a function cannot change an array.
- A place that is not there ends the task with `OUTSIDE` and the number of the item, so check the edges first. An ordinary `call function` goes on with empty text there.
- Numbers in the array have to be finite. On WebGPU, one array can have up to 16,777,216 numbers, all arrays of a task take up to 128 MiB, and whole numbers go up to 16,777,216.

### Step through a table, looking at the cells around

Some calculations work out each cell from those around it, and then go on with the results: the Game of Life, heat that spreads, and so on. This block does as many steps as you say:

```text
step all cells of (board) with [next] [100] times around [1] beyond the edge [opposite edge] arguments [{}] on [WebGPU] into buffer [board] then call [show]

define next (cell)
  ...
  change thread variable [sum] by (cell around: right (thread variable [dx]) down (thread variable [dy]))
  ...
```

- The table is an array of TurboWarp-Arrays with rows and columns, or a buffer made from one. Pictures and JSON arrays cannot be used.
- The function gets its cell and, if it wants, the number of it. `cell around` takes the distance from there: negative numbers are to the left and up, and right 0 down 0 is the cell itself. true and false are 1 and 0.
- All cells of a step see the table as it was before the step, so the order of the work makes no difference.
- `around` is the distance to the farthest cell, from 0 to 15. Reading farther ends the task with `OUTSIDE`, the number of the item and the step.
- Beyond the edge is either the opposite edge or 0.
- What the function returns is the cell of the next step, so it must have the same type. Only the results of the last step go into the buffer.
- With WebGPU the cells stay on the GPU between the steps, and those around are read from a ring buffer, which saves most of the loading. It suits many steps and large tables. With WebAssembly and JavaScript, one Worker does all the work.
- Tasks have a time limit. Raise it with `set time limit of tasks` for many steps.
- Handwritten functions cannot be used with this block yet.

#### End when the cells settle

If you do not know how many steps it takes, use the block that steps `until they settle`. It ends after the first step in which no cell differs by more than you allow from what it is compared with:

```text
step all cells of (board) with [next] until they settle, at most [1000] times, when no cell differs from [two steps ago] by more than [0] around [1] beyond the edge [opposite edge] arguments [{}] on [WebGPU] into buffer [board] then call [show]
```

- Cells are compared with `the step before` or `two steps ago`. The Game of Life often leaves shapes that keep blinking, so compare it with two steps ago. Shapes that repeat after three steps or more, or that keep moving, go on until the largest number of steps.
- `steps` of the task tells how many were done. If that is the largest number you allowed, the cells may not have settled.
- **A small difference does not mean that the cells are close to where they would end up.** What changes slowly can still go far. For heat that spreads, try a smaller difference and compare the results.
- Fractions are rounded differently on WebGPU, so the number of steps can differ a little from the other engines.

### Reduce to one value

Get only a sum, the largest value or the like, without keeping the results of all items:

```text
reduce [height] of [1000000] arguments [{"n":1000000}] with [add] from [0] on [auto] then call [show]

define function [height] (i) (n)
  return ((4 / (1 + (((i) + 0.5) / (n)) * (((i) + 0.5) / (n)))) / (n))

define function [add] (so far) (value)
  return ((so far) + (value))
```

Here `show` receives an approximation of pi as `result`.

- The combining function takes the result so far and a value. The same function works with `reduce` of [TurboWarp-Collections](https://github.com/kubohiroya/turbowarp-collections).
- Items are combined in groups, and then what the groups gave. So use a function that gives the same wherever the items are divided: adding, the largest, `or`. Subtracting does not. This is not checked.
- The first function returns the type that the combining one takes and returns.
- The initial value is used once, at the end. Without any items, it is the result.
- JavaScript and WebAssembly give the same, also for fractions. As the order differs from Collections, the last digits of a fraction can too. WebGPU has 32 bits, so fractions are less exact there.
- A count can go up to 4,294,967,295. Above 16,777,216 on WebGPU, give the argument for the number the type `u32`.
- An error names a range of 256 items or more, not a single one.
- Handwritten functions cannot be used here yet. For just the sum or the largest number of an array that is there already, the blocks of TurboWarp-Arrays are simpler.

### Handwritten functions

`implement function [f] in [WAT] as [...]` gives a function its own WebAssembly, and `[WGSL]` its own shader. Write only the function; memory, loops over the items and buffers are added. The parameters have the order and types of the definition.

```wat
(func (param $x f64) (param $by f64) (result f64)
  (f64.mul (local.get $x) (local.get $by)))
```

```wgsl
fn kernel(x: f32, by: f32) -> f32 { return x * by; }
```

| Definition | WAT | WGSL |
|---|---|---|
| number without a format | f64 | f32 |
| i32, u32, f32 | i32, i32, f32 | i32, u32, f32 |
| boolean | i32 (0 or 1) | bool |

- To write a source of several lines in TurboWarp Plus Editor, click a text that has a line break, or press Shift+Enter while typing one that has none.
- Run the block before starting a task, for example under the green flag. The blocks of the function are then used only by the engine `JavaScript`. Without `returns` in the definition, the function returns a number.
- If the source is wrong, the error names its line and that engine refuses the function; it does not go back to the blocks.
- WAT can have several functions, one of them named `$kernel`, all number instructions, `block`, `loop`, `if` and `br`. Imports, memory, tables, globals and SIMD are not available.
- WGSL can have helper functions, constants and structures, but no attributes or bindings, and no names beginning with `compute_`.
- `first difference between the blocks of [f] and [engine]` checks a handwritten version against the blocks.

## Requirements and safety

- The extension runs unsandboxed, because it reads the blocks of the function.
- TurboWarp-Named-Functions 0.22.0 or newer must be in the project. With its versions from 0.30.0 on, calling a function after a task needs 0.6.1 or newer.
- An array can have up to 100,000 items, a buffer 16,777,216; 16 tasks can wait, and a task may take 30 seconds unless `set time limit of tasks` says otherwise.
- Only the `type` and `format` of an argument are checked, not other rules of its schema.
- How it works: [design, in Japanese](docs/design.ja.md).

## Load the extension

Load it unsandboxed from `https://cdn.jsdelivr.net/npm/@kubohiroya/turbowarp-compute@0.11.1/dist/compute.js`. WebGPU, variables and calls need 0.2.0 or newer, number types 0.3.0, buffers and handwritten functions 0.4.0, marks in the editor 0.5.0, arrays of other extensions 0.6.0, reading arrays inside a function 0.7.0, collecting numbers 0.8.0, stepping a grid 0.9.0, reducing to one value 0.10.0, ending when the cells settle 0.11.1.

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

Reports the state (queued, running, done, failed or cancelled), the percentage done, the engine that really ran (wasm, js or webgpu), the time in milliseconds, how many steps through a table were done, or the error of a task. The last 100 finished tasks are kept.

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

### `set time limit of tasks to [SECONDS] seconds`

Tasks that start afterwards, in any sprite, fail with `TIMEOUT` when they take longer, counted from when they begin to run. 0 is no limit. It is 30 seconds when a project is opened.

| Property | Value |
|---|---|
| Type | Command |
| Opcode | `setTimeLimit` |
| `SECONDS` | Number, default: `30` |

### `start computing [FUNCTION] for [ITEMS] arguments [ARGS] on [ENGINE] into buffer [BUFFER] then call [THEN]`

Like the other start blocks, but keeps the results in a buffer, for up to 16,777,216 items. The items are a JSON array, `buffer [BUFFER]`, an array of TurboWarp-Arrays, or a count, where every item is its own number from 0. The function to call afterwards gets the name of the buffer as `result`, or empty text after an error. The buffer changes only when the task is done.

| Property | Value |
|---|---|
| Type | Command |
| Opcode | `startInto` |
| `FUNCTION` | String, default: `double` |
| `ITEMS` | String, default: `1000` |
| `ARGS` | String, default: `{}` |
| `ENGINE` | String, default: `auto` |
| `BUFFER` | String, default: `results` |
| `THEN` | String, default: `show result` |

### `start computing [FUNCTION] for [ITEMS] arguments [ARGS] on [ENGINE] into buffer [BUFFER]`

Starts the same work and reports a promise for the name of the buffer, to use with the `await` blocks of Named Functions.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `promiseInto` |
| `FUNCTION` | String, default: `double` |
| `ITEMS` | String, default: `1000` |
| `ARGS` | String, default: `{}` |
| `ENGINE` | String, default: `auto` |
| `BUFFER` | String, default: `results` |

### `collect numbers of [ITEMS] where [FUNCTION] is true arguments [ARGS] on [ENGINE] into buffer [BUFFER] then call [THEN]`

Looks at every item and puts the numbers of those for which the function returns true into a buffer. They count from 0 and come in rising order, as integers of the type u32. The length of the buffer says how many there are; it is 0 if there is none. The items are the same as for the other buffer blocks. In a table or picture, a number counts through all rows.

| Property | Value |
|---|---|
| Type | Command |
| Opcode | `startCollect` |
| `FUNCTION` | String, default: `wanted` |
| `ITEMS` | String, default: `1000` |
| `ARGS` | String, default: `{}` |
| `ENGINE` | String, default: `auto` |
| `BUFFER` | String, default: `found` |
| `THEN` | String, default: `show result` |

### `collect numbers of [ITEMS] where [FUNCTION] is true arguments [ARGS] on [ENGINE] into buffer [BUFFER]`

Starts the same work and reports a promise for the name of the buffer, to use with the `await` blocks of Named Functions.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `promiseCollect` |
| `FUNCTION` | String, default: `wanted` |
| `ITEMS` | String, default: `1000` |
| `ARGS` | String, default: `{}` |
| `ENGINE` | String, default: `auto` |
| `BUFFER` | String, default: `found` |

### `step all cells of [ITEMS] with [FUNCTION] [TIMES] times around [AROUND] beyond the edge [EDGE] arguments [ARGS] on [ENGINE] into buffer [BUFFER] then call [THEN]`

Works out every cell of a table from the cells around it, and does so again with the results, as often as it says: the Game of Life, heat that spreads, and so on. The table is an array of TurboWarp-Arrays with rows and columns, or a buffer made from one. The function gets the cell, then its number, and reads others with `cell around`, up to AROUND cells far (0 to 15). All cells of a step see the cells as they were before it. What it returns has the type of the cell. Only the last step goes into the buffer. With WebGPU the cells stay on the GPU in between, and those around are read from a ring buffer. With WebAssembly and JavaScript one Worker does it all.

| Property | Value |
|---|---|
| Type | Command |
| Opcode | `startSteps` |
| `FUNCTION` | String, default: `next` |
| `ITEMS` | String, default: `cells` |
| `TIMES` | Number, default: `1` |
| `AROUND` | Number, default: `1` |
| `EDGE` | String, default: `wrap` |
| `ARGS` | String, default: `{}` |
| `ENGINE` | String, default: `auto` |
| `BUFFER` | String, default: `cells` |
| `THEN` | String, default: `show result` |

### `step all cells of [ITEMS] with [FUNCTION] [TIMES] times around [AROUND] beyond the edge [EDGE] arguments [ARGS] on [ENGINE] into buffer [BUFFER]`

Starts the same work and reports a promise for the name of the buffer, to use with the `await` blocks of Named Functions.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `promiseSteps` |
| `FUNCTION` | String, default: `next` |
| `ITEMS` | String, default: `cells` |
| `TIMES` | Number, default: `1` |
| `AROUND` | Number, default: `1` |
| `EDGE` | String, default: `wrap` |
| `ARGS` | String, default: `{}` |
| `ENGINE` | String, default: `auto` |
| `BUFFER` | String, default: `cells` |

### `step all cells of [ITEMS] with [FUNCTION] until they settle, at most [TIMES] times, when no cell differs from [BACK] by more than [WITHIN] around [AROUND] beyond the edge [EDGE] arguments [ARGS] on [ENGINE] into buffer [BUFFER] then call [THEN]`

Steps through a table like the block above, but ends after the first step in which no cell differs by more than WITHIN from what it was one step ago, or two steps ago: then cells that only blink, as in the Game of Life, have settled as well. It ends after TIMES steps in any case. `steps` of the task tells how many were done. A small difference does not mean that the cells are close to where they would end up: what changes slowly can still go far. Fractions are rounded differently on WebGPU, so the number of steps can differ a little between engines.

| Property | Value |
|---|---|
| Type | Command |
| Opcode | `startSettle` |
| `FUNCTION` | String, default: `next` |
| `ITEMS` | String, default: `cells` |
| `TIMES` | Number, default: `1000` |
| `BACK` | String, default: `previous` |
| `WITHIN` | Number, default: `0` |
| `AROUND` | Number, default: `1` |
| `EDGE` | String, default: `wrap` |
| `ARGS` | String, default: `{}` |
| `ENGINE` | String, default: `auto` |
| `BUFFER` | String, default: `cells` |
| `THEN` | String, default: `show result` |

### `step all cells of [ITEMS] with [FUNCTION] until they settle, at most [TIMES] times, when no cell differs from [BACK] by more than [WITHIN] around [AROUND] beyond the edge [EDGE] arguments [ARGS] on [ENGINE] into buffer [BUFFER]`

Starts the same work and reports a promise for the name of the buffer, to use with the `await` blocks of Named Functions.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `promiseSettle` |
| `FUNCTION` | String, default: `next` |
| `ITEMS` | String, default: `cells` |
| `TIMES` | Number, default: `1000` |
| `BACK` | String, default: `previous` |
| `WITHIN` | Number, default: `0` |
| `AROUND` | Number, default: `1` |
| `EDGE` | String, default: `wrap` |
| `ARGS` | String, default: `{}` |
| `ENGINE` | String, default: `auto` |
| `BUFFER` | String, default: `cells` |

### `reduce [FUNCTION] of [ITEMS] arguments [ARGS] with [COMBINE] from [INITIAL] on [ENGINE] then call [THEN]`

Calls a named function for every item, as `start computing` does, and combines the results to one value, without keeping them. COMBINE is a function of two arguments, the result so far and a value, as `reduce` of TurboWarp-Collections takes it. It may be called for parts of the items first and for what these gave afterwards, so it has to give the same however the items are grouped: adding, the largest, or `and`, but not subtracting. All of its types and the one that FUNCTION returns are the same. INITIAL is combined once, with the value of all items, and is the result if there are none. ITEMS can also be a count, up to 4,294,967,295. THEN gets the value as `result`.

| Property | Value |
|---|---|
| Type | Command |
| Opcode | `startReduce` |
| `FUNCTION` | String, default: `double` |
| `ITEMS` | String, default: `[1,2,3]` |
| `ARGS` | String, default: `{}` |
| `COMBINE` | String, default: `add` |
| `INITIAL` | String, default: `0` |
| `ENGINE` | String, default: `auto` |
| `THEN` | String, default: `show result` |

### `reduce [FUNCTION] of [ITEMS] arguments [ARGS] with [COMBINE] from [INITIAL] on [ENGINE]`

Starts the same work and reports a promise for the value, to use with the `await` blocks of Named Functions.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `promiseReduce` |
| `FUNCTION` | String, default: `double` |
| `ITEMS` | String, default: `[1,2,3]` |
| `ARGS` | String, default: `{}` |
| `COMBINE` | String, default: `add` |
| `INITIAL` | String, default: `0` |
| `ENGINE` | String, default: `auto` |

### `cell around: right [RIGHT] down [DOWN]`

In a function that steps through a table, reports a cell by how far it is from the own one; negative numbers are to the left and up, and 0 and 0 is the cell itself. true and false are 1 and 0. Farther away than the start block says, the task fails with `OUTSIDE`. Anywhere else it reports empty text.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `neighbor` |
| `RIGHT` | Number, default: `1` |
| `DOWN` | Number, default: `0` |

### `set buffer [BUFFER] to [NUMBERS] as [TYPE]`

Fills a buffer with the numbers of a JSON array, or a copy of another buffer or of an array of TurboWarp-Arrays. Every number has to fit into the type. Buffers are shared by all sprites and are not saved with the project.

| Property | Value |
|---|---|
| Type | Command |
| Opcode | `setBuffer` |
| `BUFFER` | String, default: `numbers` |
| `NUMBERS` | String, default: `[1,2,3]` |
| `TYPE` | String, default: `f64` |

### `buffer [BUFFER]`

Names a buffer as the items of a start block, so that its numbers never become text.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `buffer` |
| `BUFFER` | String, default: `numbers` |

### `copy of buffer [BUFFER] as array`

Makes an array for the blocks of TurboWarp-Arrays and the tasks of TurboWarp-Parallel. The results for the items of a picture or a table have its rows and columns. The copy is deleted when the project stops; the buffer stays.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `bufferArray` |
| `BUFFER` | String, default: `results` |

### `number [INDEX] (from 0) of buffer [BUFFER]`

Reports one number, or true or false. Items are counted from 0, as in the functions. Empty text if there is none.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `bufferItem` |
| `INDEX` | Number, default: `0` |
| `BUFFER` | String, default: `results` |

### `length of buffer [BUFFER]`

Reports how many numbers a buffer has, 0 if there is no such buffer.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `bufferLength` |
| `BUFFER` | String, default: `results` |

### `replace number [INDEX] (from 0) of buffer [BUFFER] with [VALUE]`

Changes one number, converted to the type of the buffer. A task that already started does not see it.

| Property | Value |
|---|---|
| Type | Command |
| Opcode | `replaceItem` |
| `INDEX` | Number, default: `0` |
| `BUFFER` | String, default: `numbers` |
| `VALUE` | Number, default: `1` |

### `delete buffer [BUFFER]`

Frees the memory of a buffer.

| Property | Value |
|---|---|
| Type | Command |
| Opcode | `deleteBuffer` |
| `BUFFER` | String, default: `results` |

### `implement function [FUNCTION] in [LANGUAGE] as [SOURCE]`

Gives a function a handwritten version: WAT for WebAssembly, WGSL for WebGPU. From then on it is used instead of the blocks by that engine, until the project is closed. Empty text removes it. After an error, which `last compute error` reports with its line, the engine refuses the function.

| Property | Value |
|---|---|
| Type | Command |
| Opcode | `implement` |
| `FUNCTION` | String, default: `double` |
| `LANGUAGE` | String, default: `wat` |
| `SOURCE` | String, default: `(func (param $x f64) (result f64) (f64.mul (local.get $x) (f64.const 2)))` |

### `first difference between the blocks of [FUNCTION] and [ENGINE] for [ITEMS] arguments [ARGS] tolerance [TOLERANCE]`

Waits while the items are worked out twice: from the blocks in JavaScript, and with the engine, handwritten if there is such a version. Reports empty text if all results agree, otherwise JSON such as `{"item":3,"blocks":5,"engine":6}` or `{"error":"…"}`. The tolerance is relative for results larger than 1; use about 0.00001 for WebGPU with fractions.

| Property | Value |
|---|---|
| Type | Reporter |
| Opcode | `compare` |
| `FUNCTION` | String, default: `double` |
| `ITEMS` | String, default: `1000` |
| `ARGS` | String, default: `{}` |
| `ENGINE` | String, default: `wasm` |
| `TOLERANCE` | Number, default: `0` |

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

Reports why the last start or conversion check failed, or empty text. In `try` of Named Functions, a block that fails goes to `if it fails` instead.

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
