# AGENTS.md

MatrixLeaf(テストケースの組合せを生成するツール)の開発ガイドです。
AI のコーディングエージェント(Claude Code、Codex、GitHub Copilot、Cursor など)と、人の両方に向けた、共通の指示の本体です。
ここに書いた規約と「決定済みの仕様」は、作業の前提として守ってください。
設計判断の理由は `docs/DESIGN.md` にあります。

## 概要

- 条件(因子)と値から、テストケースの組合せを生成する。方式は全組合せとペアワイズ。
- 制約ルール(IF-THEN)、境界値の定義、整合性チェック、Undo/Redo、自動保存、JSON 保存/読込。
- 結果は TSV でコピーして Excel に貼り付ける。
- フレームワークもビルドも使わない。クラシックスクリプト + グローバル関数 + jsdom テスト。
- UI の文言・コメント・コミットメッセージは日本語。ユーザーへの応答も日本語。

## コマンド

```sh
npm install          # 初回のみ(jsdom と prettier)
npm run verify       # 変更後は必ず実行: check + format:check + test
npm run check        # 静的チェック(ID 参照・読込順・構文・絵文字・グローバル名の衝突)
npm test             # 回帰テスト(node:test + jsdom)
npm run format       # JS を Prettier で整形(CSS/HTML/MD は対象外)
npm run serve        # http://localhost:8000/ (app/index.html)
```

Node 22 以上が必要。

## ファイル構成と読み込み順

アプリ本体は `app/`(配布するのはこのフォルダだけ)。テスト・スクリプト・設計メモ・設定はルートに置く。
以下のファイルはすべて `app/` 内。`app/index.html` の `<script>` の順序が依存関係そのもの。`scripts/check.js` が順序を検査する。

| ファイル | 役割 |
|---|---|
| `ui.js` | 共通部品: `escapeHtml` `uid` `bindActions` `moveCard` `setOptions` `toast` `issueLine` |
| `icons.js` | SVG スプライトを読込時に挿入。`iconSvg(name)` |
| `validation.js` | 入力の検証(純粋関数): `validateConditions`(カードの警告と「チェック実行」で共用)/ `validateImport`(JSON 読込の構造検査) |
| `matrixleaf.js` | 判定・生成・結果表示(`results`)・JSON 保存/読込・`migrateV1`・新規作成 |
| `condition.js` | 条件カード。`getConditions`(完成した条件のみ)/`getConditionsRaw`(入力途中も含む) |
| `constraints.js` | 制約ルールのカードと編集ドロワー。`rules` の唯一の所有者 |
| `boundary.js` | 境界値カードと `boundaryCheck` |
| `analysis.js` | 件数見積・`forEachCombination`・`checkConsistency`・`runChecks` |
| `status.js` | 変更検知(Dirty)バッジ、チェックのスナップショット、ヘッダの整合性表示 |
| `autosave.js` | localStorage への自動保存と復元、他タブとの競合確認 |
| `history.js` | Undo/Redo(スナップショット方式) |
| `layout.js` | 分割ドラッグ・全画面・セクション折り畳み・ショートカット |
| `pairwise.js` | ペアワイズ生成(貪欲法) |

関数はすべてグローバル。ファイルをまたぐ呼び出しは実行時に解決されるので、読込時に評価される箇所
(トップレベルの `const` など)だけ順序に注意する。

## データモデル(不変条件)

- **条件**: `{ id, name, type: "list"|"number"|"string", values }`。`id` は `uid()` で生成し、カードの `dataset.id` に持つ。
- **制約ルール**: `{ name, memo, enabled, ifs: [{conditionId, operator, value}], thens: [{conditionId|null, action: "DC"|"FIX"|"EXCLUDE", value}] }`
- **境界値**: `{ conditionId, min, max }`(`min`/`max` は未入力なら `null`)
- 制約・境界値は **条件名ではなく ID で参照する**。名前変更に追従し、条件を削除すると「(参照切れ)」と表示される。
- 結果の D.C. セルは内部表現 `DC_MARK`(`"\u0000D.C."`。ユーザーが入力できない値)。画面・TSV では `displayValue()` で「-」にする。
  ユーザーの値「-」は普通の値で、D.C. とは別(見た目も区別する)。FIX されたセルは行配列の `fixed`(Set)に記録する。
