// 自動保存: 作業内容を localStorage に保存し、次回起動時に復元する
// 保存先は、このPCの、このブラウザの中だけ(別のPC・ブラウザとは共有されない)
// 対象は JSON 保存と同じ範囲(条件・境界値・制約条件)。生成結果と履歴は保存しない

const AUTOSAVE_KEY = "matrixleaf.autosave";
const AUTOSAVE_DELAY_MS = 300;
const TAB_ID = Math.random().toString(36).slice(2);

let autosaveTimer = null;
let autosavePaused = false; // 他のタブとの競合で停止中
let lastSeenSavedAt = null; // このタブが最後に読み書きした保存時刻
let storageOk = true;

function clockText(ms) {
  const d = new Date(ms);

  return (
    String(d.getHours()).padStart(2, "0") +
    ":" +
    String(d.getMinutes()).padStart(2, "0")
  );
}

function showSaveInfo(text, warn = false) {
  const el = document.getElementById("saveInfo");

  el.textContent = text;
  el.classList.toggle("warn", warn);
  el.classList.toggle("clickable", autosavePaused);

  if (autosavePaused) {
    el.setAttribute("role", "button");
    el.tabIndex = 0;
  } else {
    el.removeAttribute("role");
    el.removeAttribute("tabindex");
  }
}

function readAutosave() {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);

    if (!raw) return null;

    const data = JSON.parse(raw);

    return data && data.v === 1 && data.snapshot ? data : null;
  } catch {
    return null;
  }
}

function pauseAutosave() {
  autosavePaused = true;
  showSaveInfo("自動保存 停止中(他のタブで更新)。クリックで再開", true);
}

// 変更が確定したら呼ぶ(短い待ちを入れて、続けて呼ばれたら1回にまとめる)
function scheduleAutosave() {
  if (!storageOk) return;

  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => saveNow(), AUTOSAVE_DELAY_MS);
}

// force: 競合の確認を省略して上書き / silent: 確認ダイアログを出さない(ページを閉じるとき)
function saveNow(force = false, silent = false) {
  if (!storageOk) return;

  clearTimeout(autosaveTimer);

  if (autosavePaused && !force) return;

  // 他のタブが、このタブの知らない内容を保存していないか確認
  const current = readAutosave();

  if (
    !force &&
    current &&
    current.writer !== TAB_ID &&
    current.savedAt !== lastSeenSavedAt
  ) {
    if (silent) return;

    const overwrite = confirm(
      "他のタブで、より新しい内容が保存されています。\nこのタブの内容で上書きしますか?\n(キャンセルすると、このタブの自動保存を停止します)",
    );

    if (!overwrite) {
      pauseAutosave();
      return;
    }
  }

  try {
    const savedAt = Date.now();

    localStorage.setItem(
      AUTOSAVE_KEY,
      JSON.stringify({
        v: 1,
        savedAt,
        writer: TAB_ID,
        snapshot: JSON.parse(takeSnapshot()),
      }),
    );

    lastSeenSavedAt = savedAt;
    autosavePaused = false;
    showSaveInfo("自動保存 " + clockText(savedAt));
  } catch (error) {
    console.error(error);
    showSaveInfo("自動保存できません(保存領域がいっぱいです)", true);
  }
}

function restoreAutosave() {
  const data = readAutosave();

  if (!data) return false;

  try {
    const s = data.snapshot;

    loadConditionsRaw(s.conditions || []);
    loadBoundaries(s.boundaries || []);
    loadRules(s.rules || []);

    lastSeenSavedAt = data.savedAt;
    showSaveInfo("自動保存 " + clockText(data.savedAt));
    toast(`前回の作業を復元しました(${clockText(data.savedAt)})`);

    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  // 保存領域が使えるか確認(プライベートウィンドウなどでは使えない場合がある)
  try {
    localStorage.setItem("__matrixleaf_test", "1");
    localStorage.removeItem("__matrixleaf_test");
  } catch {
    storageOk = false;
    showSaveInfo("自動保存 利用不可", true);
    document.getElementById("saveInfo").title =
      "このブラウザでは自動保存が使えません。JSON保存をご利用ください";
    return;
  }

  if (!restoreAutosave()) {
    showSaveInfo("自動保存 未保存");
  }

  // 停止中の再開
  const info = document.getElementById("saveInfo");
  const resume = () => {
    if (
      autosavePaused &&
      confirm(
        "このタブの内容で自動保存を再開しますか?\n(他のタブの内容は上書きされます)",
      )
    ) {
      autosavePaused = false;
      saveNow(true);
    }
  };

  info.addEventListener("click", resume);
  info.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") resume();
  });

  // 入力途中のままタブを閉じても、直前の内容を保存する
  const flush = () => {
    endTyping();
    saveNow(false, true);
  };

  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
});
