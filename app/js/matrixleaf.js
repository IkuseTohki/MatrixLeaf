const JSON_VERSION = 2;

// D.C.(どちらでもよい)の内部表現。ユーザーが入力できない値(制御文字を含む)にして、
// 値「-」など、ユーザーの入力と衝突しないようにする。画面・コピーでは「-」と表示する
const DC_MARK = "\u0000D.C.";
const isDc = (v) => v === DC_MARK;
const displayValue = (v) => (isDc(v) ? "-" : v);

function cartesianProduct(arrays) {
  return arrays.reduce(
    (acc, current) => acc.flatMap((a) => current.map((c) => [...a, c])),
    [[]],
  );
}

function evaluateCondition(actualValue, operator, expectedValue) {
  switch (operator) {
    case "=":
    case "!=": {
      const expected = expectedValue.split("|").map((v) => v.trim());
      const hit = expected.includes(actualValue);

      return operator === "=" ? hit : !hit;
    }

    case ">":
      return Number(actualValue) > Number(expectedValue);

    case ">=":
      return Number(actualValue) >= Number(expectedValue);

    case "<":
      return Number(actualValue) < Number(expectedValue);

    case "<=":
      return Number(actualValue) <= Number(expectedValue);

    default:
      return false;
  }
}

function ruleMatches(rule, ids, row) {
  return rule.ifs.every((cond) => {
    const index = ids.indexOf(cond.conditionId);

    return (
      index >= 0 && evaluateCondition(row[index], cond.operator, cond.value)
    );
  });
}

// 各ルールのIFは「元の行」に対して判定する(ルールの並び順に結果が依存しない)
function applyRules(data, rows) {
  const rules = getRules().filter((r) => r.enabled !== false);

  return rows.flatMap((original) => {
    const row = [...original];
    const fixed = new Set();
    let excluded = false;

    rules.forEach((rule) => {
      if (!ruleMatches(rule, data.ids, original)) {
        return;
      }

      rule.thens.forEach((action) => {
        if (action.action === "EXCLUDE") {
          excluded = true;
          return;
        }

        const index = data.ids.indexOf(action.conditionId);

        if (index >= 0) {
          row[index] = action.action === "FIX" ? action.value : DC_MARK;

          if (action.action === "FIX") fixed.add(index);
          else fixed.delete(index);
        }
      });
    });

    row.fixed = fixed;

    return excluded ? [] : [row];
  });
}

function removeDuplicateRows(rows) {
  const map = new Map();

  rows.forEach((row) => map.set(JSON.stringify(row), row));

  return Array.from(map.values());
}

// 方式ごとの生成結果(切り替えると、その方式の結果を表示する)
const results = { full: null, pairwise: null };

// 結果に影響する内容のスナップショット(条件 + 制約。ルール名・メモは影響しない)
function conditionsSnapshot() {
  return JSON.stringify(getConditions());
}

function resultSnapshot() {
  const rules = getRules().map((r) => ({
    e: r.enabled !== false,
    i: r.ifs,
    t: r.thens,
  }));

  return conditionsSnapshot() + "\n" + JSON.stringify(rules);
}

// 整合性チェックの結果に影響する内容(結果に加えて、入力途中のカードも含む)
function consistencySnapshot() {
  return resultSnapshot() + "\n" + JSON.stringify(getConditionsRaw());
}

function boundarySnapshot() {
  return conditionsSnapshot() + "\n" + JSON.stringify(getBoundaries());
}

function buildTsv(headers, rows) {
  // タブ・改行はTSVを壊すので空白に置換
  const clean = (v) => String(v).replace(/[\t\r\n]+/g, " ");

  return (
    [["No", ...headers], ...rows.map((r, i) => [i + 1, ...r.map(displayValue)])]
      .map((r) => r.map(clean).join("\t"))
      .join("\n") + "\n"
  );
}

