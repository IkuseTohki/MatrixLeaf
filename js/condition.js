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
  `;

  // 値はDOM経由でセット(" などを含んでも壊れない)
  card.querySelector(".cond-name").value = c?.name ?? "";
  card.querySelector(".cond-type").value = c?.type ?? "list";
  card.querySelector(".cond-values").value =
    c?.valuesText ?? c?.values?.join(",") ?? "";

  document.getElementById("conditions").appendChild(card);

  return card;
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

  document.getElementById("add").addEventListener("click", () => {
    addCondition();
    notifyConditionsChanged();
    recordHistory("条件を追加");
  });

  // 初期サンプル
  addCondition({
    name: "取引種別",
    type: "list",
    values: ["引出", "預入", "残高照会"],
  });
});
