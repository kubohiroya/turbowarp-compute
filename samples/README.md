# サンプル

- `mandelbrot`：160×120 個の点を Worker で計算し、結果をペンでまとめて描きます。`engine` に `wasm`、`time (ms)` に計算時間が出ます。
- `mandelbrot-compare`：同じ計算を JavaScript・WebAssembly・WebGPU で行い、絵・時間・JavaScript と違う点の数を並べます。緑の旗で3つ同時、1キーで1つずつ、スペースキーで幅・高さ・上限の入力です。
- `photo-blur`：まわりの画素の平均で写真をぼかします。関数の中から写真の配列を読む例です。スライダー `reach` でまわりの広さを変え、緑の旗で計算します。
- `life`：ライフゲームです。43,200マスの表を、まわり3×3のマスを見る関数 `next` で進め、絵にして見せ続けます。スライダー `steps` は、絵を1回描くまでに進める世代の数です。使い終わった配列は、ループの中で毎回消しています。

`<name>/project.json` と画像を編集し、`pnpm run samples:build` で `<name>.sb3` を作り直します。`pnpm run samples:check` は古い SB3 を検出します。

SB3 には Compute の現在のビルドを埋め込みます。ほかに要る拡張は `manifest.json` の `extensions` に書き、組み込みのもの（ペンなど）は `null` とします。
