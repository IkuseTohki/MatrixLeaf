"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp, setModel, generate, plain, rule } = require("./helpers/app");

const pairsOf = (rows) => {
  const set = new Set();

  for (const r of rows) {
    for (let i = 0; i < r.length; i++) {
      if (r[i] === "-") continue;
      for (let j = i + 1; j < r.length; j++) {
        if (r[j] !== "-") set.add(`${i}|${r[i]}|${j}|${r[j]}`);
      }
    }
  }

  return set;
};

const conditions = [
  { name: "A", values: ["a1", "a2", "a3"] },
  { name: "B", values: ["b1", "b2", "b3"] },
  { name: "C", values: ["c1", "c2"] },
  { name: "D", type: "number", values: ["0", "1", "2", "3"] },
];

test("組めるペアをすべて網羅し、全組合せより少ない件数になる", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, { conditions });
  generate(w, "pairwise");

  const rows = plain(w.results.pairwise.rows);
  const all = plain(
    w.applyRules(
      w.getConditions(),
      w.cartesianProduct(w.getConditions().values),
    ),
  );
  const needed = pairsOf(all);
  const got = pairsOf(rows);

  assert.ok(rows.length < all.length, `${rows.length} < ${all.length}`);
  assert.equal(
    [...needed].every((k) => got.has(k)),
    true,
  );
});

test("制約で組めないペアがあっても停止し、組めるペアは網羅する", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const ids = setModel(w, { conditions });

  w.loadRules([
    rule(
      [
        { conditionId: ids[0], operator: "=", value: "a1" },
        { conditionId: ids[2], operator: "=", value: "c2" },
      ],
      [{ conditionId: null, action: "EXCLUDE", value: "" }],
    ),
  ]);
  generate(w, "pairwise");

  const rows = plain(w.results.pairwise.rows);
  const all = plain(
    w.applyRules(
      w.getConditions(),
      w.cartesianProduct(w.getConditions().values),
    ),
  );
  const got = pairsOf(rows);

  assert.equal(
    got.has("0|a1|2|c2"),
    false,
    "除外された組合せのペアは含まれない",
  );
  assert.equal(
    [...pairsOf(all)].every((k) => got.has(k)),
    true,
  );
});

test("D.C.(-)の列があっても、D.C. 以外のペアは網羅される", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const ids = setModel(w, { conditions });

  w.loadRules([
    rule(
      [{ conditionId: ids[0], operator: "=", value: "a1" }],
      [{ conditionId: ids[1], action: "DC", value: "" }],
    ),
  ]);
  generate(w, "pairwise");

  const rows = plain(w.results.pairwise.rows);
  const all = plain(
    w.applyRules(
      w.getConditions(),
      w.cartesianProduct(w.getConditions().values),
    ),
  );

  assert.equal(
    [...pairsOf(all)].every((k) => pairsOf(rows).has(k)),
    true,
  );
});

test("条件が1つのときは警告して中止する", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, { conditions: [{ name: "A", values: ["a1", "a2"] }] });
  generate(w, "pairwise");

  assert.equal(w.alerts.length, 1);
  assert.equal(w.results.pairwise, null);
});
