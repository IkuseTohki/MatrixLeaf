function getBoundaryCandidates() {
  const data = getConditions();

  return data.ids
    .map((id, i) => ({ id, name: data.headers[i], type: data.types[i] }))
    .filter((c) => c.type === "number" || c.type === "string");
}

// 条件名のプルダウンを最新の条件で作り直す
function fillBoundarySelect(select, selectedId) {
  const candidates = getBoundaryCandidates();

  const items = candidates.map((c) => ({
    value: c.id,
    label: `${c.name}(${c.type})`,
  }));

  const broken = !!selectedId && !candidates.some((c) => c.id === selectedId);

  if (broken) {
    items.push({
      value: selectedId,
      label: "(参照切れ)条件が削除または型変更されました",
    });
  }

  setOptions(select, items, selectedId);
  select.closest(".card").classList.toggle("invalid", broken);
  syncBoundaryInputs(select.closest(".card"));
}

// 文字列型の条件の境界値は、文字数なので 0 以上の整数に限る(入力欄の制約)
function syncBoundaryInputs(card) {
  const select = card.querySelector(".boundary-condition");
  const info = getBoundaryCandidates().find((c) => c.id === select.value);

  card.querySelectorAll(".boundary-min, .boundary-max").forEach((input) => {
    if (info?.type === "string") {
      input.min = "0";
      input.step = "1";
    } else {
      input.removeAttribute("min");
      input.removeAttribute("step");
    }
  });
}

function createBoundaryCard(b) {
  const card = document.createElement("div");

  card.className = "card boundary-card";
  card.innerHTML = `
    <div class="card-header">
      <select class="boundary-condition"></select>
      <div class="card-icons">
        <button type="button" class="icon-btn" data-action="remove"
          title="削除" aria-label="削除">${iconSvg("tr")}</button>
      </div>
    </div>

    <div class="boundary-range">
      <input type="number" class="boundary-min" placeholder="最小">
      <span>～</span>
      <input type="number" class="boundary-max" placeholder="最大">
    </div>
  `;

  fillBoundarySelect(card.querySelector(".boundary-condition"), b?.conditionId);

  card.querySelector(".boundary-min").value = b?.min ?? "";
  card.querySelector(".boundary-max").value = b?.max ?? "";

  return card;
}

function addBoundary() {
  const candidates = getBoundaryCandidates();

  if (candidates.length === 0) {
    alert("数値型または文字列型の条件がありません");
    return;
  }

  // まだ境界値のない条件を優先して初期選択
  const used = new Set(getBoundaries().map((b) => b.conditionId));
  const target = candidates.find((c) => !used.has(c.id)) ?? candidates[0];

  document
    .getElementById("boundaries")
    .appendChild(createBoundaryCard({ conditionId: target.id }));

  recordHistory("境界値を追加");
}

function loadBoundaries(boundaries) {
  const body = document.getElementById("boundaries");

  body.innerHTML = "";
  boundaries.forEach((b) => body.appendChild(createBoundaryCard(b)));
}

function getBoundaries() {
  const toNumber = (v) => (v === "" ? null : Number(v));

  return [...document.querySelectorAll("#boundaries .boundary-card")].map(
    (card) => ({
      conditionId: card.querySelector(".boundary-condition").value,
      min: toNumber(card.querySelector(".boundary-min").value),
      max: toNumber(card.querySelector(".boundary-max").value),
    }),
  );
}

function boundaryCheck() {
  markChecked("boundary");

  const data = getConditions();
  const boundaries = getBoundaries();
  const result = document.getElementById("boundaryResult");
  const lines = [];

  const add = (level, name, detail) =>
    lines.push(issueLine(level, `${name}${detail ? " : " + detail : ""}`));

  data.ids.forEach((id, i) => {
    const type = data.types[i];

    if (type !== "number" && type !== "string") {
      return;
    }

    const name = data.headers[i];
    const defs = boundaries.filter((b) => b.conditionId === id);

    if (defs.length === 0) {
      add("warn", name, "境界値の定義がありません");
      return;
    }

    if (defs.length > 1) {
      add("warn", name, "境界値の定義が重複しています");
      return;
    }

    const { min, max } = defs[0];

    if (min === null || max === null) {
      add("warn", name, "最小・最大を入力してください");
      return;
    }

    if (min > max) {
      add("warn", name, "最小が最大より大きくなっています");
      return;
    }

    // 文字列型の境界値は文字数なので、0 以上の整数
    if (
      type === "string" &&
      (!Number.isInteger(min) || !Number.isInteger(max) || min < 0)
    ) {
      add("warn", name, "文字列型の境界値は 0 以上の整数で指定してください");
      return;
    }

    const actual =
      type === "number"
        ? data.values[i].map(Number)
        : data.values[i].map((v) => [...v].length);

    const expected = [
      ...new Set([min - 1, min, min + 1, max - 1, max, max + 1]),
    ];
    const missing = expected.filter((v) => !actual.includes(v));

    if (missing.length === 0) {
      add("ok", name, "境界値網羅");
    } else {
      const label = type === "number" ? "不足" : "不足文字数";

      add("error", name, `${label}: ${missing.join(", ")}`);
    }
  });

  // 条件側が消えている境界値
  boundaries
    .filter((b) => !data.ids.includes(b.conditionId))
    .forEach(() =>
      add("warn", "(参照切れ)", "存在しない条件の境界値があります"),
    );

  if (lines.length === 0) {
    result.textContent = "境界値チェック対象の条件がありません";
    return;
  }

  result.replaceChildren(...lines);
}

document.addEventListener("DOMContentLoaded", () => {
  bindActions(document.getElementById("boundaries"), {
    remove: (card) => {
      card.remove();
      recordHistory("境界値を削除");
    },
  });

  document.getElementById("addBoundary").addEventListener("click", addBoundary);

  document.getElementById("boundaries").addEventListener("change", (e) => {
    if (e.target.matches(".boundary-condition")) {
      syncBoundaryInputs(e.target.closest(".card"));
    }
  });

  document.getElementById("boundaries").addEventListener("input", (e) => {
    recordTyping("境界値を編集", e.target);
  });

  // 条件の追加・変更・削除に追従してプルダウンを更新
  document.addEventListener(CONDITIONS_CHANGED, () => {
    document
      .querySelectorAll("#boundaries .boundary-condition")
      .forEach((select) => fillBoundarySelect(select, select.value));
  });
});
