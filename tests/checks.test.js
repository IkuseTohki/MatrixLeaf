"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp, $, setModel, plain, rule } = require("./helpers/app");

const conditions = [
  { name: "A", values: ["a1", "a2"] },
  { name: "B", values: ["b1", "b2"] },
];
const ifA1 = [{ conditionId: "t0", operator: "=", value: "a1" }];
const fix = (value) => [{ conditionId: "t1", action: "FIX", value }];
const messages = (w) =>
  plain(w.checkConsistency()).map((i) => `${i.level}:${i.text}`);

test("整合性チェック: 問題がなければ ok", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, { conditions, rules: [rule(ifA1, fix("b2"))] });

  assert.deepEqual(plain(w.checkConsistency()), [
    { level: "ok", text: "問題は見つかりませんでした" },
  ]);
});

test("整合性チェック: 同じ行に別の指定をするルール同士の矛盾を error にする", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, {
    conditions,
    rules: [rule(ifA1, fix("b1")), rule(ifA1, fix("b2"))],
  });

  assert.ok(
    messages(w).some((m) => m.startsWith("error:") && m.includes("矛盾")),
  );
});

test("整合性チェック: 該当なしのルール・値一覧にない値・重複ルールを warn にする", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const dead = rule(
    [{ conditionId: "t0", operator: "=", value: "zzz" }],
    fix("b1"),
  );

  setModel(w, { conditions, rules: [dead, dead] });
  const out = messages(w).join("\n");

  assert.match(out, /warn:.*どの組合せにも該当しません/);
  assert.match(out, /warn:.*「zzz」が「A」の値一覧にありません/);
  assert.match(out, /warn:.*同じ内容です/);
});

test("整合性チェック: 参照切れ・全件除外・無効ルールの扱い", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  setModel(w, {
    conditions,
    rules: [
      rule([{ conditionId: "gone", operator: "=", value: "x" }], fix("b1")),
    ],
  });
  assert.ok(
    messages(w).some(
      (m) => m.startsWith("error:") && m.includes("存在しない条件"),
    ),
  );

  const all = rule(
    [{ conditionId: "t0", operator: "=", value: "a1|a2" }],
    [{ conditionId: null, action: "EXCLUDE", value: "" }],
  );

  setModel(w, { conditions, rules: [all] });
  assert.ok(messages(w).some((m) => m.includes("すべての組合せが除外")));

  setModel(w, { conditions, rules: [{ ...all, enabled: false }] });
  assert.ok(
    !messages(w).some((m) => m.includes("すべての組合せが除外")),
    "無効なルールは検査しない",
  );
});

test("境界値チェック: 不足・未入力・重複・最小>最大 を報告する", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const text = () => $(w, "boundaryResult").textContent;
  const model = (boundaries, values = ["0", "1", "500"]) =>
    setModel(w, {
      conditions: [{ name: "N", type: "number", values }],
      boundaries,
    });

  model([{ conditionId: "t0", min: 0, max: 10 }]);
  w.boundaryCheck();
  assert.match(text(), /不足: .*9/);

  model(
    [{ conditionId: "t0", min: 0, max: 10 }],
    ["-1", "0", "1", "9", "10", "11"],
  );
  w.boundaryCheck();
  assert.match(text(), /境界値網羅/);

  model([]);
  w.boundaryCheck();
  assert.match(text(), /境界値の定義がありません/);

  model([{ conditionId: "t0", min: null, max: 5 }]);
  w.boundaryCheck();
  assert.match(text(), /最小・最大を入力/);

  model([{ conditionId: "t0", min: 9, max: 1 }]);
  w.boundaryCheck();
  assert.match(text(), /最小が最大より大きく/);

  model([
    { conditionId: "t0", min: 0, max: 1 },
    { conditionId: "t0", min: 0, max: 2 },
  ]);
  w.boundaryCheck();
  assert.match(text(), /重複/);
});
