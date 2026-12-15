"use strict";

// 古いブラウザ(Chrome/Edge 98 未満など)で動かない機能に依存していないことを確認する

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp, setModel, rule } = require("./helpers/app");

test("structuredClone が無い環境でも、制約ルールの取得・複製が動く", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  assert.equal(
    typeof w.structuredClone,
    "undefined",
    "テスト環境に structuredClone が無いこと",
  );

  setModel(w, {
    conditions: [
      { name: "A", values: ["a1"] },
      { name: "B", values: ["b1"] },
    ],
    rules: [
      rule(
        [{ conditionId: "t0", operator: "=", value: "a1" }],
        [{ conditionId: "t1", action: "DC", value: "" }],
      ),
    ],
  });

  const copy = w.getRules();

  copy[0].name = "改変";
  assert.equal(
    w.getRules()[0].name,
    "",
    "getRules() は複製を返す(外から書き換えられない)",
  );

  w.document.querySelector('[data-action="dup"]').click();
  assert.equal(w.getRules().length, 2);
  assert.equal(w.getRules()[1].name, "(コピー)");
});
