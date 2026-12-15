"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  loadApp,
  $,
  fire,
  sleep,
  setModel,
  generate,
  rule,
} = require("./helpers/app");

const conditions = [
  { name: "A", values: ["a1", "a2", "a3"] },
  { name: "B", values: ["b1", "b2", "b3"] },
];

const stale = (w) => !$(w, "staleBadge").hidden;
const isEmptyView = (w) => !!w.document.querySelector("#result .empty");
const rowCount = (w) => w.document.querySelectorAll("#result tr").length - 1;

async function setup() {
  const w = await loadApp();

  setModel(w, { conditions });
  w.Object.defineProperty(w.navigator, "clipboard", {
    value: { writeText: async (text) => (w.clip = text) },
  });

  return w;
}

test("結果は方式ごとに保持し、切り替えると表示も一致する(未生成は初期表示)", async (t) => {
  const w = await setup();
  t.after(() => w.close());

  assert.equal(isEmptyView(w), true);

  generate(w, "full");
  assert.equal(rowCount(w), 9);

  w.document.querySelector('[data-mode="pairwise"]').click();
  assert.equal(isEmptyView(w), true, "未生成の方式は初期表示に戻る");
  assert.equal($(w, "resultCount").textContent, "未生成");
  assert.equal($(w, "genTime").hidden, true);

  $(w, "full").click();
  assert.equal(rowCount(w), w.results.pairwise.rows.length);

  w.document.querySelector('[data-mode="full"]').click();
  assert.equal(rowCount(w), 9, "元の方式に戻すと、その結果が表示される");
});

test("コピーは表示中の方式の結果が対象。未生成なら警告する", async (t) => {
  const w = await setup();
  t.after(() => w.close());

  generate(w, "full");
  await w.copyTSV();
  assert.equal(w.clip.trim().split("\n").length - 1, 9);

  w.document.querySelector('[data-mode="pairwise"]').click();
  w.alerts.length = 0;
  await w.copyTSV();
  assert.equal(w.alerts.length, 1, "未生成の方式では何もコピーしない");

  $(w, "full").click();
  await w.copyTSV();
  assert.equal(
    w.clip.trim().split("\n").length - 1,
    w.results.pairwise.rows.length,
  );
});

test("変更の検知: 生成後に条件が変わると『要再生成』、元に戻すと消える", async (t) => {
  const w = await setup();
  t.after(() => w.close());

  assert.equal(stale(w), false, "未生成では表示しない");
  generate(w, "full");
  assert.equal(stale(w), false);

  const values = w.document.querySelector(".cond-values");

  values.value = "a1,a2";
  fire(w, values);
  assert.equal(stale(w), true);
  assert.equal($(w, "full").classList.contains("attn"), true);

  values.value = "a1,a2,a3";
  fire(w, values);
  assert.equal(stale(w), false, "生成時点の内容に戻ると、バッジも消える");
});

test("変更の検知: ルール名・メモは影響せず、有効/無効の切替は影響する。方式ごとに独立", async (t) => {
  const w = await setup();
  t.after(() => w.close());
  const r = rule(
    [{ conditionId: "t0", operator: "=", value: "a1" }],
    [{ conditionId: "t1", action: "DC", value: "" }],
  );

  w.loadRules([r]);
  generate(w, "full");

  w.loadRules([{ ...r, name: "改名", memo: "メモ" }]);
  assert.equal(stale(w), false, "名前とメモは結果に影響しない");

  w.loadRules([{ ...r, enabled: false }]);
  assert.equal(stale(w), true);

  w.document.querySelector('[data-mode="pairwise"]').click();
  assert.equal(stale(w), false, "未生成の方式にはバッジを出さない");

  $(w, "full").click();
  w.document.querySelector('[data-mode="full"]').click();
  assert.equal(stale(w), true, "再生成していない方式は古いまま");
});

test("整合性のヘッダ表示は状態がひとつ(古くなったら『要再チェック』のみ)", async (t) => {
  const w = await setup();
  t.after(() => w.close());
  const chip = $(w, "lintChip");

  assert.equal(chip.textContent, "整合性 未チェック");

  $(w, "runChecks").click();
  assert.equal(chip.textContent, "整合性 OK");
  assert.equal(chip.classList.contains("ok"), true);

  const values = w.document.querySelector(".cond-values");

  values.value += ",a4";
  fire(w, values);
  assert.equal(chip.textContent, "整合性 要再チェック");
  assert.equal(chip.classList.contains("warn"), true);
  assert.equal($(w, "consistencyStale").hidden, false);
  assert.equal($(w, "boundaryStale").hidden, false);

  $(w, "runChecks").click();
  assert.equal(chip.textContent, "整合性 OK");
  assert.equal($(w, "consistencyStale").hidden, true);
});

test("境界値の変更は、境界値チェックだけを古くする(結果・整合性には影響しない)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, {
    conditions: [{ name: "N", type: "number", values: ["0", "1"] }],
    boundaries: [{ conditionId: "t0", min: 0, max: 9 }],
  });
  generate(w, "full");
  $(w, "runChecks").click();

  const min = w.document.querySelector(".boundary-min");

  min.value = "5";
  fire(w, min);
  await sleep(10);

  assert.equal($(w, "boundaryStale").hidden, false);
  assert.equal($(w, "consistencyStale").hidden, true);
  assert.equal(stale(w), false);
});
