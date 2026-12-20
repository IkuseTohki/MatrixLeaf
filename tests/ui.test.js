"use strict";

// 画面構成と、過去に不具合になった点(回帰)を確認する

const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp, $, fire, plain, setModel, rule } = require("./helpers/app");

const ROOT = path.resolve(__dirname, "..");
const css = fs.readFileSync(path.join(ROOT, "app", "css", "style.css"), "utf8");
const texts = (w, selector) =>
  [...w.document.querySelectorAll(selector)].map((el) => el.textContent.trim());

test("エリア名と、追加ボタン(3つとも『+ 追加』、読み上げ用ラベルで区別)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  assert.deepEqual(texts(w, "#paneDefs h2"), [
    "1. 条件",
    "2. 制約ルール (IF-THEN)",
    "3. 境界値の定義",
  ]);
  assert.deepEqual(
    ["add", "addRule", "addBoundary"].map((id) => $(w, id).textContent),
    ["+ 追加", "+ 追加", "+ 追加"],
  );
  assert.deepEqual(
    ["add", "addRule", "addBoundary"].map((id) =>
      $(w, id).getAttribute("aria-label"),
    ),
    ["条件を追加", "制約ルールを追加", "境界値を追加"],
  );
});

test("ボタンの配置: ヘッダ(新規作成・JSON読込・JSON保存)/ ツールバー(生成→コピー)/ チェックは右ペインに1つ", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  assert.deepEqual(texts(w, "header .btns .btn"), [
    "新規作成",
    "JSON読込",
    "JSON保存",
  ]);
  assert.deepEqual(texts(w, ".toolbar .btn"), ["生成", "コピー"]);
  assert.equal(w.document.querySelectorAll("#paneDefs #runChecks").length, 0);
  assert.equal(w.document.querySelectorAll("#paneOut #runChecks").length, 1);
  assert.equal($(w, "checkRules"), null);
  assert.equal($(w, "boundaryCheck"), null);
});

test("回帰: セクションの折り畳みは ID セレクタに負けない(!important)", () => {
  // #conditions など ID セレクタの display が、折り畳みの指定を上書きして効かなかった
  assert.match(
    css,
    /\.sec\.collapsed > :not\(\.ph\)\s*\{\s*display:\s*none\s*!important/,
  );
});

test("セクションの折り畳みボタンが動作する", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const sec = w.document.querySelector(".sec");

  sec.querySelector(".sec-toggle").click();
  assert.equal(sec.classList.contains("collapsed"), true);
  sec.querySelector(".sec-toggle").click();
  assert.equal(sec.classList.contains("collapsed"), false);
});

test("制約ルールの追加フロー: ドロワーで保存 → カード表示 → 複製・無効化・削除", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, { conditions: [{ name: "A", values: ["a1", "a2"] }] });

  $(w, "addRule").click();
  assert.equal(w.isRuleDrawerOpen(), true);

  const row = w.document.querySelector("#ifArea .if-row");

  // リスト型の条件の =/!= は、値をチェックボックスで選ぶ
  assert.equal(row.querySelector(".if-value-box").dataset.mode, "checks");
  row.querySelector(".if-value-box input").checked = true;
  $(w, "ruleName").value = "R";
  $(w, "dialogSave").click();

  assert.equal(w.isRuleDrawerOpen(), false);
  assert.equal(w.getRules().length, 1);
  assert.match(
    w.document.querySelector(".rule-title").textContent,
    /Rule-001 R/,
  );

  w.document.querySelector('[data-action="dup"]').click();
  assert.equal(w.getRules().length, 2);

  w.document.querySelector('.rule-card [data-action="toggle"]').click();
  assert.equal(w.getRules()[0].enabled, false);

  w.document.querySelector('[data-action="delete"]').click();
  assert.equal(w.getRules().length, 1);
});

test("ドロワー: Esc で閉じる。値が空のまま保存しようとすると警告して閉じない", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, { conditions: [{ name: "A", values: ["a1", "a2"] }] });

  $(w, "addRule").click();
  w.document
    .querySelector("#ifArea .if-value-box")
    .querySelectorAll("input")
    .forEach((i) => (i.checked = false));
  $(w, "dialogSave").click();
  assert.equal(w.isRuleDrawerOpen(), true);
  assert.equal(w.alerts.length, 1);

  w.document.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape" }));
  assert.equal(w.isRuleDrawerOpen(), false);
});