- JSON は `{ application: "MatrixLeaf", version: 2, conditions, boundaries, rules }`。
  形式を変えるときは `JSON_VERSION` を上げ、`loadJson` に移行処理を足す(`migrateV1` が前例)。

## 状態と更新の流れ

```
ユーザー操作 → 状態を更新 → notifyConditionsChanged() / renderRules()
            → recordHistory("操作名")  → history.commit → scheduleAutosave()
            → refreshStatus()          → 結果・チェックの「変更あり」バッジ
```

- `CONDITIONS_CHANGED` イベント(`notifyConditionsChanged()`)の購読者: 境界値の選択肢更新、ルール表示、件数見積、`refreshStatus`。
- `renderRules()` は末尾で `refreshStatus()` を呼ぶ。ルールの変更は必ず `renderRules()` を通す。
- **プログラムによる読込(`loadConditionsRaw` `loadBoundaries` `loadRules`)は履歴を記録しない。**
  読込の後に、必要なら自分で `recordHistory()` を呼ぶ。復元中は `restoring` フラグで記録を止める。
- 文字入力は `recordTyping(label, element)`、確定した操作は `recordHistory(label)`。
- 結果は `results = { full, pairwise }` に方式ごとに保持し、`showResult()` が表示を一致させる。
  `generateMode` が選択中の方式。コピーは表示中の結果が対象。
- **永続化する状態を増やしたら**、次をすべて更新する:
  `takeSnapshot`/`restoreSnapshot`(履歴・自動保存)、`saveJson`/`loadJson`(+バージョン・移行)、
  結果や整合性に影響するなら `resultSnapshot`、境界値チェックに影響するなら `boundarySnapshot`、テスト。

## 実装規約

- 値を含む DOM は `createElement` + `textContent`/`.value` で組み立てる。`innerHTML` に入れる文字列は
  静的なマークアップか `escapeHtml()` を通したものだけ。ユーザー入力を直接埋め込まない。
- イベントは `data-action` + `bindActions()` の委譲。インライン `onclick` は使わない。
- アイコンは `iconSvg("名前")`。新しいアイコンは `icons.js` の `ICON_PATHS` に追加する。
  **絵文字は使わない**(`npm run check` が検出する)。
- `window` のプロパティと同名のグローバルを宣言しない(`history` `name` `status` など)。過去に `history` で衝突した。
- 判定ロジックは `ruleMatches()` に一本化する。生成・プレビュー・整合性チェックはすべてこれを再利用する。
  演算子を増やすときは `evaluateCondition()` と `validateRule()` だけを直す。
- JS は Prettier の既定設定。CSS は 1 ルール 1 行(短いもの)で手書きし、自動整形しない。
- コメントは日本語で、「なぜそうしているか」を書く。

## 対応ブラウザ

- **Chrome / Edge 88 以降**(Firefox 78 以降、Safari 14.1 以降)を対象にする。企業で使われる古い Edge でも動かすため。
- これより新しい機能は使わない。例: `structuredClone`(98+)、`.at()`(92+)、`Object.hasOwn`(93+)、`findLast`(97+)、
  `crypto.randomUUID`(92+)、正規表現の後読み(Safari 16.4+)、CSS の `:has()`(105+)・`@layer`(99+)・`dvh`(108+)。`npm run check` が検出する。
- JSON で表せるデータの複製は `cloneJson()`(`ui.js`)。
- コンテナクエリ(105+)だけは例外で、非対応ブラウザ向けに `@supports not (...)` のフォールバックを置いてある。
  新しい機能を使いたいときは、代替手段か、非対応時のフォールバックを用意し、この節に書く。