// 生成結果を、選択中の方式の結果として保存して表示
function render(headers, rows) {
  const now = new Date();

  results[generateMode] = {
    headers,
    rows,
    tsv: buildTsv(headers, rows),
    total: estimateCombinations(getConditions()),
    types: getConditions().types,
    time:
      String(now.getHours()).padStart(2, "0") +
      ":" +
      String(now.getMinutes()).padStart(2, "0"),
    snapshot: resultSnapshot(),
  };

  showResult();
}

// 選択中の方式の結果を表示(未生成なら初期状態と同じ表示)
function showResult() {
  const r = results[generateMode];
  const $ = (id) => document.getElementById(id);

  if (!r) {
    const empty = document.createElement("div");

    empty.className = "empty";
    empty.textContent = "「生成」を押すと結果が表示されます";

    $("result").replaceChildren(empty);
    $("resultCount").textContent = "未生成";
    $("genTime").hidden = true;
    refreshStatus();
    return;
  }

  const table = document.createElement("table");

  const addRow = (cells, tag, classes = []) => {
    const tr = document.createElement("tr");

    cells.forEach((text, k) => {
      const cell = document.createElement(tag);

      cell.textContent = text;
      if (classes[k]) cell.className = classes[k];
      tr.appendChild(cell);
    });

    table.appendChild(tr);
  };

  // 数値型の条件の列(と No 列)は右寄せにする
  const numCol = [
    "num",
    ...(r.types ?? []).map((t) => (t === "number" ? "num" : "")),
  ];
  const withNum = (classes) =>
    classes.map((c, k) => [c, numCol[k]].filter(Boolean).join(" "));

  addRow(["No", ...r.headers], "th", withNum(["", ...r.headers.map(() => "")]));
  r.rows.forEach((row, i) =>
    addRow(
      [i + 1, ...row.map(displayValue)],
      "td",
      withNum([
        "",
        ...row.map((v, k) => (row.fixed?.has(k) ? "fix" : isDc(v) ? "dc" : "")),
      ]),
    ),
  );

  $("result").replaceChildren(table);
  $("resultCount").textContent =
    r.rows.length.toLocaleString() + " / " + r.total.toLocaleString() + " 件";
  $("genTime").textContent = r.time + " 生成";
  $("genTime").hidden = false;
  refreshStatus();
}

// 新規作成: 条件・境界値・制約条件を空にする(履歴に残るので Ctrl+Z で戻せる)
function newProject() {
  loadConditionsRaw([]);
  loadBoundaries([]);
  loadRules([]);
  resetResults();
  resetChecks();
  recordHistory("新規作成");
  toast("新規作成しました(元に戻すで復元できます)");
}

// 新しいプロジェクトの読込時など: 結果をすべて破棄
function resetResults() {
  results.full = null;
  results.pairwise = null;
  showResult();
}

let generateMode = "full";

// 組合せ数が多い場合の確認(続行してよければ true)
function confirmSize(data) {
  const estimate = estimateCombinations(data);

  if (estimate > LIMIT_MAX) {
    alert(
      `全組合せが ${estimate.toLocaleString()} 件となり、生成できません。\n条件や値の数を減らしてください。`,
    );
    return false;
  }

  return (
    estimate <= LIMIT_WARN ||
    confirm(
      `全組合せ(制約適用前)が ${estimate.toLocaleString()} 件です。\n処理に時間がかかる場合があります。生成しますか?`,
    )
  );
}

function generateFull(data) {
  let rows = cartesianProduct(data.values);

  rows = applyRules(data, rows);
  rows = removeDuplicateRows(rows);

  render(data.headers, rows);
}

// 「生成」ボタン: 選択中の方式で生成
function generate() {
  const data = getConditions();

  if (data.ids.length === 0) {
    alert("条件を入力してください");
    return;
  }

  if (!confirmSize(data)) {
    return;
  }

  if (generateMode === "pairwise") {
    generatePairwise(data);
  } else {
    generateFull(data);
  }
}

