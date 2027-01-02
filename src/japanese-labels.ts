/** Japanese labels, by opcode or menu text. Chosen here because `Scratch.translate.setup` replaces those of other extensions. */
export const japaneseLabels: Readonly<Record<string, string>> = {
  startItems: '計算を開始 関数 [FUNCTION] を [ITEMS] の各項目に 引数 [ARGS] 実行先 [ENGINE] 終わったら [THEN] を呼ぶ',
  startCount: '計算を開始 関数 [FUNCTION] を 0 から [COUNT] 個の番号に 引数 [ARGS] 実行先 [ENGINE] 終わったら [THEN] を呼ぶ',
  promiseItems: '計算を開始 関数 [FUNCTION] を [ITEMS] の各項目に 引数 [ARGS] 実行先 [ENGINE]',
  promiseCount: '計算を開始 関数 [FUNCTION] を 0 から [COUNT] 個の番号に 引数 [ARGS] 実行先 [ENGINE]',
  lastTask: '最後に開始した計算',
  taskInfo: '計算 [TASK] の [INFO]',
  cancelTask: '計算 [TASK] を取り消す',
  startInto: '計算を開始 関数 [FUNCTION] を [ITEMS] に 引数 [ARGS] 実行先 [ENGINE] 結果をバッファー [BUFFER] に入れ 終わったら [THEN] を呼ぶ',
  promiseInto: '計算を開始 関数 [FUNCTION] を [ITEMS] に 引数 [ARGS] 実行先 [ENGINE] 結果をバッファー [BUFFER] に入れる',
  startCollect: '番号を集める 関数 [FUNCTION] が真になる [ITEMS] の番号を 引数 [ARGS] 実行先 [ENGINE] バッファー [BUFFER] に入れ 終わったら [THEN] を呼ぶ',
  promiseCollect: '番号を集める 関数 [FUNCTION] が真になる [ITEMS] の番号を 引数 [ARGS] 実行先 [ENGINE] バッファー [BUFFER] に入れる',
  startSteps: '表のマスを進める 関数 [FUNCTION] で [ITEMS] を [TIMES] 回 まわり [AROUND] マスまで 端の外 [EDGE] 引数 [ARGS] 実行先 [ENGINE] 結果をバッファー [BUFFER] に入れ 終わったら [THEN] を呼ぶ',
  promiseSteps: '表のマスを進める 関数 [FUNCTION] で [ITEMS] を [TIMES] 回 まわり [AROUND] マスまで 端の外 [EDGE] 引数 [ARGS] 実行先 [ENGINE] 結果をバッファー [BUFFER] に入れる',
  startSettle: '落ち着くまで表のマスを進める 関数 [FUNCTION] で [ITEMS] を 最大 [TIMES] 回 [BACK] との違いが [WITHIN] 以下なら終える まわり [AROUND] マスまで 端の外 [EDGE] 引数 [ARGS] 実行先 [ENGINE] 結果をバッファー [BUFFER] に入れ 終わったら [THEN] を呼ぶ',
  promiseSettle: '落ち着くまで表のマスを進める 関数 [FUNCTION] で [ITEMS] を 最大 [TIMES] 回 [BACK] との違いが [WITHIN] 以下なら終える まわり [AROUND] マスまで 端の外 [EDGE] 引数 [ARGS] 実行先 [ENGINE] 結果をバッファー [BUFFER] に入れる',
  startReduce: '計算して1つにまとめる 関数 [FUNCTION] を [ITEMS] に 引数 [ARGS] まとめる関数 [COMBINE] 初期値 [INITIAL] 実行先 [ENGINE] 終わったら [THEN] を呼ぶ',
  promiseReduce: '計算して1つにまとめる 関数 [FUNCTION] を [ITEMS] に 引数 [ARGS] まとめる関数 [COMBINE] 初期値 [INITIAL] 実行先 [ENGINE]',
  neighbor: 'まわりのマス 右へ [RIGHT] 下へ [DOWN]',
  setBuffer: 'バッファー [BUFFER] を [NUMBERS] にする（[TYPE]）',
  buffer: 'バッファー [BUFFER]',
  bufferArray: 'バッファー [BUFFER] を配列データに写す',
  bufferItem: 'バッファー [BUFFER] の [INDEX] 番（0から）',
  bufferLength: 'バッファー [BUFFER] の長さ',
  replaceItem: 'バッファー [BUFFER] の [INDEX] 番（0から）を [VALUE] にする',
  deleteBuffer: 'バッファー [BUFFER] を消す',
  implement: '関数 [FUNCTION] を [LANGUAGE] で実装 [SOURCE]',
  compare: '関数 [FUNCTION] を [ITEMS] に 引数 [ARGS] ブロックと実行先 [ENGINE] の最初の違い 許す差 [TOLERANCE]',
  setTimeLimit: '計算の期限を [SECONDS] 秒にする',
  convertNumber: '[VALUE] を [TYPE] に変換',
  bitwise: '[A] [OPERATION] [B]（[TYPE]）',
  canConvert: '関数 [FUNCTION] は変換できる？',
  lastError: '計算の最後のエラー'
};

export const japaneseMenuTexts: Readonly<Record<string, string>> = {
  auto: '自動', state: '状態', progress: '進み（%）', engine: '実行先', time: '時間（ミリ秒）', error: 'エラー',
  steps: '進めた回数', 'the step before': '前の回', 'two steps ago': '2回前',
  'opposite edge': '反対側の端', '0': '0'
};

export function isJapanese(translate: unknown): boolean {
  const language = (translate as {language?: unknown}).language;
  return typeof language === 'string' && /^ja\b/iu.test(language);
}
