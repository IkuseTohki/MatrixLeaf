"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp, $, fire, plain, setModel, sleep } = require("./helpers/app");

const raw = (name, type, valuesText, id = name || "c") => ({
  id,
  name,
  type,
  valuesText,
});
const kinds = (w, list) => plain(w.validateConditions(list)).map((i) => i.kind);
const find = (w, list, kind) =>
  plain(w.validateConditions(list)).find((i) => i.kind === kind);

/* ---------- 検査ルール(純粋関数) ---------- */

test("validateConditions: 問題のない入力は指摘なし(前後の空白・空の要素は問題にしない)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  assert.deepEqual(kinds(w, [raw("A", "list", " a1 , ,a2,")]), []);
  assert.deepEqual(kinds(w, [raw("N", "number", "0,1,-5,3.14,1e3")]), []);
});

test("validateConditions: 未入力の条件(条件名なし / 値なし / 両方なし)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const text = (list) => find(w, list, "incomplete").text;

  assert.match(text([raw("", "list", "a,b", "x")]), /^条件名が未入力/);
  assert.match(text([raw("A", "list", " , ")]), /^値が未入力/);
  assert.match(text([raw("", "list", "", "x")]), /^条件名と値が未入力/);
});

test("validateConditions: 条件名の重複", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const issues = plain(
    w.validateConditions([
      raw("A", "list", "x", "1"),
      raw("A", "list", "y", "2"),
      raw("B", "list", "z", "3"),
    ]),
  );

  assert.deepEqual(
    issues.map((i) => i.conditionId),
    ["1", "2"],
    "重複している両方のカードに出る",
  );
  assert.ok(issues.every((i) => i.kind === "duplicate-name"));
});

test("validateConditions: 全角の区切り(、 ,)は警告し、勝手に区切らない", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  assert.deepEqual(kinds(w, [raw("A", "list", "引出、預入")]), [
    "fullwidth-separator",
  ]);
  assert.deepEqual(kinds(w, [raw("A", "list", "引出\uFF0C預入")]), [
    "fullwidth-separator",
  ]);
  setModel(w, { conditions: [{ name: "A", values: ["x"] }] });
  w.loadConditionsRaw([raw("A", "list", "引出、預入")]);
  assert.deepEqual(
    plain(w.getConditions().values[0]),
    ["引出、預入"],
    "入力は変えない",
  );
});

test("validateConditions: 値「-」は普通の値(指摘なし)。制御文字だけを警告する", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  assert.deepEqual(kinds(w, [raw("A", "list", "a,-,ー")]), []);
  assert.deepEqual(kinds(w, [raw("A", "list", "a\u0001b")]), ["control-char"]);
});

test("validateConditions: 値の重複と、| を含む値", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  assert.match(
    find(w, [raw("A", "list", "a1,a1,a2")], "duplicate-value").text,
    /a1/,
  );
  assert.match(find(w, [raw("A", "list", "a|b,c")], "pipe").text, /a\|b/);
});

test("validateConditions: 数値型の非数値(全角数字は案内付き)・先頭ゼロは情報(カードには出さない)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  const bad = find(w, [raw("N", "number", "abc,１２３,1,5,7")], "not-number");

  assert.match(bad.text, /abc/);
  assert.match(bad.text, /全角数字は半角/);
  assert.equal(
    find(w, [raw("N", "number", "1,5")], "not-number"),
    undefined,
    "1,5 は 2 つの値 1 と 5(どちらも数値)",
  );
  assert.deepEqual(
    kinds(w, [raw("S", "string", "abc,１２３")]),
    [],
    "文字列型は何でもよい",
  );

  const zero = find(w, [raw("N", "number", "007,1")], "leading-zero");

  assert.equal(zero.level, "info");
  assert.equal(zero.card, false);
});

/* ---------- カードの警告 ---------- */

test("カードの警告: 入力に応じて表示し、入力欄に印を付ける。入力は変えない", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, { conditions: [{ name: "A", values: ["a1"] }] });

  const card = w.document.querySelector(".condition-card");
  const hint = card.querySelector(".cond-hint");
  const values = card.querySelector(".cond-values");

  assert.equal(hint.hidden, true);

  values.value = "引出、預入,a,a";
  fire(w, values);

  assert.equal(hint.hidden, false);
  assert.equal(hint.querySelectorAll(".issue").length, 2);
  assert.equal(values.getAttribute("aria-invalid"), "true");
  assert.equal(values.dataset.level, "warn");
  assert.equal(values.value, "引出、預入,a,a", "入力は変えない");

  values.value = "a1,a2";
  fire(w, values);
  assert.equal(hint.hidden, true);
  assert.equal(values.hasAttribute("aria-invalid"), false);
});

