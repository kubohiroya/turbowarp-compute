# サンプル

- `mandelbrot`：160×120 個の点を Worker で計算し、結果をペンでまとめて描きます。`engine` に `wasm`、`time (ms)` に計算時間が出ます。

`<name>/project.json` と画像を編集し、`pnpm run samples:build` で `<name>.sb3` を作り直します。`pnpm run samples:check` は古い SB3 を検出します。

SB3 には Compute の現在のビルドを埋め込みます。ほかに要る拡張は `manifest.json` の `extensions` に書き、組み込みのもの（ペンなど）は `null` とします。