- テストの jsdom には `structuredClone` が無い。補完せず、古いブラウザ相当の環境で動くことを常に確認する。
- jsdom では実際の古いブラウザの挙動は検証できない。対応版数は、使っている機能から見積もった値。

## UI/デザイン規約

- **フラット**: 領域の区切りは罫線と見出しで行い、白い箱で囲まない。カードの中にカードを入れない。
- 色: 文字 `#1c2b24` / 補助文字 `#54655c` / 罫線 `#c9d5ce` `#d3ddd7` / 背景 `#f3f6f4` /
  アクセント `#1f7a54`(濃 `#175c40`)。警告 `#fff6e5`+`#b86e00`、エラー `#fdeceb`+`#b3261e`、OK `#eaf5ef`。ダークモードは作らない。
- フォントは BIZ UDPGothic、太さは 400 と 700 のみ。数字は `tabular-nums`。
- **バッジは状態を伝えるときだけ**(整合性、変更あり・要再生成/要再チェック)。件数・時刻は薄い文字。
- 追加系ボタンはテキスト型の「+ 追加」に統一し、`aria-label` で何の追加かを区別する。
- アイコンだけのボタンには必ず `title` と `aria-label`。
- 配置の原則: 操作は対象のそばに置く。ヘッダ=プロジェクト全体(左: 識別・状態・Undo、右: 整合性・ファイル操作・ヘルプ)、
  結果の操作(方式・生成・コピー)は結果エリアのツールバー、チェックは右ペインの「チェック実行」1つ。主ボタン(緑塗り)は「生成」だけ。
- エリア名: 「1. 条件」「2. 制約ルール (IF-THEN)」「3. 境界値の定義」。「制約条件」とは書かない。
- カード幅: 条件(1行)は幅 600px 未満で2段に折り返し・上限 760px / 制約 240〜340px / 境界値 150〜200px /
  ペイン最小 420px / ドロワー 480px。折り返しはカード幅(コンテナクエリ)で判定する。画面幅の切替は 960px。
- 入力欄は、マウスを重ねると枠と背景がわずかに変わる(`@media (hover: hover)` 内。無効・警告中・入力中は変えない)。入力できることを、控えめに伝えるため。
- 文言は短く。長い説明は `title` に回す。

## 決定済みの仕様(再提案しない)

- 結果は自動生成しない。「生成」ボタン(Ctrl+Enter)で、選択中の方式だけを生成する。
- 結果は方式ごとに保持する。未生成の方式は初期表示に戻す。
- 変更検知は、生成/実行時点のスナップショットとの比較。元に戻せばバッジも消える。
  ルールの名前・メモは結果に影響しないので対象外。境界値の変更は結果・整合性に影響しない。
- ルールの IF は **元の行**に対して判定する(ルールの並び順に依存させない)。後のルールが優先される。
- チェックは「チェック実行」で整合性と境界値をまとめて実行する。
- Undo/Redo はプロジェクト全体のスナップショットを**メモリ上に最大 100 件(約 10MB)**。履歴は保存しない。
  入力欄での Ctrl+Z はブラウザ標準の取り消しを優先する。ルール編集ドロワーが開いている間はアプリの Undo を無効にする。
- 自動保存は localStorage に 1 枠。起動時は黙って復元してトーストで知らせる。他タブとの競合は保存時に確認する。
  共有・バックアップは JSON 保存の役割。
- 起動時の条件は空(サンプル値は置かない)。案内は CSS の `#conditions:empty::before` で表示する。
- **ユーザーの入力は勝手に変えない**(自動で直す・除く・補う処理は入れない)。問題は、カードの警告と「チェック実行」で
  知らせ、ユーザーに直してもらう。検査は `validation.js` の関数に一本化する(カードとチェックで食い違わせない)。
  例外は、ユーザーが改行・タブ区切り(Excel の列・行)を貼り付けたときの、カンマ区切りへの変換だけ。
