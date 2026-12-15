"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  loadApp,
  $,
  fire,
  sleep,
  setModel,
  plain,
  rule,
} = require("./helpers/app");

const names = (w) => plain(w.getConditionsRaw().map((c) => c.name));
const keydown = (w, target, init) => {
  const e = new w.KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    ...init,
  });

  target.dispatchEvent(e);

  return e.defaultPrevented;
};

async function setup() {
  const w = await loadApp();

  setModel(w, { conditions: [{ name: "A", values: ["a1", "a2"] }] });

  return w;
}

test("追加 → Undo → Redo", async (t) => {
  const w = await setup();
  t.after(() => w.close());

  assert.equal($(w, "undo").disabled, false);
  $(w, "add").click();
  assert.equal(w.getConditionsRaw().length, 2);

  $(w, "undo").click();
  assert.equal(w.getConditionsRaw().length, 1);
  assert.equal($(w, "redo").disabled, false);

  $(w, "redo").click();
  assert.equal(w.getConditionsRaw().length, 2);
});

test("同じ入力欄の連続入力は1件にまとめ、Undo 1回で入力前に戻る", async (t) => {
  const w = await setup();
  t.after(() => w.close());
  const before = w.historyEntries.length;
  const name = w.document.querySelector(".cond-name");

  for (const text of ["B", "BB", "BBB"]) {
    name.value = text;
    fire(w, name);
    await sleep(10);
  }

  await sleep(60); // 1回目の確定
  name.value = "BBBB";
  fire(w, name);
  await sleep(60); // 2回目の確定(同じ欄・フォーカス継続)
  fire(w, name, "focusout");

  assert.equal(w.historyEntries.length, before + 1);

  $(w, "undo").click();
  assert.deepEqual(names(w), ["A"]);
});

test("Undo の後に新しい操作をすると、Redo は破棄される", async (t) => {
  const w = await setup();
  t.after(() => w.close());

  $(w, "add").click();
  $(w, "undo").click();
  $(w, "add").click();

  assert.equal($(w, "redo").disabled, true);
});

test("履歴は最大 100 件(初期状態を含めて 101 エントリ)", async (t) => {
  const w = await setup();
  t.after(() => w.close());

  for (let i = 0; i < 130; i++) $(w, "add").click();

  assert.equal(w.historyEntries.length, w.HISTORY_MAX + 1);
});

test("条件を削除して Undo すると、制約ルールの参照も元どおりつながる", async (t) => {
  const w = await setup();
  t.after(() => w.close());
  setModel(w, {
    conditions: [
      { name: "A", values: ["a1"] },
      { name: "B", values: ["b1", "b2"] },
    ],
    rules: [
      rule(
        [{ conditionId: "t1", operator: "=", value: "b1" }],
        [{ conditionId: "t0", action: "DC", value: "" }],
      ),
    ],
  });
  const ruleText = () => w.document.querySelector(".rule-card").textContent;

  w.document
    .querySelectorAll('.condition-card [data-action="remove"]')[1]
    .click();
  assert.match(ruleText(), /参照切れ/);

  $(w, "undo").click();
  assert.doesNotMatch(ruleText(), /参照切れ/);
  assert.match(ruleText(), /B = b1/);
});

test("Ctrl+Z: 文字入力欄では標準の取り消しに任せ、それ以外ではアプリの Undo", async (t) => {
  const w = await setup();
  t.after(() => w.close());
  const ctrlZ = { code: "KeyZ", ctrlKey: true };

  assert.equal(
    keydown(w, w.document.querySelector(".cond-name"), ctrlZ),
    false,
  );
  assert.equal(keydown(w, w.document.body, ctrlZ), true);
  assert.equal(
    keydown(w, w.document.body, { code: "KeyY", ctrlKey: true }),
    true,
  );
  assert.equal(
    keydown(w, w.document.body, {
      code: "KeyZ",
      ctrlKey: true,
      shiftKey: true,
    }),
    true,
  );
});

test("新規作成は履歴に残り、Undo で戻せる", async (t) => {
  const w = await setup();
  t.after(() => w.close());

  $(w, "newProject").click();
  assert.equal(w.getConditionsRaw().length, 0);
  assert.ok(w.document.querySelector("#conditions:empty"));

  $(w, "undo").click();
  assert.deepEqual(names(w), ["A"]);
});
