// 件数見積・該当件数・整合性チェック
// ルールの判定は matrixleaf.js の ruleMatches() を共用する(判定ロジックの一本化)

const LIMIT_WARN = 100000; // 生成前に確認する件数
const LIMIT_MAX = 1000000; // 生成を拒否する件数
const PREVIEW_LIMIT = 200000; // ルール編集中の件数表示の上限
const CHECK_LIMIT = 200000; // 整合性チェックの動作検査の上限

function estimateCombinations(data) {
  if (data.values.length === 0) return 0;

  return data.values.reduce((acc, v) => acc * v.length, 1);
}

// 組合せを1件ずつ走査(配列を作らないのでメモリを消費しない)
// cb に渡す row は使い回すため、保持する場合はコピーすること
function forEachCombination(values, cb) {
  if (values.length === 0) return;

  const idx = new Array(values.length).fill(0);
  const row = values.map((v) => v[0]);

  while (true) {
    cb(row);

    let p = values.length - 1;

    while (p >= 0) {
      idx[p]++;

      if (idx[p] < values[p].length) {
        row[p] = values[p][idx[p]];
        break;
      }

      idx[p] = 0;
      row[p] = values[p][0];
      p--;
    }

    if (p < 0) return;
  }
}

// ルールのIFに該当する組合せ数。多すぎる場合は null
function countRuleMatches(rule) {
  const data = getConditions();
  const total = estimateCombinations(data);

  if (total === 0 || total > PREVIEW_LIMIT) return null;

  let matched = 0;

  forEachCombination(data.values, (row) => {
    if (ruleMatches(rule, data.ids, row)) matched++;
  });

  return { matched, total };
}

/* ---------- 件数見積の表示 ---------- */

function updateEstimate() {
  const el = document.getElementById("estimate");
  const n = estimateCombinations(getConditions());

  el.textContent = `${n.toLocaleString()} 件`;
  el.classList.toggle("warn", n > LIMIT_WARN);
}

/* ---------- 整合性チェック ---------- */

