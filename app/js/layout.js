// ワークスペースの操作(分割・折り畳み・全画面・ショートカット)

function toggleFullscreen() {
  const sec = document.getElementById("secResult");
  const on = sec.classList.toggle("fs");
  const btn = document.getElementById("fullscreen");

  document.body.classList.toggle("no-scroll", on);
  btn.setAttribute("aria-label", on ? "全画面を閉じる" : "全画面表示");
}

document.addEventListener("DOMContentLoaded", () => {
  const ws = document.getElementById("ws");
  const split = document.getElementById("split");
  const paneDefs = document.getElementById("paneDefs");
  const MIN_WIDTH = 420;
  let dragging = false;

  // 分割位置の変更(ドラッグ / 矢印キー / ダブルクリックで初期化)
  const setLeft = (px) => {
    const handle = split.offsetWidth;
    const max = ws.clientWidth - MIN_WIDTH - handle;
    const left = Math.max(MIN_WIDTH, Math.min(max, px));

    ws.style.gridTemplateColumns = `${left}px ${handle}px 1fr`;
  };

  split.addEventListener("pointerdown", (e) => {
    dragging = true;
    split.setPointerCapture(e.pointerId);
  });
  split.addEventListener("pointermove", (e) => {
    if (dragging) setLeft(e.clientX - ws.getBoundingClientRect().left);
  });
  split.addEventListener("pointerup", () => (dragging = false));
  split.addEventListener("dblclick", () => {
    ws.style.gridTemplateColumns = "";
  });
  split.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") setLeft(paneDefs.offsetWidth - 24);
    if (e.key === "ArrowRight") setLeft(paneDefs.offsetWidth + 24);
  });

  // セクションの折り畳み
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".sec-toggle");

    if (btn) btn.closest(".sec").classList.toggle("collapsed");
  });

  document
    .getElementById("fullscreen")
    .addEventListener("click", toggleFullscreen);

  // ショートカット
  document.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const drawerOpen = isRuleDrawerOpen();

    if (e.key === "Escape") {
      if (drawerOpen) closeRuleDrawer();
      else if (document.getElementById("secResult").classList.contains("fs")) {
        toggleFullscreen();
      }
      return;
    }

    if (mod && e.key === "Enter") {
      e.preventDefault();
      if (drawerOpen) saveRule();
      else generate();
      return;
    }

    if (drawerOpen) return;

    if (mod && (e.code === "KeyZ" || e.code === "KeyY")) {
      // 文字入力欄では、ブラウザ標準の取り消し(入力内容の Undo)を優先する
      if (
        e.target.closest?.(
          'textarea, input:not([type="checkbox"]):not([type="radio"]):not([type="button"])',
        )
      ) {
        return;
      }

      e.preventDefault();

      if (e.code === "KeyY" || e.shiftKey) redo();
      else undo();

      return;
    }

    if (mod && e.code === "KeyS") {
      e.preventDefault();
      saveJson();
    } else if (e.altKey && !mod) {
      if (e.code === "KeyC") {
        e.preventDefault();
        copyTSV();
      } else if (e.code === "KeyN") {
        e.preventDefault();
        const card = addCondition();

        notifyConditionsChanged();
        recordHistory("条件を追加");
        card.querySelector(".cond-name").focus();
      } else if (e.code === "KeyR") {
        e.preventDefault();
        openRuleDialog(-1);
      }
    }
  });
});
