# TurboWarp-Compute

<img src="assets/block-icon.svg" alt="1つの関数を複数のWorkerに分ける図" width="64" height="64">

[English](README.md) | 日本語

ブロックで書いた関数を、数千個の数にまとめて実行する拡張です。ブロックをWebAssemblyに変換して複数のWorkerで計算し、作品を止めずに、指定した関数へ結果を渡します。

[マンデルブロのサンプルをTurboWarp Plus Editorで開く](https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang=ja&project_url=https%3A%2F%2Fkubohiroya.github.io%2Fturbowarp-compute%2Fsamples%2Fmandelbrot.sb3) · [SB3をダウンロード](https://kubohiroya.github.io/turbowarp-compute/samples/mandelbrot.sb3)

[JavaScript・WebAssembly・WebGPUを並べて比べる](https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang=ja&project_url=https%3A%2F%2Fkubohiroya.github.io%2Fturbowarp-compute%2Fsamples%2Fmandelbrot-compare.sb3) · [SB3をダウンロード](https://kubohiroya.github.io/turbowarp-compute/samples/mandelbrot-compare.sb3)：幅・高さ・上限を決めて緑の旗を押すと、3つを同時に始めます。1キーを押すと1つずつ計算し、それぞれ単独の時間が分かります。

## できること

1. [TurboWarp-Named-Functions](https://github.com/kubohiroya/turbowarp-named-functions)で、数値か真偽値を受け取って1つ返す関数を定義します。
2. 配列の各項目、または 0, 1, 2, … の番号について、計算を開始します。
3. 全部終わると、別の関数が `result`・`error`・`task` を受け取ります。値のブロックを使えば、`await` でも待てます。

```text
関数 [escape] を定義  引数：i, width, height, limit
  … (n) を返す

計算を開始 関数 [escape] を 0 から [43200] 個の番号に
  引数 [{"width":240,"height":180,"limit":128}] 実行先 [自動] 終わったら [draw] を呼ぶ

関数 [draw] を定義  引数：result, error, task
```

`i` は渡す引数に書かれていないので、項目が入ります。書かない引数が2つなら、2つ目には項目の番号が入ります。

結果を受け取る関数は、普通のスクリプトと同じ速さで動きます。数千個の点を一度に描くときは、サンプルのように「画面を再描画せずに実行する」カスタムブロックの中で繰り返します。そうしないと、途中から1フレームに1個ずつの描画になります。

### 変換できるブロック

- 数値、関数の引数、四則、余り、四捨五入、比較、かつ・または・ではない、数学のブロック（絶対値、平方根、sin など）
- もし、もし〜でなければ、回数の繰り返し、〜まで繰り返す、return
- この拡張の「変換」とビット演算
- Temporary Variables 拡張のスレッド変数（設定・変更・読み取り）
- 数が入った普通の変数の読み取り。どの項目でも、計算を開始したときの値になります。
- 引数ごとに入力欄がある「呼ぶ」ブロック。呼ばれる関数も変換でき、自分自身を呼ばないことが条件です。

ほかのブロックは断り、どのブロックが原因かをエラーで示します。普通の変数の変更、リスト、文字列、乱数、スプライトの操作、引数をJSONで渡す呼び出しがこれに当たります。`return` を通らない経路や、設定前に読まれうるスレッド変数があるときも断ります。

### 結果

- 「自動」はWebAssemblyを使い、ページが禁じているときだけJavaScriptを使います。どちらも結果は同じです。実際の実行先は「計算の実行先」で分かります。
- 有限の数にならない結果や、数にならない値の比較があると、計算全体が失敗します。エラーには、その項目の番号（0から）が出ます。
- 停止ボタン、緑の旗、クローンの削除で計算を取り消します。このとき、終わったら呼ぶ関数は呼びません。

### 数値の型

型を指定しない数は、CPUでは64ビット、WebGPUでは32ビットです。型を指定すると、どの実行先でも同じ計算になります。

| 型 | 関数の定義での引数・戻り値の書き方 | 値 |
|---|---|---|
| i32 | `{"type":"integer","format":"int32"}` | -2,147,483,648〜2,147,483,647 の整数 |
| u32 | `{"type":"integer","format":"uint32"}` | 0〜4,294,967,295 の整数 |
| f32 | `{"type":"number","format":"float"}` | 32ビット（約7桁）の小数 |
| f64 | `{"type":"number","format":"double"}` | 64ビットの小数。WebGPUでは使えません |

- 途中の値の型は「(x) を [i32] に変換」で決めます。スレッド変数の型は最初に入れた値で決まるので、「(0) を [i32] に変換」から始めます。
- 型の違う数は1つのブロックに混ぜられず、どのブロックかをエラーで示します。ブロックに打ち込んだ数は、相手の型に合わせます。
- 整数は、大きくなりすぎると折り返します。整数どうしの割り算は、型のない小数になります。
- 「(a) [AND] (b)（[u32]）」でビット演算をします。`AND`・`OR`・`XOR`・`<<`・`>>` を選べます。
- i32とu32だけの計算は、3つの実行先で結果が完全に同じです。
- 普段の `call function` には型がなく、上の2つのブロックだけが変換します。同じ結果にするには、桁あふれしうる計算のたびに変換し、掛け算の積は2の53乗未満にします。

### WebGPU

たくさんの項目に長い計算をするときは、実行先に「WebGPU」を選びます。軽い計算では、GPUの準備のほうが長くかかります。結果が少し変わるため、「自動」では選ばれず、使えないときにほかの実行先へ切り替えることもありません。

- 型を指定しない数は32ビット（約7桁）です。16,777,216を超える整数や大きすぎる数が、項目・引数・変数・関数の中の数にあると、開始前に断ります。
- 0での割り算や -1 の平方根のように、Scratchなら無限大や0として続く計算では、項目の番号を示して失敗します。
- 1つの項目が繰り返せるのは、全部の繰り返しを合わせて10万回までです。
- WebGPUが使えるブラウザーと、HTTPSのページが必要です。使えないときは `UNAVAILABLE` で失敗します。

## 条件と安全性

- 関数のブロックを読むため、サンドボックスなしで動きます。
- 作品にTurboWarp-Named-Functions 0.22.0以降が必要です。
- 配列は10万件まで、待てる計算は16個まで、1つの計算は30秒までです。
- 引数は `type` と `format` だけを調べ、Schemaのほかの制限は調べません。
- 手書きのWebAssembly・WGSLは計画中で、まだ使えません（[設計](docs/design.ja.md)）。

## 読み込み方

`https://cdn.jsdelivr.net/npm/@kubohiroya/turbowarp-compute@0.3.0/dist/compute.js` をサンドボックスなしで読み込みます。WebGPU、変数の読み取り、関数の呼び出しには0.2.0以降、数値の型には0.3.0以降が必要です。

各ブロックの詳細は[ブロック一覧（英語）](README.md#block-reference)にあります。

## 開発

```bash
pnpm install
pnpm run check
pnpm run test:browser
```

## ライセンス

MPL-2.0。同梱するComlinkはApache License 2.0です（[docs/NOTICES.txt](docs/NOTICES.txt)）。