test("カードの警告: 「未入力」は、入力欄を離れてから表示する(入力途中は邪魔しない)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  $(w, "add").click();

  const card = w.document.querySelector(".condition-card");
  const name = card.querySelector(".cond-name");
  const hint = card.querySelector(".cond-hint");

  name.value = "B";
  fire(w, name);
  assert.equal(hint.hidden, true, "入力中は出さない");

  name.dispatchEvent(
    new w.FocusEvent("focusout", { bubbles: true, relatedTarget: null }),
  );
  assert.equal(hint.hidden, false);
  assert.match(hint.textContent, /値が未入力/);
});

/* ---------- チェック実行への統合 ---------- */

test("チェック実行: 条件の入力の問題も報告する(値「-」は問題にしない)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, {
    conditions: [
      { name: "A", values: ["a1", "a1"] },
      { name: "A", values: ["x", "y"] },
      { name: "B", values: ["-", "y"] },
    ],
  });
  w.loadConditionsRaw([...w.getConditionsRaw(), raw("", "list", "", "blank")]);

  const out = plain(w.checkConsistency()).map((i) => `${i.level}:${i.text}`);

  assert.ok(
    out.some(
      (m) => m.startsWith("warn:条件「A」") && m.includes("値が重複しています"),
    ),
  );
  assert.ok(out.some((m) => m.includes("条件名「A」が重複")));
  assert.ok(
    out.some((m) => m.startsWith("warn:条件 4 番目:") && m.includes("未入力")),
    "名前がない条件は番号で示す",
  );
  assert.ok(!out.some((m) => m.includes("条件「B」")), "値「-」は問題にしない");

  $(w, "runChecks").click();
  assert.match($(w, "lintChip").textContent, /整合性 警告/);
});

test("チェック実行の後、入力途中のカードを増やしただけでも『要再チェック』になる", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, { conditions: [{ name: "A", values: ["a1"] }] });

  $(w, "runChecks").click();
  assert.equal($(w, "consistencyStale").hidden, true);

  $(w, "add").click();
  assert.equal($(w, "consistencyStale").hidden, false);
});

/* ---------- 境界値 ---------- */

test("境界値: 文字列型は 0 以上の整数だけ(入力欄の制約と、チェックでの警告)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const model = (type, min, max) =>
    setModel(w, {
      conditions: [
        { name: "S", type, values: type === "number" ? ["1"] : ["ab"] },
      ],
      boundaries: [{ conditionId: "t0", min, max }],
    });

  model("string", -1, 5);
  const min = w.document.querySelector(".boundary-min");

  assert.equal(min.min, "0");
  assert.equal(min.step, "1");
  w.boundaryCheck();
  assert.match($(w, "boundaryResult").textContent, /0 以上の整数/);

  model("string", 1.5, 5);
  w.boundaryCheck();
  assert.match($(w, "boundaryResult").textContent, /0 以上の整数/);

  model("number", -1, 5);
  assert.equal(
    w.document.querySelector(".boundary-min").hasAttribute("min"),
    false,
    "数値型には制約を付けない",
  );
});

test("境界値: 文字列型の長さは、絵文字を 1 文字として数える(コードポイント)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, {
    conditions: [{ name: "S", type: "string", values: ["😀"] }],
    boundaries: [{ conditionId: "t0", min: 1, max: 1 }],
  });
  w.boundaryCheck();

  assert.match($(w, "boundaryResult").textContent, /不足文字数: 0, 2/);
});

/* ---------- Excel の貼り付け ---------- */

function paste(w, input, text) {
  const e = new w.Event("paste", { bubbles: true, cancelable: true });

  e.clipboardData = { getData: () => text };
  input.dispatchEvent(e);

  return e;
}

test("貼り付け: 改行・タブ区切り(Excel の列・行)は、カンマ区切りの値にする", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, { conditions: [{ name: "A", values: [] }] });
  w.loadConditionsRaw([raw("A", "list", "", "a")]);

  const input = w.document.querySelector(".cond-values");

  assert.equal(
    paste(w, input, "引出\r\n預入\n残高照会\n").defaultPrevented,
    true,
  );
  assert.equal(input.value, "引出,預入,残高照会", "末尾の改行は無視する");
  assert.match($(w, "toast").textContent, /3 個の値/);

  input.value = "";
  paste(w, input, "a\tb\tc");
  assert.equal(input.value, "a,b,c", "タブ区切り(行)も変換する");
});

