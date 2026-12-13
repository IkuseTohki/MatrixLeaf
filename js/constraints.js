let rules = [];
let editingRuleIndex = -1;
let previewTimer = null;

const OPERATORS = ["=", "!=", ">", ">=", "<", "<="];

const ACTIONS = [
  { value: "DC", label: "D.C." },
  { value: "FIX", label: "FIX" },
  { value: "EXCLUDE", label: "EXCLUDE" },
];

const ROW_BUTTONS = `
  <button type="button" class="icon-btn" data-action="row-up" title="上へ" aria-label="上へ">${iconSvg("up")}</button>
  <button type="button" class="icon-btn" data-action="row-down" title="下へ" aria-label="下へ">${iconSvg("dn")}</button>
  <button type="button" class="icon-btn" data-action="remove-row" title="行を削除" aria-label="行を削除">${iconSvg("tr")}</button>
`;

/* ---------- 共通 ---------- */

function conditionInfo(id) {
  const data = getConditions();
  const i = data.ids.indexOf(id);

  return i < 0
    ? null
    : { name: data.headers[i], type: data.types[i], values: data.values[i] };
}

function getConditionValues(conditionId) {
  return conditionInfo(conditionId)?.values ?? [];
}

function fillConditionSelect(select, selectedId) {
  const data = getConditions();
  const items = data.ids.map((id, i) => ({
    value: id,
    label: data.headers[i],
  }));

  if (selectedId && !data.ids.includes(selectedId)) {
    items.push({ value: selectedId, label: "(参照切れ)" });
  }

  setOptions(select, items, selectedId);
}

/* ---------- IF行 ---------- */

// リスト型 + (=, !=) はチェックボックス、それ以外はテキスト入力
function updateIfValue(row, value) {
  const info = conditionInfo(row.querySelector(".if-condition").value);
  const op = row.querySelector(".if-operator").value;
  const box = row.querySelector(".if-value-box");

  if (info?.type === "list" && (op === "=" || op === "!=")) {
    const selected = value
      .split("|")
      .map((v) => v.trim())
      .filter(Boolean);
    const all = [...info.values];

    selected.forEach((v) => {
      if (!all.includes(v)) all.push(v);
    });

    box.dataset.mode = "checks";
    box.replaceChildren(
      ...all.map((v) => {
        const label = document.createElement("label");
        const cb = document.createElement("input");
        const text = document.createElement("span");

        label.className = "chk";
        cb.type = "checkbox";
        cb.value = v;
        cb.checked = selected.includes(v);
        text.textContent = info.values.includes(v) ? v : v + "(未定義)";
        label.append(cb, text);

        return label;
      }),
    );
    return;
  }

  const input = document.createElement("input");

  input.className = "if-value";
  input.placeholder = "値";
  input.value = value;
  box.dataset.mode = "text";
  box.replaceChildren(input);
}

function getIfValue(row) {
  const box = row.querySelector(".if-value-box");

  if (box.dataset.mode === "checks") {
    return [...box.querySelectorAll("input:checked")]
      .map((c) => c.value)
      .join("|");
  }

  return box.querySelector(".if-value").value.trim();
}

function createIfRow(data) {
  const row = document.createElement("div");

  row.className = "if-row";
  row.innerHTML = `
    <select class="if-condition"></select>
    <select class="if-operator"></select>
    <div class="if-value-box"></div>
    ${ROW_BUTTONS}
  `;

  fillConditionSelect(row.querySelector(".if-condition"), data?.conditionId);
  setOptions(
    row.querySelector(".if-operator"),
    OPERATORS.map((o) => ({ value: o, label: o })),
    data?.operator ?? "=",
  );

  const refresh = () => updateIfValue(row, getIfValue(row));

  row.querySelector(".if-condition").addEventListener("change", refresh);
  row.querySelector(".if-operator").addEventListener("change", refresh);

  updateIfValue(row, data?.value ?? "");

  return row;
}

/* ---------- THEN行 ---------- */

function updateThenRow(row, selectedValue) {
  const action = row.querySelector(".then-action").value;
  const conditionSelect = row.querySelector(".then-condition");
  const valueSelect = row.querySelector(".then-value");

  conditionSelect.disabled = action === "EXCLUDE";
  valueSelect.disabled = action !== "FIX";

  if (action !== "FIX") {
    valueSelect.replaceChildren();
    return;
  }

  const values = getConditionValues(conditionSelect.value);
  const items = values.map((v) => ({ value: v, label: v }));

  if (selectedValue && !values.includes(selectedValue)) {
    items.push({ value: selectedValue, label: selectedValue + "(未定義)" });
  }

  setOptions(valueSelect, items, selectedValue);
}

