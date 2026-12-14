// 共通ユーティリティ(最初に読み込むこと)

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// 条件の内部ID(名前を変えても参照が切れないようにする)
function uid() {
  return "c" + Math.random().toString(36).slice(2, 10);
}

// イベント委譲: data-action を持つボタンのクリックをハンドラに振り分ける
function bindActions(container, handlers) {
  container.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");

    if (!btn || !container.contains(btn)) {
      return;
    }

    const handler = handlers[btn.dataset.action];

    if (handler) {
      handler(btn.closest(".card"), btn);
    }
  });
}

// カードの並べ替え(direction: -1 = 上, 1 = 下)
function moveCard(card, direction) {
  const target =
    direction < 0 ? card.previousElementSibling : card.nextElementSibling;

  if (!target) {
    return false;
  }

  if (direction < 0) {
    card.parentNode.insertBefore(card, target);
  } else {
    card.parentNode.insertBefore(target, card);
  }

  return true;
}

// select の選択肢を作り直す(items: [{value, label}])
function setOptions(select, items, selected) {
  select.replaceChildren(
    ...items.map((item) => {
      const opt = document.createElement("option");
      opt.value = item.value;
      opt.textContent = item.label;
      return opt;
    }),
  );

  if (selected != null) {
    select.value = selected;
  }
}

let toastTimer = null;

function toast(message) {
  const el = document.getElementById("toast");

  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 2000);
}

const ISSUE_ICONS = { error: "x", warn: "al", ok: "ck", info: "in" };

// チェック結果の1行(level: error / warn / ok / info)
function issueLine(level, text) {
  const div = document.createElement("div");
  const span = document.createElement("span");

  div.className = "issue " + level;
  div.innerHTML = iconSvg(ISSUE_ICONS[level] ?? "in");
  span.textContent = text;
  div.appendChild(span);

  return div;
}

// JSON で表せるデータの複製。structuredClone は Chrome/Edge 98 以降のため使わない
function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}