test('条件の値に " < & を含んでも、画面が壊れず値が保たれる', async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, { conditions: [{ name: "A", values: ["a1", "a2"] }] });
  const nasty = 'a"b<c>&d';
  const values = w.document.querySelector(".cond-values");

  values.value = nasty + ",x";
  fire(w, values);

  assert.deepEqual(plain(w.getConditions().values[0]), [nasty, "x"]);
  w.generate();
  assert.ok(w.document.querySelector("#result table"));
  assert.ok(
    w.document
      .querySelector("#result")
      .innerHTML.includes('a"b&lt;c&gt;&amp;d'),
    "結果は文字として表示される(HTML として解釈されない)",
  );
  assert.equal(
    w.document.querySelectorAll("#result script, #result b").length,
    0,
  );
});

test("ヘルプにバージョンが表示され、package.json と一致する", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const pkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
  );

  assert.equal($(w, "appVersion").textContent, `v${pkg.version}`);
  assert.ok($(w, "appVersion").closest(".pop"), "ヘルプのポップアップ内にある");
});

test("起動時は条件が空で、案内を表示する(初期値は置かない)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  assert.equal(w.getConditionsRaw().length, 0);
  assert.ok(
    w.document.querySelector("#conditions:empty"),
    "案内は CSS の :empty で表示される",
  );
  assert.equal($(w, "estimate").textContent, "0 件");
  assert.equal($(w, "undo").disabled, true, "起動直後は元に戻せない");

  $(w, "full").click();
  assert.deepEqual(w.alerts, ["条件を入力してください"]);

  $(w, "addRule").click();
  assert.equal(
    w.isRuleDrawerOpen(),
    false,
    "条件が無いと制約ルールは追加できない",
  );
});

test("結果テーブルは、列幅が文字数にフィットする(画面幅に引き伸ばさない)", () => {
  const rule = css.match(/#result table\s*\{[^}]*\}/)?.[0] ?? "";

  assert.ok(rule, "#result table のルールがある");
  assert.doesNotMatch(rule, /(?<!min-|max-)width:\s*100%/);
  assert.doesNotMatch(rule, /min-width/);
  assert.match(
    css,
    /#result\s*\{[^}]*overflow-x:\s*auto/,
    "幅が足りない場合は横スクロール",
  );
});

test("結果テーブル: 数値型の列と No 列は右寄せ、それ以外は左寄せ(左右の余白は 15px)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, {
    conditions: [
      { name: "区分", values: ["a", "b"] },
      { name: "金額", type: "number", values: ["0", "1"] },
      { name: "備考", type: "string", values: ["x"] },
    ],
  });
  w.generate();

  const isNum = (selector) =>
    [...w.document.querySelectorAll(selector)].map((el) =>
      el.classList.contains("num"),
    );

  assert.deepEqual(isNum("#result tr:first-child th"), [
    true,
    false,
    true,
    false,
  ]);
  assert.deepEqual(isNum("#result tr:nth-child(2) td"), [
    true,
    false,
    true,
    false,
  ]);

  // D.C.(-)になったセルも、数値列なら右寄せのまま
  w.loadRules([
    rule(
      [{ conditionId: "t0", operator: "=", value: "a" }],
      [{ conditionId: "t1", action: "DC", value: "" }],
    ),
  ]);
  w.generate();
  const dc = w.document.querySelector("#result td.dc");

  assert.ok(dc.classList.contains("num"));

  assert.match(
    css,
    /#result th\.num,\s*#result td\.num\s*\{[^}]*text-align:\s*right/,
  );
  assert.match(css, /#result th\s*\{[^}]*padding:\s*\d+px 15px/);
  assert.match(css, /#result td\s*\{[^}]*padding:\s*\d+px 15px/);
});

test("入力欄: マウスを重ねると枠と背景がわずかに変わる(タッチ端末・無効・警告中・入力中・チェックボックスは除く)", () => {
  const block =
    css.match(/@media \(hover: hover\) \{([^}]*\{[^}]*\}[^}]*)\}/)?.[1] ?? "";

  assert.ok(
    block,
    "@media (hover: hover) の中に定義している(タッチ端末では働かない)",
  );
  assert.match(block, /border-color/);
  assert.match(block, /background-color/);

  for (const excluded of [
    ":not(:disabled)",
    ":not(:focus)",
    ':not([aria-invalid="true"])',
    ':not([type="checkbox"])',
  ]) {
    assert.ok(block.includes(excluded), `${excluded} を除外している`);
  }

  assert.match(
    css,
    /select,\s*input\[type="checkbox"\]\s*\{\s*cursor:\s*pointer/,
    "選択肢・チェックボックスは pointer",
  );
});