function checkConsistency() {
  const data = getConditions();
  const allRules = getRules();
  const issues = [];
  const push = (level, text) => issues.push({ level, text });
  const seen = new Map();

  // 条件の入力(カードの警告と同じ検査)
  validateConditions(getConditionsRaw()).forEach((c) =>
    push(
      c.level,
      `${c.name ? `条件「${c.name}」` : `条件 ${c.index + 1} 番目`}: ${c.text}`,
    ),
  );

  allRules.forEach((r, i) => {
    const L = ruleLabel(r, i);

    const refs = [
      ...r.ifs.map((x) => x.conditionId),
      ...r.thens
        .filter((t) => t.action !== "EXCLUDE")
        .map((t) => t.conditionId),
    ];

    if (refs.some((id) => !data.ids.includes(id))) {
      push("error", `${L}: 存在しない条件を参照しています`);
    }

    r.ifs.forEach((c) => {
      const k = data.ids.indexOf(c.conditionId);

      if (
        k < 0 ||
        data.types[k] !== "list" ||
        !["=", "!="].includes(c.operator)
      ) {
        return;
      }

      c.value
        .split("|")
        .map((v) => v.trim())
        .filter((v) => v && !data.values[k].includes(v))
        .forEach((v) =>
          push(
            "warn",
            `${L}: IFの値「${v}」が「${data.headers[k]}」の値一覧にありません`,
          ),
        );
    });

    r.thens.forEach((t) => {
      if (t.action !== "FIX") return;

      const k = data.ids.indexOf(t.conditionId);

      if (k >= 0 && !data.values[k].includes(t.value)) {
        push(
          "warn",
          `${L}: FIXの値「${t.value}」が「${data.headers[k]}」の値一覧にありません`,
        );
      }
    });

    const targets = r.thens
      .filter((t) => t.action !== "EXCLUDE")
      .map((t) => t.conditionId);

    if (new Set(targets).size !== targets.length) {
      push("warn", `${L}: 同じ条件に対するTHENが複数あります`);
    }

    const key = JSON.stringify([r.ifs, r.thens]);

    if (seen.has(key)) {
      push("warn", `${L}: ${seen.get(key)} と同じ内容です`);
    } else {
      seen.set(key, L);
    }
  });

  // 動作ベースの検査(該当なし・矛盾・全件除外)
  const active = allRules
    .map((r, i) => ({ r, i }))
    .filter((x) => x.r.enabled !== false);
  const total = estimateCombinations(data);

  if (active.length && total > 0) {
    if (total > CHECK_LIMIT) {
      push(
        "info",
        `組合せが ${total.toLocaleString()} 件と多いため、「該当なし」「矛盾」の検査は省略しました`,
      );
    } else {
      const hits = new Array(allRules.length).fill(0);
      const conflicts = new Map();
      let remaining = 0;

      forEachCombination(data.values, (row) => {
        const matched = active.filter((x) => ruleMatches(x.r, data.ids, row));

        matched.forEach((x) => hits[x.i]++);

        const excluded = matched.some((x) =>
          x.r.thens.some((t) => t.action === "EXCLUDE"),
        );

        if (!excluded) remaining++;
        if (excluded || matched.length < 1) return;

        const byTarget = new Map();

        matched.forEach((x) =>
          x.r.thens.forEach((t) => {
            if (t.action === "EXCLUDE") return;

            const outcome = t.action === "FIX" ? "FIX:" + t.value : "D.C.";

            if (!byTarget.has(t.conditionId)) byTarget.set(t.conditionId, []);
            byTarget.get(t.conditionId).push({ i: x.i, outcome });
          }),
        );

        byTarget.forEach((list, cid) => {
          if (new Set(list.map((e) => e.outcome)).size < 2) return;

          const involved = [...new Set(list.map((e) => e.i))];
          const k = cid + ":" + involved.join(",");

          if (!conflicts.has(k)) {
            conflicts.set(k, { cid, involved, sample: [...row] });
          }
        });
      });

      active.forEach((x) => {
        if (hits[x.i] === 0) {
          push(
            "warn",
            `${ruleLabel(x.r, x.i)}: どの組合せにも該当しません(効果のないルール)`,
          );
        }
      });

      conflicts.forEach((c) => {
        const names = c.involved
          .map((i) => ruleLabel(allRules[i], i))
          .join(" / ");
        const target = data.headers[data.ids.indexOf(c.cid)] ?? "(参照切れ)";
        const sample = data.headers
          .map((h, k) => `${h}=${c.sample[k]}`)
          .join(", ");

        push(
          "error",
          `${names}: 「${target}」への指定が矛盾しています(後のルールが優先されます)。例: ${sample}`,
        );
      });

      if (remaining === 0) {
        push("error", "すべての組合せが除外されます");
      }
    }
  }

  if (issues.length === 0) {
    push("ok", "問題は見つかりませんでした");
  }

  return issues;
}

function renderConsistency() {
  markChecked("consistency");

  const order = { error: 0, warn: 1, info: 2, ok: 3 };

  const issues = checkConsistency();

  updateLintChip(issues);

  const lines = issues
    .sort((a, b) => order[a.level] - order[b.level])
    .map((issue) => issueLine(issue.level, issue.text));

  document.getElementById("consistencyResult").replaceChildren(...lines);
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("runChecks").addEventListener("click", runChecks);

  document.addEventListener(CONDITIONS_CHANGED, updateEstimate);
  updateEstimate();
});

// 整合性チェックの結果を保存(ヘッダ表示は status.js が状態を1つにまとめて描画)
function updateLintChip(issues) {
  setLintState({
    errors: issues.filter((i) => i.level === "error").length,
    warns: issues.filter((i) => i.level === "warn").length,
  });
}

// 整合性チェックと境界値チェックを、まとめて実行
function runChecks() {
  renderConsistency();
  boundaryCheck();
}
