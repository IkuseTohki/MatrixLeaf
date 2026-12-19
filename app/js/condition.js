// 条件が追加・変更・削除・並べ替えされたときに発火するイベント
const CONDITIONS_CHANGED = "conditions-changed";

function notifyConditionsChanged() {
  document.dispatchEvent(new Event(CONDITIONS_CHANGED));
}

function addCondition(c) {
  const card = document.createElement("div");

  card.className = "card condition-card";
  card.dataset.id = c?.id ?? uid();

  card.innerHTML = `
    <input class="cond-name" placeholder="条件名">
    <select class="cond-type">
      <option value="list">リスト</option>
      <option value="number">数値</option>
      <option value="string">文字列</option>
    </select>
    <input class="cond-values" placeholder="値一覧(カンマ区切り 例: 引出,預入,残高照会)">
    <div class="card-actions">
      <button type="button" class="icon-btn" data-action="up" title="上へ" aria-label="上へ">${iconSvg("up")}</button>
      <button type="button" class="icon-btn" data-action="down" title="下へ" aria-label="下へ">${iconSvg("dn")}</button>
      <button type="button" class="icon-btn" data-action="remove" title="削除" aria-label="削除">${iconSvg("tr")}</button>
    </div>
    <div class="cond-hint" hidden></div>
  `;

  // 値はDOM経由でセット(" などを含んでも壊れない)
  card.querySelector(".cond-name").value = c?.name ?? "";
  card.querySelector(".cond-type").value = c?.type ?? "list";
  card.querySelector(".cond-values").value =
    c?.valuesText ?? c?.values?.join(",") ?? "";

  // 読み込み・復元したカードは、入力済みとして警告を表示する(新規の空カードは、入力欄を離れるまで出さない)
  if (c) card.dataset.touched = "1";

  document.getElementById("conditions").appendChild(card);

  return card;
}

// 入力の検査結果を、各カードの警告として表示する(入力は変えない)
function renderConditionHints() {
  const issues = validateConditions(getConditionsRaw());

  document.querySelectorAll("#conditions .condition-card").forEach((card) => {
    const mine = issues.filter(
      (i) =>
        i.conditionId === card.dataset.id &&
        i.card &&
        (i.kind !== "incomplete" || card.dataset.touched === "1"),
    );
    const hint = card.querySelector(".cond-hint");

    hint.replaceChildren(...mine.map((i) => issueLine(i.level, i.text)));
    hint.hidden = mine.length === 0;

    for (const [field, selector] of [
      ["name", ".cond-name"],
      ["values", ".cond-values"],
    ]) {
      const input = card.querySelector(selector);
      const found = mine.filter((i) => i.field === field);

      if (found.length) {
        input.setAttribute("aria-invalid", "true");
        input.dataset.level = found.some((i) => i.level === "error")
          ? "error"
          : "warn";
      } else {
        input.removeAttribute("aria-invalid");
        delete input.dataset.level;
      }
    }
  });
}

// Excel の列・行(改行・タブ区切り)を貼り付けたら、カンマ区切りの値にする
function pasteIntoValues(e) {
  const input = e.target;

  if (!input.classList?.contains("cond-values")) return;

  const text = e.clipboardData?.getData("text") ?? "";

  if (!/[\r\n\t]/.test(text)) return; // 1 行の貼り付けは、そのまま

  const items = text
    .split(/\r\n|\r|\n|\t/)
    .map((v) => v.trim())
    .filter(Boolean);

  if (!items.length) return;

  e.preventDefault();

  // 前後に値があれば、区切りのカンマを補う
  const before = input.value.slice(0, input.selectionStart);
  const after = input.value.slice(input.selectionEnd);
  const joined =
    (before && !before.endsWith(",") ? "," : "") +
    items.join(",") +
    (after && !after.startsWith(",") ? "," : "");

  // execCommand は、ブラウザ標準の取り消し(Ctrl+Z)に残る。使えなければ直接書き換える
  if (!(
    typeof document.execCommand === "function" &&
    document.execCommand("insertText", false, joined)
  )) {
    input.setRangeText(joined, input.selectionStart, input.selectionEnd, "end");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  toast(`貼り付けた内容を ${items.length} 個の値に区切りました`);
}

function loadConditions(conditions) {
  document.getElementById("conditions").innerHTML = "";
  conditions.forEach((c) => addCondition(c));
  notifyConditionsChanged();
}

// 入力途中(空欄)のカードも含めて、画面の内容をそのまま取得(履歴用)
function getConditionsRaw() {
  return [...document.querySelectorAll("#conditions .condition-card")].map(
    (card) => ({
      id: card.dataset.id,
      name: card.querySelector(".cond-name").value,
      type: card.querySelector(".cond-type").value,
      valuesText: card.querySelector(".cond-values").value,
    }),
  );
}

function loadConditionsRaw(list) {
  document.getElementById("conditions").innerHTML = "";
  list.forEach((c) => addCondition(c));
  notifyConditionsChanged();
}

function getConditions() {
  const ids = [];
  const headers = [];
  const types = [];
  const values = [];

  document.querySelectorAll("#conditions .condition-card").forEach((card) => {
    const name = card.querySelector(".cond-name").value.trim();
    const vals = card
      .querySelector(".cond-values")
      .value.split(",")
      .map((v) => v.trim())
      .filter(Boolean);

    if (name && vals.length) {
      ids.push(card.dataset.id);
      headers.push(name);
      types.push(card.querySelector(".cond-type").value);
      values.push(vals);
    }
  });

  return { ids, headers, types, values };
}

function removeCondition(card) {
  const id = card.dataset.id;

  const usedRules = getRules().filter(
    (r) =>
      r.ifs.some((i) => i.conditionId === id) ||
      r.thens.some((t) => t.conditionId === id),
  ).length;

  const usedBoundaries = getBoundaries().filter(
    (b) => b.conditionId === id,
  ).length;

  if (
    (usedRules || usedBoundaries) &&
    !confirm(
      `この条件は制約ルール ${usedRules} 件・境界値 ${usedBoundaries} 件で使用されています。\n削除すると「参照切れ」として残ります。削除しますか?`,
    )
  ) {
    return;
  }

  card.remove();
  notifyConditionsChanged();
  recordHistory("条件を削除");
}

document.addEventListener("DOMContentLoaded", () => {
  const container = document.getElementById("conditions");

  bindActions(container, {
    up: (card) => {
      if (moveCard(card, -1)) {
        notifyConditionsChanged();
        recordHistory("条件を並べ替え");
      }
    },
    down: (card) => {
      if (moveCard(card, 1)) {
        notifyConditionsChanged();
        recordHistory("条件を並べ替え");
      }
    },
    remove: removeCondition,
  });

  // 名前・型・値の変更を他の画面へ反映
  container.addEventListener("input", (e) => {
    notifyConditionsChanged();
    recordTyping("条件を編集", e.target);
  });

  document.addEventListener(CONDITIONS_CHANGED, renderConditionHints);
  container.addEventListener("paste", pasteIntoValues);

  // 入力欄を離れたら「未入力」の警告も表示する
  container.addEventListener("focusout", (e) => {
    const card = e.target.closest(".condition-card");

    if (card && !card.contains(e.relatedTarget)) {
      card.dataset.touched = "1";
      renderConditionHints();
    }
  });

  document.getElementById("add").addEventListener("click", () => {
    addCondition();
    notifyConditionsChanged();
    recordHistory("条件を追加");
  });
});
