"use strict";

// D.C.(どちらでもよい)の内部表現は、ユーザーが入力できない値(DC_MARK)。値「-」と区別される

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  loadApp,
  $,
  setModel,
  generate,
  plain,
  rule,
} = require("./helpers/app");

const conditions = [
  { name: "A", values: ["a1", "-"] },
  { name: "B", values: ["b1", "b2"] },
];
const cells = (w) =>
  [...w.document.querySelectorAll("#result tr:not(:first-child)")].map((tr) =>
    [...tr.children].slice(1).map((td) => ({
      text: td.textContent,
      dc: td.classList.contains("dc"),
      fix: td.classList.contains("fix"),
    })),
  );

test("D.C. の内部表現は、「-」と異なる、入力できない値", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());

  assert.notEqual(w.DC_MARK, "-");
  assert.match(
    w.DC_MARK,
    /[\u0000-\u001F]/,
    "制御文字を含むので、入力欄に入力できない(入力すると警告される)",
  );
  assert.equal(w.displayValue(w.DC_MARK), "-");
  assert.equal(w.displayValue("-"), "-");
});

test("値「-」は普通の値として、全組合せにもペアワイズにも生成される", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  setModel(w, { conditions });

  generate(w, "full");
  assert.equal(
    plain(w.results.full.rows).filter((r) => r[0] === "-").length,
    2,
  );

  generate(w, "pairwise");
  const rows = plain(w.results.pairwise.rows);

  for (const b of ["b1", "b2"]) {
    assert.ok(
      rows.some((r) => r[0] === "-" && r[1] === b),
      `(-, ${b}) のケースがある`,
    );
  }
  assert.ok(
    cells(w)
      .flat()
      .every((c) => !c.dc),
    "D.C. ではないので、D.C. の見た目にならない",
  );
});

test("D.C. のセルと、値「-」のセルは、同じ「-」表示でも見た目で区別できる", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const ids = setModel(w, { conditions });

  w.loadRules([
    rule(
      [{ conditionId: ids[0], operator: "=", value: "a1" }],
      [{ conditionId: ids[1], action: "DC", value: "" }],
    ),
  ]);
  generate(w, "full");

  const rows = cells(w);

  // a1 の行: B が D.C.(-、D.C. の見た目)
  const a1 = rows.find((r) => r[0].text === "a1");

  assert.deepEqual(a1[1], { text: "-", dc: true, fix: false });
  // 値「-」の行: A は「-」だが、D.C. の見た目ではない
  const dash = rows.find((r) => r[0].text === "-");

  assert.deepEqual(dash[0], { text: "-", dc: false, fix: false });
});

test("FIX で値「-」を固定しても、FIX として扱われる(D.C. にならない)", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const ids = setModel(w, {
    conditions: [
      { name: "A", values: ["a1", "a2"] },
      { name: "B", values: ["-", "y"] },
    ],
  });

  w.loadRules([
    rule(
      [{ conditionId: ids[0], operator: "=", value: "a1" }],
      [{ conditionId: ids[1], action: "FIX", value: "-" }],
    ),
  ]);
  generate(w, "full");

  const a1 = cells(w).find((r) => r[0].text === "a1");

  assert.deepEqual(a1[1], { text: "-", dc: false, fix: true });
});

test("TSV: D.C. も値「-」も「-」と出力し、内部の印は出さない", async (t) => {
  const w = await loadApp();
  t.after(() => w.close());
  const ids = setModel(w, { conditions });

  w.loadRules([
    rule(
      [{ conditionId: ids[0], operator: "=", value: "a1" }],
      [{ conditionId: ids[1], action: "DC", value: "" }],
    ),
  ]);
  generate(w, "full");

  const tsv = w.results.full.tsv;

  assert.equal(tsv.includes("\u0000"), false);
  assert.deepEqual(
    tsv
      .trim()
      .split("\n")
      .map((l) => l.split("\t").slice(1)),
    [
      ["A", "B"],
      ["a1", "-"],
      ["-", "b1"],
      ["-", "b2"],
    ],
  );
});

test("ペアワイズ: D.C. を含むペアは網羅の対象外だが、値「-」のペアは対象", async (t) => {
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

  assert.ok(
    rows.some((r) => r[0] === "a1" && r[1] === w.DC_MARK),
    "a1 の行(B は D.C.)",
  );
  assert.ok(rows.some((r) => r[0] === "-" && r[1] === "b1"));
  assert.ok(rows.some((r) => r[0] === "-" && r[1] === "b2"));
});