test("貼り付け: 既存の値の後ろに足すときはカンマを補う。1 行の貼り付けは変えない", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, { conditions: [{ name: "A", values: ["x"] }] });

  const input = w.document.querySelector(".cond-values");

  paste(w, input, "y\nz");
  assert.equal(input.value, "x,y,z");

  assert.equal(
    paste(w, input, "1行だけ").defaultPrevented,
    false,
    "ブラウザの標準の貼り付けに任せる",
  );
  assert.equal(paste(w, input, "a,b").defaultPrevented, false);
});

/* ---------- JSON 読込の構造検査 ---------- */

const v2 = () => ({
  application: "MatrixLeaf",
  version: 2,
  conditions: [{ id: "c1", name: "A", type: "list", values: ["a"] }],
  boundaries: [{ conditionId: "c1", min: 0, max: 9 }],
  rules: [
    {
      ifs: [{ conditionId: "c1", operator: "=", value: "a" }],
      thens: [{ conditionId: null, action: "EXCLUDE", value: "" }],
    },
  ],
});

test("validateImport: 正しい JSON(version 2 / 1)は問題なし", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  assert.deepEqual(plain(w.validateImport(v2())), []);
  assert.deepEqual(
    plain(
      w.validateImport({
        application: "MatrixLeaf",
        conditions: [{ name: "A", type: "list", values: ["a"] }],
        boundaries: [{ name: "A", min: 0, max: 1 }],
        rules: [
          {
            ifs: [{ condition: "A", operator: "=", value: "a" }],
            thens: [{ condition: "A", action: "DC" }],
          },
        ],
      }),
    ),
    [],
  );
});

test("validateImport: 壊れた箇所を、場所つきで示す", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const json = v2();

  json.conditions[0].type = "foo";
  json.conditions.push({ id: "c1", name: "B", type: "list", values: "x" });
  json.boundaries = { a: 1 };
  json.rules[0].ifs[0].operator = "~";
  json.rules[0].thens[0].action = "DELETE";

  const out = plain(w.validateImport(json)).join("\n");

  assert.match(out, /conditions\[0\]\.type: "foo" は使えません/);
  assert.match(out, /conditions\[1\]\.values/);
  assert.match(out, /conditions\[1\]\.id: ID「c1」が重複/);
  assert.match(out, /boundaries: 配列ではありません/);
  assert.match(out, /rules\[0\]\.ifs\[0\]\.operator/);
  assert.match(out, /rules\[0\]\.thens\[0\]\.action/);
});

/* ---------- JSON 読込の流れ(ファイル選択 → 検査 → 反映) ---------- */

// loadJson() が作るファイル選択の input を横取りして、ファイルを選んだ状態にする
async function importJson(w, json) {
  const create = w.document.createElement.bind(w.document);
  let picker;

  w.document.createElement = (tag, ...rest) => {
    const el = create(tag, ...rest);

    if (tag === "input") {
      picker = el;
      el.click = () => {};
    }

    return el;
  };
  w.loadJson();
  w.document.createElement = create;

  picker.onchange({
    target: { files: [new w.File([JSON.stringify(json)], "m.json")] },
  });
  await sleep(50);
}

test("JSON 読込: 構造が壊れていたら、何も変えずに中止して理由を示す", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, { conditions: [{ name: "既存", values: ["x"] }] });

  const json = v2();

  json.conditions[0].type = "foo";
  await importJson(w, json);

  assert.match(
    w.alerts.at(-1),
    /^JSON を読み込めませんでした.*\n・conditions\[0\]\.type/s,
  );
  assert.deepEqual(
    plain(w.getConditionsRaw().map((c) => c.name)),
    ["既存"],
    "現在の内容は変わらない",
  );
});

test("JSON 読込: 正しい JSON は反映され、履歴に 1 件残る(version 1 も読める)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, { conditions: [{ name: "既存", values: ["x"] }] });

  await importJson(w, v2());
  assert.equal(w.alerts.at(-1), "読込完了");
  assert.deepEqual(plain(w.getConditionsRaw().map((c) => c.name)), ["A"]);

  $(w, "undo").click();
  assert.deepEqual(
    plain(w.getConditionsRaw().map((c) => c.name)),
    ["既存"],
    "JSON 読込を Undo できる",
  );

  await importJson(w, {
    application: "MatrixLeaf",
    conditions: [{ name: "旧形式", type: "list", values: ["a"] }],
  });
  assert.deepEqual(plain(w.getConditionsRaw().map((c) => c.name)), ["旧形式"]);
});

/* ---------- 対になる言葉の提案(チェック結果にだけ出す) ---------- */

const suggestions = (w, list) =>
  plain(w.validateConditions(list)).filter((i) => i.kind === "opposite");

