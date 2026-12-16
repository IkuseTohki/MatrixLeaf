"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp, $, fire, sleep, setModel } = require("./helpers/app");

const KEY = "matrixleaf.autosave";
const model = async (w) => {
  setModel(w, { conditions: [{ name: "A", values: ["a1", "a2"] }] });
  await sleep(40); // 自動保存が済むのを待つ
};
const read = (w) => JSON.parse(w.localStorage.getItem(KEY));
const edit = async (w, text) => {
  const name = w.document.querySelector(".cond-name");

  name.value = text;
  fire(w, name);
  fire(w, name, "focusout");
  await sleep(40);
};
const other = (conditionName) =>
  JSON.stringify({
    v: 1,
    savedAt: Date.now() + 5000,
    writer: "other-tab",
    snapshot: {
      conditions: [
        { id: "o", name: conditionName, type: "list", valuesText: "a" },
      ],
      boundaries: [],
      rules: [],
    },
  });

test("変更を保存し、次回起動時に復元する(復元状態が Undo の出発点)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  await model(w);

  await edit(w, "取引区分");
  assert.equal(read(w).snapshot.conditions[0].name, "取引区分");
  assert.match($(w, "saveInfo").textContent, /^自動保存 \d\d:\d\d$/);

  const w2 = await loadApp({ storage: { [KEY]: w.localStorage.getItem(KEY) } });

  t.after(() => w2.close());
  assert.equal(w2.getConditionsRaw()[0].name, "取引区分");
  assert.equal($(w2, "undo").disabled, true);
  assert.match($(w2, "toast").textContent, /前回の作業を復元しました/);
});

test("新規作成と、その Undo も保存に反映される", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  await model(w);

  $(w, "newProject").click();
  await sleep(40);
  assert.equal(read(w).snapshot.conditions.length, 0);

  $(w, "undo").click();
  await sleep(40);
  assert.equal(read(w).snapshot.conditions.length, 1);
});

test("他のタブとの競合: OK なら上書き", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  await model(w);

  w.localStorage.setItem(KEY, other("他タブ"));
  await edit(w, "X");

  assert.equal(w.confirms.length, 1);
  assert.equal(read(w).writer, w.TAB_ID);
});

test("他のタブとの競合: キャンセルなら停止し、他タブの内容を残す。クリックで再開", async (t) => {
  const w = await loadApp({ confirm: false });
  t.after(() => w.close());
  await model(w);

  w.localStorage.setItem(KEY, other("他タブ"));
  await edit(w, "Y");

  const info = $(w, "saveInfo");

  assert.match(info.textContent, /停止中/);
  assert.equal(read(w).snapshot.conditions[0].name, "他タブ");

  await edit(w, "YY");
  assert.equal(w.confirms.length, 1, "停止中は確認を繰り返さない");

  w.confirmAnswer = true;
  info.click();
  assert.equal(read(w).writer, w.TAB_ID);
  assert.match(info.textContent, /^自動保存 \d\d:\d\d$/);
});

test("保存データが壊れていても通常どおり起動する", async (t) => {
  const w = await loadApp({ storage: { [KEY]: "{broken" } });
  t.after(() => w.close());

  assert.equal(w.getConditionsRaw().length, 0, "空の状態で起動");
  assert.equal($(w, "saveInfo").textContent, "自動保存 未保存");
});

test("保存領域が使えない環境では『利用不可』と表示する", async (t) => {
  const w = await loadApp({
    setup: (win) =>
      Object.defineProperty(win, "localStorage", {
        get() {
          throw new Error("denied");
        },
      }),
  });

  t.after(() => w.close());
  assert.equal($(w, "saveInfo").textContent, "自動保存 利用不可");
});

test("入力途中でページを閉じても、直前の入力が保存される", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  await model(w);
  const name = w.document.querySelector(".cond-name");

  name.value = "途中の入力";
  fire(w, name);
  w.dispatchEvent(new w.Event("pagehide"));

  assert.equal(read(w).snapshot.conditions[0].name, "途中の入力");
});