- 条件カードの「未入力」の警告は、入力欄を離れてから表示する(入力途中は邪魔しない)。それ以外はすぐ表示する。
  読込・復元したカードは、入力済みとして、すぐ表示する。
- 対になる言葉(以上/以下、あり/なし、有効/無効など)の片方しかない条件には、もう片方の追加を**提案**する。
  情報(`info`)として、チェック結果にだけ出す(`card: false`。カードの警告には出さない)。問題の件数や、ヘッダの整合性の状態には含めない。
  辞書は `validation.js` の `OPPOSITE_PAIRS`。語の一部にたまたま含まれるだけ(有料・SEASON など)では提案しない。
  「以上」の対は、「以下」だけでなく「未満」も含める(「0以上10未満」と「10以上」で範囲を分ける書き方のため)。
- 値には制御文字を使えない(警告する)。D.C. の内部表現 `DC_MARK` が制御文字を含み、衝突を防ぐため。
- ペアワイズは、制約適用後に組める全ペアと、**各値が 1 回以上**現れることを網羅する(D.C. を含むペアは対象外)。
  ペアを 1 つも持たない値(D.C. の行にしか現れない値)も、結果から落とさない。
- JSON 読込は、構造を検査してから反映する。壊れていたら、何も変えずに中止し、場所つきで理由を示す。
- 新規作成は履歴に残す(確認ダイアログは出さず、Undo で戻す)。
- エクスポートは TSV コピーのみ(PICT 等の形式は不要)。
- ショートカット: Ctrl+Enter 生成(ドロワー内は保存)/ Ctrl+S JSON保存 / Alt+C コピー / Alt+N 条件追加 /
  Alt+R ルール追加 / Ctrl+Z・Ctrl+Y(Ctrl+Shift+Z)/ Esc。ブラウザ予約のキー(Ctrl+Shift+C など)は使わない。

## テスト

- `tests/helpers/app.js` の `loadApp()` が jsdom でアプリを起動する(読込順は HTML から取得)。
  `setModel()` `generate()` `rule()` `plain()` も同ファイル。
- jsdom は別 realm なので、配列・オブジェクトの比較は `plain()` を通してから `assert.deepEqual` する。
- 起動直後に `AUTOSAVE_DELAY_MS` と `TYPING_IDLE_MS` を短くしてある。待つ時間は `sleep(40)` 程度でよい。
- **不具合を直したら、再現するテストを先に足す**。仕様を決めたら、その仕様を表すテストを足す。
- テストの名前は、日本語で「何が・どうなるか」を書く。1 つのテストでは、1 つの事柄を確認する。
- テスト自体の信頼性: 意図的に不具合を入れ、テストが失敗することを確認する(例: 折り畳みの `!important` を外す)。
- jsdom ではレイアウト・CSS の見た目・ドラッグ操作は検証できない。これらは実ブラウザで確認し、確認できていなければ報告に明記する。

## 過去の落とし穴

- ID セレクタ(`#conditions { display: flex }`)は、クラスで書いた `display: none` の折り畳みより優先される → `!important` で解決(回帰テストあり)。
- `let history` が `window.history` と衝突 → `historyEntries` に改名。`scripts/check.js` で検出する。
- jsdom は `DOMContentLoaded` を非同期に発火する。手動で発火するとハンドラが二重に動き、条件カードが増える。
- 値を `value="${...}"` でテンプレートに埋め込むと、`"` を含む値で HTML が壊れる → 必ず DOM で組み立てる。
- `getConditions()` は空欄の条件を除外する。履歴・自動保存には `getConditionsRaw()` を使う(入力途中のカードが消える)。
- ペアワイズは、制約で組めないペアを最初から対象外にしないと無限ループする。
- D.C. を文字列 `"-"` で表していたため、値「-」と衝突し、ペアワイズでその値のケースが欠落した → `DC_MARK` に変更。
- ペアワイズで、D.C. の行にしか現れない値(例: A=a1 のとき B は D.C.)が、ペアを持たず結果から落ちた → 各値も網羅の対象にした。