test("提案: 以上だけで以下・未満が無いとき、追加を提案する(情報。カードには出さない)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const found = suggestions(w, [raw("年齢", "list", "20以上,30以上")]);

  assert.equal(found.length, 1);
  assert.equal(found[0].level, "info");
  assert.equal(found[0].card, false);
  assert.match(found[0].text, /^提案: /);
  assert.match(found[0].text, /20以上、30以上/);
  assert.match(found[0].text, /以下・未満/);
});

test("提案: 範囲の書き方(以上と未満など)は、対がそろっているので提案しない", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const none = (text) =>
    assert.deepEqual(suggestions(w, [raw("A", "list", text)]), [], text);

  none("0以上10未満,10以上");
  none("100以上,99以下");
  none("10以上20以下"); // 1 つの値に両方ある
  none("100超,50以下");
});

test("提案: 以下・未満だけなら以上・超を、「100超」だけなら以下・未満を提案する", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  assert.match(
    suggestions(w, [raw("A", "list", "10未満")])[0].text,
    /以上・超/,
  );
  assert.match(
    suggestions(w, [raw("A", "list", "10以下")])[0].text,
    /以上・超/,
  );
  assert.match(
    suggestions(w, [raw("A", "list", "100超")])[0].text,
    /以下・未満/,
  );
});

test("提案: あり/なし・有効/無効・可/不可・許可/拒否・正常/異常・成功/失敗・ON/OFF・Yes/No", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const labelOf = (text) =>
    suggestions(w, [raw("A", "list", text)]).map(
      (s) => s.text.match(/「([^」]*)」の値がありません/)[1],
    );

  assert.deepEqual(labelOf("ポイントあり,ポイント使用"), ["なし・無"]);
  assert.deepEqual(labelOf("無"), ["あり・有"]);
  assert.deepEqual(labelOf("有効"), ["無効"]);
  assert.deepEqual(labelOf("異常"), ["正常"]);
  assert.deepEqual(labelOf("成功"), ["失敗"]);
  assert.deepEqual(labelOf("ON"), ["OFF"]);
  assert.deepEqual(labelOf("yes"), ["No"]);

  // 対がそろっていれば、提案しない
  for (const text of [
    "あり,なし",
    "有,無",
    "有効,無効",
    "可,不可",
    "許可,拒否",
    "正常,異常",
    "成功,失敗",
    "on,OFF",
  ]) {
    assert.deepEqual(labelOf(text), [], text);
  }
});

test("提案: 「不可」は「可」と数えず、「許可」は「不可」の対にしない", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const labelOf = (text) =>
    suggestions(w, [raw("A", "list", text)]).map(
      (s) => s.text.match(/「([^」]*)」の値がありません/)[1],
    );

  assert.deepEqual(labelOf("不可"), ["可"]);
  assert.deepEqual(labelOf("可"), ["不可"]);
  assert.deepEqual(
    labelOf("許可"),
    ["拒否・禁止"],
    "許可は、不可ではなく、拒否・禁止と対にする",
  );
});

test("提案: 語の一部にたまたま含まれるだけでは提案しない(有料・無料・SEASON など)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  for (const text of [
    "有料,無料",
    "SEASON",
    "ありがとう",
    "可能性",
    "異常値の確認",
  ]) {
    assert.deepEqual(suggestions(w, [raw("A", "list", text)]), [], text);
  }
});

test("提案: 条件ごとに判定する。未入力の条件には出さない", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const found = suggestions(w, [
    raw("A", "list", "20以上", "a"),
    raw("B", "list", "30以下", "b"),
    raw("C", "list", "10以上,20以下", "c"),
    raw("", "list", "20以上", "d"),
  ]);

  assert.deepEqual(
    found.map((s) => s.conditionId),
    ["a", "b"],
  );
});

test("提案は、チェック結果にだけ出る(カードの警告・整合性の状態には影響せず、入力も変えない)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, { conditions: [{ name: "年齢", values: ["20以上", "30以上"] }] });

  const card = w.document.querySelector(".condition-card");

  assert.equal(
    card.querySelector(".cond-hint").hidden,
    true,
    "カードには出さない",
  );

  $(w, "runChecks").click();

  const line = w.document.querySelector("#consistencyResult .issue.info");

  assert.ok(line, "チェック結果には出る");
  assert.match(line.textContent, /条件「年齢」: 提案: 「20以上、30以上」/);
  assert.equal(
    $(w, "lintChip").textContent,
    "整合性 OK",
    "提案は、問題の件数に含めない",
  );
  assert.equal(
    card.querySelector(".cond-values").value,
    "20以上,30以上",
    "入力は変えない",
  );
});
