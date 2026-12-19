"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp, setModel, plain, rule } = require("./helpers/app");

test("evaluateCondition: = と != は | を OR として扱う", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  assert.equal(w.evaluateCondition("b", "=", "a|b"), true);
  assert.equal(w.evaluateCondition("c", "=", "a|b"), false);
  assert.equal(w.evaluateCondition("c", "!=", "a|b"), true);
  assert.equal(w.evaluateCondition("b", "!=", "a|b"), false);
});

test("evaluateCondition: 数値の比較演算子", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  assert.equal(w.evaluateCondition("5", ">", "3"), true);
  assert.equal(w.evaluateCondition("3", ">=", "3"), true);
  assert.equal(w.evaluateCondition("3", "<", "3"), false);
  assert.equal(w.evaluateCondition("3", "<=", "3"), true);
  assert.equal(
    w.evaluateCondition("abc", ">", "3"),
    false,
    "非数値は常に false",
  );
});

test("applyRules: D.C. / FIX / EXCLUDE と、無効なルールのスキップ", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, {
    conditions: [
      { name: "A", values: ["a1", "a2"] },
      { name: "B", values: ["b1", "b2"] },
    ],
  });
  const data = w.getConditions();
  const rows = () => w.cartesianProduct(data.values);
  const apply = (rules) => {
    w.loadRules(rules);
    return plain(w.removeDuplicateRows(w.applyRules(data, rows())));
  };
  const ifA1 = [{ conditionId: "t0", operator: "=", value: "a1" }];

  assert.deepEqual(
    apply([rule(ifA1, [{ conditionId: "t1", action: "DC", value: "" }])]),
    [
      ["a1", w.DC_MARK],
      ["a2", "b1"],
      ["a2", "b2"],
    ],
  );
  assert.deepEqual(
    apply([rule(ifA1, [{ conditionId: "t1", action: "FIX", value: "b2" }])]),
    [
      ["a1", "b2"],
      ["a2", "b1"],
      ["a2", "b2"],
    ],
  );
  assert.deepEqual(
    apply([rule(ifA1, [{ conditionId: null, action: "EXCLUDE", value: "" }])]),
    [
      ["a2", "b1"],
      ["a2", "b2"],
    ],
  );
  assert.equal(
    apply([
      rule(ifA1, [{ conditionId: null, action: "EXCLUDE", value: "" }], {
        enabled: false,
      }),
    ]).length,
    4,
    "無効なルールは適用されない",
  );
});

test("applyRules: IF は元の行に対して判定する(ルールの並び順に依存しない)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, {
    conditions: [
      { name: "A", values: ["a1", "a2"] },
      { name: "B", values: ["b1", "b2"] },
    ],
  });
  w.loadRules([
    rule(
      [{ conditionId: "t0", operator: "=", value: "a1" }],
      [{ conditionId: "t1", action: "FIX", value: "b2" }],
    ),
    rule(
      [{ conditionId: "t1", operator: "=", value: "b2" }],
      [{ conditionId: "t0", action: "DC", value: "" }],
    ),
  ]);
  const data = w.getConditions();
  const out = plain(w.applyRules(data, [["a1", "b1"]]));

  // 1つ目のルールで B が b2 に変わっても、2つ目の IF(B=b2)は元の b1 で判定される
  assert.deepEqual(out, [["a1", "b2"]]);
});

test("validateRule: 数値演算子に | や非数値は指定できない", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const then = [{ conditionId: "t1", action: "DC", value: "" }];
  const mk = (operator, value) =>
    rule([{ conditionId: "t0", operator, value }], then);

  assert.equal(w.validateRule(mk(">", "1|2")) !== null, true);
  assert.equal(w.validateRule(mk(">", "abc")) !== null, true);
  assert.equal(w.validateRule(mk(">", "10")), null);
  assert.equal(w.validateRule(mk("=", "a|b")), null);
  assert.equal(w.validateRule(mk("=", "")) !== null, true, "値が空");
});

test("migrateV1: 条件名の参照が ID 参照に変換される", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const out = plain(
    w.migrateV1({
      conditions: [
        { name: "A", type: "list", values: ["x"] },
        { name: "N", type: "number", values: ["1"] },
      ],
      boundaries: [{ name: "N", min: 0, max: 9 }],
      rules: [
        {
          ifs: [{ condition: "A", operator: "=", value: "x" }],
          thens: [{ condition: "N", action: "DC" }],
        },
      ],
    }),
  );
  const idA = out.conditions[0].id;
  const idN = out.conditions[1].id;

  assert.notEqual(idA, idN);
  assert.equal(out.rules[0].ifs[0].conditionId, idA);
  assert.equal(out.rules[0].thens[0].conditionId, idN);
  assert.deepEqual(out.boundaries, [{ conditionId: idN, min: 0, max: 9 }]);
});