function createThenRow(data) {
  const row = document.createElement("div");

  row.className = "then-row";
  row.innerHTML = `
    <select class="then-action"></select>
    <select class="then-condition"></select>
    <select class="then-value"></select>
    ${ROW_BUTTONS}
  `;

  setOptions(row.querySelector(".then-action"), ACTIONS, data?.action ?? "DC");
  fillConditionSelect(row.querySelector(".then-condition"), data?.conditionId);

  row
    .querySelector(".then-action")
    .addEventListener("change", () => updateThenRow(row));
  row
    .querySelector(".then-condition")
    .addEventListener("change", () => updateThenRow(row));

  updateThenRow(row, data?.value);

  return row;
}

/* ---------- ダイアログ ---------- */

function openRuleDialog(index) {
  if (getConditions().ids.length === 0) {
    alert("先に条件を入力してください");
    return;
  }

  editingRuleIndex = index;

  const rule =
    index >= 0 ? rules[index] : { name: "", memo: "", ifs: [{}], thens: [{}] };

  document.getElementById("dialogBody").innerHTML = `
    <div class="rule-meta">
      <input id="ruleName" placeholder="ルール名(任意)">
      <input id="ruleMemo" placeholder="メモ・根拠(任意)">
    </div>
    <div class="dsh"><h4>IF</h4>
      <button type="button" class="btn-text" data-action="add-if" aria-label="IF条件を追加">+ 追加</button></div>
    <div id="ifArea"></div>
    <div class="dsh"><h4>THEN</h4>
      <button type="button" class="btn-text" data-action="add-then" aria-label="THENを追加">+ 追加</button></div>
    <div id="thenArea"></div>
    <div id="rulePreview" class="preview"></div>
  `;

  document.getElementById("ruleName").value = rule.name ?? "";
  document.getElementById("ruleMemo").value = rule.memo ?? "";

  rule.ifs.forEach((i) =>
    document.getElementById("ifArea").appendChild(createIfRow(i)),
  );
  rule.thens.forEach((t) =>
    document.getElementById("thenArea").appendChild(createThenRow(t)),
  );

  document.getElementById("drawerTitle").textContent =
    index >= 0
      ? "制約ルールを編集 " + ruleLabel(rule, index)
      : "制約ルールを追加";

  openRuleDrawer();
  updatePreview();
}

function collectRule() {
  const ifs = [...document.querySelectorAll("#ifArea .if-row")].map((row) => ({
    conditionId: row.querySelector(".if-condition").value,
    operator: row.querySelector(".if-operator").value,
    value: getIfValue(row),
  }));

  const thens = [...document.querySelectorAll("#thenArea .then-row")].map(
    (row) => {
      const action = row.querySelector(".then-action").value;

      return {
        conditionId:
          action === "EXCLUDE"
            ? null
            : row.querySelector(".then-condition").value,
        action,
        value: action === "FIX" ? row.querySelector(".then-value").value : "",
      };
    },
  );

  return {
    name: document.getElementById("ruleName").value.trim(),
    memo: document.getElementById("ruleMemo").value.trim(),
    enabled:
      editingRuleIndex >= 0 ? rules[editingRuleIndex].enabled !== false : true,
    ifs,
    thens,
  };
}

function validateRule(rule) {
  if (rule.ifs.length === 0) return "IF条件を1つ以上指定してください";
  if (rule.thens.length === 0) return "THENを1つ以上指定してください";

  for (const i of rule.ifs) {
    if (i.value === "") return "IF条件の値を入力(選択)してください";

    const numeric = !["=", "!="].includes(i.operator);

    if (numeric && (i.value.includes("|") || Number.isNaN(Number(i.value)))) {
      return `演算子 ${i.operator} には単一の数値を指定してください(| は使えません)`;
    }
  }

  for (const t of rule.thens) {
    if (t.action === "FIX" && t.value === "")
      return "FIXの値を選択してください";
  }

  return null;
}

function saveRule() {
  const rule = collectRule();
  const error = validateRule(rule);

  if (error) {
    alert(error);
    return;
  }

  if (editingRuleIndex < 0) {
    rules.push(rule);
  } else {
    rules[editingRuleIndex] = rule;
  }

  renderRules();
  closeRuleDrawer();
  recordHistory(editingRuleIndex < 0 ? "ルールを追加" : "ルールを編集");
}

// IFに該当する組合せ数(判定は生成処理と同じ ruleMatches を使用)
function updatePreview() {
  const el = document.getElementById("rulePreview");

  if (!el) return;

  const { ifs } = collectRule();

  if (ifs.length === 0 || ifs.some((i) => i.value === "")) {
    el.textContent = "IFの値を入力すると、該当する組合せ数を表示します";
    return;
  }

  const r = countRuleMatches({ ifs });

  if (!r) {
    el.textContent = "組合せが多いため、該当件数の表示は省略します";
    return;
  }

  el.textContent =
    `IFに該当する組合せ: ${r.matched} / ${r.total} 件` +
    (r.matched === 0 ? "  / 該当なし: どの組合せにも該当しません" : "");
}

function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(updatePreview, 150);
}

/* ---------- ルールカード ---------- */

function ruleLabel(rule, index) {
  const id = "Rule-" + String(index + 1).padStart(3, "0");

  return rule.name ? `${id} ${rule.name}` : id;
}

