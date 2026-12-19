// 変更検知(Dirty): 生成・チェックの後に条件/制約などが変わったら、再実行を促す
// 実行時点のスナップショットと現在の内容を比較するので、元に戻せばバッジも消える
// 未実行(未生成)のものには何も表示しない

let consistencySnap = null; // 整合性チェック実行時の条件+制約
let boundarySnap = null; // 境界値チェック実行時の条件+境界値
let lintState = null; // 整合性チェックの結果 { errors, warns }(未実行は null)

function setLintState(state) {
  lintState = state;
  refreshStatus();
}

function markChecked(kind) {
  if (kind === "consistency") consistencySnap = consistencySnapshot();
  if (kind === "boundary") boundarySnap = boundarySnapshot();

  refreshStatus();
}

function resetChecks() {
  consistencySnap = null;
  boundarySnap = null;

  document.getElementById("consistencyResult").innerHTML =
    '<div class="empty">未実行(「チェック実行」を押してください)</div>';
  document.getElementById("boundaryResult").innerHTML =
    '<div class="empty">未実行(「チェック実行」を押してください)</div>';

  lintState = null;
  refreshStatus();
}

function refreshStatus() {
  const $ = (id) => document.getElementById(id);

  // 表示中の方式の結果
  const r = results[generateMode];
  const resultStale = !!r && r.snapshot !== resultSnapshot();

  $("staleBadge").hidden = !resultStale;
  $("result").classList.toggle("stale", resultStale);
  $("full").classList.toggle("attn", resultStale);

  // チェック結果
  const consistencyStale =
    consistencySnap !== null && consistencySnap !== consistencySnapshot();
  const boundaryStale =
    boundarySnap !== null && boundarySnap !== boundarySnapshot();

  $("consistencyStale").hidden = !consistencyStale;
  $("consistencyResult").classList.toggle("stale", consistencyStale);
  $("boundaryStale").hidden = !boundaryStale;
  $("boundaryResult").classList.toggle("stale", boundaryStale);

  // ヘッダの整合性: 状態は常にひとつ(古くなったら前回の結果は出さず「要再チェック」)
  const chip = $("lintChip");
  let cls = "chip";
  let text = "整合性 未チェック";

  if (lintState && consistencyStale) {
    cls = "chip warn";
    text = "整合性 要再チェック";
  } else if (lintState?.errors) {
    cls = "chip error";
    text =
      `整合性 エラー ${lintState.errors}` +
      (lintState.warns ? ` / 警告 ${lintState.warns}` : "");
  } else if (lintState?.warns) {
    cls = "chip warn";
    text = `整合性 警告 ${lintState.warns}`;
  } else if (lintState) {
    cls = "chip ok";
    text = "整合性 OK";
  }

  chip.className = cls;
  chip.textContent = text;
}

document.addEventListener("DOMContentLoaded", () => {
  // 条件の変更(renderRules 経由で制約の変更も検知される)
  document.addEventListener(CONDITIONS_CHANGED, refreshStatus);

  // 境界値の変更
  const boundaries = document.getElementById("boundaries");

  ["input", "change", "click"].forEach((type) =>
    boundaries.addEventListener(type, () => setTimeout(refreshStatus, 0)),
  );

  refreshStatus();
});
