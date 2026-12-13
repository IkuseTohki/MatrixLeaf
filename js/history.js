// 履歴(Undo/Redo): プロジェクト全体のスナップショットをメモリ上に保持する
// 対象は JSON 保存と同じ範囲(条件・境界値・制約条件)。生成結果や画面の状態は含めない

const HISTORY_MAX = 100; // 戻せる回数
const HISTORY_MAX_CHARS = 5000000; // 合計サイズの目安(約10MB)
const TYPING_IDLE_MS = 1000; // 入力が止まってから1件として記録するまでの時間

let historyEntries = []; // [{ snap, label, key }]  先頭は初期状態
let historyIndex = -1;
let restoring = false;
let typingTimer = null;
let typingLabel = "";
let typingKey = null;

function takeSnapshot() {
  return JSON.stringify({
    conditions: getConditionsRaw(), // 入力途中(空欄)のカードも含める
    boundaries: getBoundaries(),
    rules: getRules(),
  });
}

function trimHistory() {
  let total = historyEntries.reduce((sum, h) => sum + h.snap.length, 0);

  while (
    historyEntries.length > HISTORY_MAX + 1 ||
    (total > HISTORY_MAX_CHARS && historyEntries.length > 1)
  ) {
    total -= historyEntries.shift().snap.length;
    historyIndex--;
  }
}

function commit(label, key = null) {
  if (restoring) return;

  const snap = takeSnapshot();
  const head = historyEntries[historyIndex];

  if (head && head.snap === snap) return; // 変化なし

  historyEntries.length = historyIndex + 1; // Redo 側の履歴を破棄

  if (key !== null && head && head.key === key && historyIndex > 0) {
    // 同じ入力欄での連続入力は1件にまとめる
    head.snap = snap;

    if (historyEntries[historyIndex - 1].snap === snap) {
      historyEntries.pop(); // 入力前の状態に戻った場合は履歴を残さない
      historyIndex--;
    }
  } else {
    historyEntries.push({ snap, label, key });
    historyIndex++;
  }

  trimHistory();
  updateHistoryButtons();
  scheduleAutosave();
}

// 確定した操作(追加・削除・保存など)を1件として記録
function recordHistory(label) {
  if (restoring) return;

  clearTimeout(typingTimer);
  typingTimer = null;
  commit(label);
}

// 文字入力: 入力が止まる / 入力欄を離れるまで待って1件にまとめる
function recordTyping(label, element) {
  if (restoring) return;

  typingLabel = label;
  typingKey = element;
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => {
    typingTimer = null;
    commit(typingLabel, typingKey);
  }, TYPING_IDLE_MS);
}

// 入力欄を離れたとき: 保留中の入力を確定し、まとめ対象を切る
function endTyping() {
  if (typingTimer) {
    clearTimeout(typingTimer);
    typingTimer = null;
    commit(typingLabel, typingKey);
  }

  if (historyEntries[historyIndex]) historyEntries[historyIndex].key = null;
}

function restoreSnapshot(snap) {
  const state = JSON.parse(snap);

  restoring = true;

  try {
    loadConditionsRaw(state.conditions);
    loadBoundaries(state.boundaries);
    loadRules(state.rules);
  } finally {
    restoring = false;
  }

  refreshStatus(); // 結果・チェックの「変更あり」表示を更新
}

function undo() {
  endTyping();

  if (historyIndex <= 0) return;

  const undone = historyEntries[historyIndex];

  historyIndex--;
  restoreSnapshot(historyEntries[historyIndex].snap);
  scheduleAutosave();
  toast("元に戻しました: " + undone.label);
  updateHistoryButtons();
}

function redo() {
  endTyping();

  if (historyIndex >= historyEntries.length - 1) return;

  historyIndex++;
  restoreSnapshot(historyEntries[historyIndex].snap);
  scheduleAutosave();
  toast("やり直しました: " + historyEntries[historyIndex].label);
  updateHistoryButtons();
}

function updateHistoryButtons() {
  const undoBtn = document.getElementById("undo");
  const redoBtn = document.getElementById("redo");
  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < historyEntries.length - 1;

  undoBtn.disabled = !canUndo;
  redoBtn.disabled = !canRedo;

  const undoTitle = canUndo
    ? `元に戻す: ${historyEntries[historyIndex].label} (Ctrl+Z)`
    : "元に戻す(履歴なし)";
  const redoTitle = canRedo
    ? `やり直す: ${historyEntries[historyIndex + 1].label} (Ctrl+Y)`
    : "やり直す(履歴なし)";

  undoBtn.title = undoTitle;
  undoBtn.setAttribute("aria-label", undoTitle);
  redoBtn.title = redoTitle;
  redoBtn.setAttribute("aria-label", redoTitle);
}

document.addEventListener("DOMContentLoaded", () => {
  historyEntries = [{ snap: takeSnapshot(), label: "初期状態", key: null }];
  historyIndex = 0;

  document.getElementById("undo").addEventListener("click", undo);
  document.getElementById("redo").addEventListener("click", redo);
  document.addEventListener("focusout", endTyping);

  updateHistoryButtons();
});