function renderRules() {
  const list = document.getElementById("ruleList");

  if (rules.length === 0) {
    list.innerHTML = '<div class="empty">ルールなし</div>';
    return;
  }

  const data = getConditions();
  const nameOf = (id) => {
    const i = data.ids.indexOf(id);

    return i < 0 ? "(参照切れ)" : data.headers[i];
  };

  list.innerHTML = rules
    .map((rule, index) => {
      const enabled = rule.enabled !== false;

      const ifLines = rule.ifs
        .map(
          (i) =>
            `<div class="rule-line">${escapeHtml(nameOf(i.conditionId))} ${escapeHtml(i.operator)} ${escapeHtml(i.value)}</div>`,
        )
        .join("");

      const thenLines = rule.thens
        .map((t) => {
          if (t.action === "EXCLUDE") {
            return '<div class="rule-line">EXCLUDE</div>';
          }

          const rhs =
            t.action === "FIX" ? `FIX(${escapeHtml(t.value)})` : "D.C.";

          return `<div class="rule-line">${escapeHtml(nameOf(t.conditionId))} = ${rhs}</div>`;
        })
        .join("");

      return `
        <div class="card rule-card ${enabled ? "" : "off"}" data-index="${index}">
          <div class="rule-header">
            <div class="rule-title">${escapeHtml(ruleLabel(rule, index))}</div>
          </div>

          ${rule.memo ? `<div class="rule-memo">${escapeHtml(rule.memo)}</div>` : ""}

          <div class="rule-content">
            <div><strong>IF</strong></div>
            ${ifLines}
            <div><strong>THEN</strong></div>
            ${thenLines}
          </div>

          <div class="rule-footer">
            <label class="toggle">
              <input type="checkbox" data-action="toggle" ${enabled ? "checked" : ""}
                aria-label="有効 / 無効">${enabled ? "有効" : "無効"}
            </label>
            <div class="card-icons">
              <button type="button" class="icon-btn" data-action="edit" title="編集" aria-label="編集">${iconSvg("ed")}</button>
              <button type="button" class="icon-btn" data-action="dup" title="複製" aria-label="複製">${iconSvg("cp")}</button>
              <button type="button" class="icon-btn" data-action="delete" title="削除" aria-label="削除">${iconSvg("tr")}</button>
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  refreshStatus();
}

function duplicateRule(index) {
  const copy = structuredClone(rules[index]);

  copy.name = (copy.name || "") + "(コピー)";
  rules.splice(index + 1, 0, copy);
  renderRules();
  recordHistory("ルールを複製");
}

function deleteRule(index) {
  rules.splice(index, 1);
  renderRules();
  recordHistory("ルールを削除");
}

function getRules() {
  return structuredClone(rules);
}

function loadRules(loadedRules) {
  rules = loadedRules || [];
  renderRules();
}

document.addEventListener("DOMContentLoaded", () => {
  bindActions(document.getElementById("ruleList"), {
    edit: (card) => openRuleDialog(Number(card.dataset.index)),
    dup: (card) => duplicateRule(Number(card.dataset.index)),
    delete: (card) => deleteRule(Number(card.dataset.index)),
    toggle: (card, btn) => {
      rules[Number(card.dataset.index)].enabled = btn.checked;
      renderRules();
      recordHistory(btn.checked ? "ルールを有効化" : "ルールを無効化");
    },
  });

  const body = document.getElementById("dialogBody");

  // 行の削除・並べ替え
  body.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    const row = btn?.closest(".if-row, .then-row");

    if (btn?.dataset.action === "add-if") {
      document.getElementById("ifArea").appendChild(createIfRow());
      schedulePreview();
      return;
    }

    if (btn?.dataset.action === "add-then") {
      document.getElementById("thenArea").appendChild(createThenRow());
      schedulePreview();
      return;
    }

    if (!row) return;

    if (btn.dataset.action === "remove-row") row.remove();
    if (btn.dataset.action === "row-up") moveCard(row, -1);
    if (btn.dataset.action === "row-down") moveCard(row, 1);

    schedulePreview();
  });

  body.addEventListener("input", schedulePreview);
  body.addEventListener("change", schedulePreview);

  document
    .getElementById("addRule")
    .addEventListener("click", () => openRuleDialog(-1));
  document.getElementById("dialogSave").addEventListener("click", saveRule);
  // 背景・×・キャンセルで閉じる
  document.getElementById("ruleDrawer").addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) closeRuleDrawer();
  });

  document.addEventListener(CONDITIONS_CHANGED, renderRules);

  renderRules();
});

/* ---------- ドロワーの開閉 ---------- */

function isRuleDrawerOpen() {
  return !document.getElementById("ruleDrawer").hidden;
}

function openRuleDrawer() {
  document.getElementById("ruleDrawer").hidden = false;
  document.body.classList.add("no-scroll");
  document.getElementById("ruleName")?.focus();
}

function closeRuleDrawer() {
  document.getElementById("ruleDrawer").hidden = true;
  document.body.classList.remove("no-scroll");
}