async function copyTSV() {
  const current = results[generateMode];

  if (!current) {
    alert("表示中の方式の結果がありません。先に生成してください");
    return;
  }

  try {
    await navigator.clipboard.writeText(current.tsv);

    const stale = current.snapshot !== resultSnapshot();

    toast(
      stale
        ? "コピーしました(条件・制約の変更後は未再生成の結果です)"
        : "コピーしました",
    );
  } catch (error) {
    console.error(error);
    alert("コピーに失敗しました(ブラウザの権限・HTTPS接続を確認してください)");
  }
}

function saveJson() {
  const data = getConditions();

  const json = {
    application: "MatrixLeaf",
    version: JSON_VERSION,
    exportedAt: new Date().toISOString(),
    conditions: data.ids.map((id, i) => ({
      id,
      name: data.headers[i],
      type: data.types[i],
      values: data.values[i],
    })),
    boundaries: getBoundaries(),
    rules: getRules(),
  };

  const blob = new Blob([JSON.stringify(json, null, 2)], {
    type: "application/json",
  });

  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");

  const link = document.createElement("a");

  link.href = URL.createObjectURL(blob);
  link.download = `MatrixLeaf_${yyyy}${mm}${dd}.json`;
  link.click();

  URL.revokeObjectURL(link.href);
}

// version 1(条件名で参照)→ version 2(ID参照)への変換
function migrateV1(json) {
  const conditions = json.conditions.map((c) => ({ ...c, id: uid() }));
  const idByName = new Map(conditions.map((c) => [c.name, c.id]));

  const boundaries = (json.boundaries || []).map((b) => ({
    conditionId: idByName.get(b.name) ?? null,
    min: b.min,
    max: b.max,
  }));

  const rules = (json.rules || []).map((r) => ({
    ifs: r.ifs.map((i) => ({
      conditionId: idByName.get(i.condition) ?? null,
      operator: i.operator,
      value: i.value,
    })),
    thens: r.thens.map((t) => ({
      conditionId:
        t.action === "EXCLUDE" ? null : (idByName.get(t.condition) ?? null),
      action: t.action,
      value: t.value ?? "",
    })),
  }));

  return { conditions, boundaries, rules };
}

function loadJson() {
  const input = document.createElement("input");

  input.type = "file";
  input.accept = ".json";

  input.onchange = (event) => {
    const file = event.target.files[0];

    if (!file) {
      return;
    }

    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const json = JSON.parse(e.target.result);

        if (json.application !== "MatrixLeaf") {
          alert("MatrixLeaf形式のJSONではありません");
          return;
        }

        if (!Array.isArray(json.conditions)) {
          alert("conditionsが存在しません");
          return;
        }

        const version = json.version ?? 1;

        if (version > JSON_VERSION) {
          alert("新しいバージョンのJSONのため読み込めません");
          return;
        }

        const problems = validateImport(json);

        if (problems.length) {
          const shown = problems.slice(0, 5).map((p) => `・${p}`);
          const rest =
            problems.length > 5 ? [`…ほか ${problems.length - 5} 件`] : [];

          alert(
            [
              "JSON を読み込めませんでした(現在の内容は変わっていません)",
              ...shown,
              ...rest,
            ].join("\n"),
          );
          return;
        }

        const data = version < 2 ? migrateV1(json) : json;

        loadConditions(data.conditions);
        loadBoundaries(data.boundaries || []);
        loadRules(data.rules || []);
        resetResults();
        resetChecks();
        recordHistory("JSON読込");

        alert("読込完了");
      } catch (error) {
        console.error(error);
        alert("JSONの読込に失敗しました");
      }
    };

    reader.readAsText(file);
  };

  input.click();
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("full").addEventListener("click", generate);

  document.querySelectorAll(".seg [data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      generateMode = btn.dataset.mode;

      document.querySelectorAll(".seg [data-mode]").forEach((b) => {
        b.classList.toggle("on", b === btn);
        b.setAttribute("aria-pressed", String(b === btn));
      });

      showResult();
    });
  });
  document.getElementById("copy").addEventListener("click", copyTSV);
  document.getElementById("saveJson").addEventListener("click", saveJson);
  document.getElementById("newProject").addEventListener("click", newProject);
  document.getElementById("loadJson").addEventListener("click", loadJson);
});