- `structuredClone` が古い Edge で未定義になり、画面が動かなかった → 使わず `cloneJson()` にした(回帰テスト `compat.test.js`)。

## AI 向けファイルの管理

- **共通のルールは、この `AGENTS.md` だけに書く。** AI ごとのファイルに、内容をコピーしない(ずれて矛盾する原因になる)。
- `CLAUDE.md`: 先頭の `@AGENTS.md` でこのファイルを取り込み、Claude Code 固有の事柄だけを書く。
- コマンドの本文は `docs/ai/verify.md`(検証)と `docs/ai/review.md`(レビュー)に 1 つだけ置く。
  `.claude/commands/` のファイルは、そこを読ませる 1 行だけにする。ほかの AI でも、同じ本文を使う。
- Codex・GitHub Copilot・Cursor は、`AGENTS.md` を読む。Gemini CLI などで、別のファイル名が必要な場合は、薄い案内のファイルを足す
  (配置場所は、各 AI の最新の公式ドキュメントで確認する)。
- `npm run check` が、`CLAUDE.md` の取り込み、コマンドの参照先、`.gitattributes` の改行コードの指定を検査する。

## 作業の進め方

- **確認してから作る場面**: 仕様が分岐するとき、既存の決定済み仕様を変えるとき、破壊的な変更のとき。
  選択肢と推奨案、その理由を示して聞く。依頼が「検討」なら、提案まででやめて合意を取る。
- **自明な部分は聞かずに進める**。質問は 1 回に必要な最小限にする。
- 実装後は `npm run verify` を実行し、結果を確認してから報告する。通っていないものを通ったと言わない。
- 報告は「結論 → 変更点 → 確認方法 → 未確認の点 → 次の候補」の順。実ブラウザで未確認の項目は必ず書く。
- 自分の誤りに気づいたら、隠さず訂正する(例: カード幅の下限の計算ミスを、実装前に訂正した)。
- 変更は小さく保つ。既存の ID・クラス名・関数名は、理由なく変えない。パッチは「置換箇所が 1 つだけ」であることを確認して当てる。
- ファイルを修正して渡すときは、**同時にコミットメッセージも出す**。メッセージは変更全体で 1 つ(`app/` とそれ以外で分けない)。
- **破壊的な操作(`rm -rf`・上書き)の前に、対象と、元になるコピーが存在することを確認する。** スクリプトは
  `set -euo pipefail` で書き、前提(作業用フォルダの存在など)が崩れたら止める。成果物のフォルダは、一時フォルダで完成させ、
  検証が通ってから反映する(既存の成果物を、先に消さない)。ZIP は、上書きせず、日付つきの別名で残す(例: `leaf-project-20261227.zip`)。
- 依頼にない機能は足さない。足した場合(例: 古い結果を薄く表示)は、報告で明示し、不要なら外せると伝える。

## リリース

- 手順は `docs/RELEASE.md`。`v*` のタグを push すると GitHub Actions が検証・ZIP 作成・リリースまで行う。
- バージョンは `v0.1.0` から。`package.json` の `version` と、ヘルプ内の表示(`app/index.html` の `id="appVersion"`)を
  **同時に**更新する(`npm run check` が一致を検査する)。
- `.gitattributes` の `export-ignore` で、自動生成の ZIP から開発用ファイルを除く。**LICENSE・README・app/ は除外しない**
  (`npm run check` が検査する)。
- README は MatrixLeaf の説明だけを書く。「Leaf Project」は個人が趣味で作るツールをまとめた名前で、README では触れない。

## 未実装・今後の候補

ペアワイズの強度指定(3-wise)/ 無効値(異常系)の扱い / 期待結果の列 / 境界値の自動展開 /
ルールの優先順位の並べ替え / 分割位置・折り畳み状態の記憶 / 結果が古い場合の生成前警告。
