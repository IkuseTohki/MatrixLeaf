// ペアワイズ(全ペア網羅)生成: 貪欲法
// 制約(applyRules)を適用した候補行から、網羅可能な全ペアをカバーする行を選ぶ

const PAIRWISE_LIMIT = 50000; // 候補行の上限(貪欲法は件数に比例して重くなる)

function valueKey(i, a) {
  return "v\u0000" + i + "\u0000" + a;
}

function pairKey(i, a, j, b) {
  return i + "\u0000" + a + "\u0000" + j + "\u0000" + b;
}

// 行が網羅する対象(ペアと、各値)。D.C.(DC_MARK)を含むペアは対象外。
// 各値も対象に含めるのは、D.C. の行にしか現れない値(例: A=a1 のとき B は D.C.)が、
// ペアを 1 つも持たず、結果から落ちるのを防ぐため
function rowPairs(row) {
  const keys = [];

  for (let i = 0; i < row.length; i++) {
    if (isDc(row[i])) continue;

    keys.push(valueKey(i, row[i]));

    for (let j = i + 1; j < row.length; j++) {
      if (isDc(row[j])) continue;

      keys.push(pairKey(i, row[i], j, row[j]));
    }
  }

  return keys;
}

function generatePairwise(data) {
  if (data.ids.length < 2) {
    alert("ペアワイズには条件が2つ以上必要です");
    return;
  }

  const candidates = removeDuplicateRows(
    applyRules(data, cartesianProduct(data.values)),
  );

  if (candidates.length > PAIRWISE_LIMIT) {
    alert(
      `制約適用後の候補が ${candidates.length.toLocaleString()} 件あり、ペアワイズの計算には多すぎます。\n条件や値を減らしてください。`,
    );
    return;
  }

  const pairsOf = candidates.map(rowPairs);

  // 制約で組めないペアは最初から対象に含めない(無限ループ防止)
  const uncovered = new Set();

  pairsOf.forEach((keys) => keys.forEach((k) => uncovered.add(k)));

  const used = new Array(candidates.length).fill(false);
  const result = [];

  while (uncovered.size > 0) {
    let best = -1;
    let bestScore = 0;

    for (let r = 0; r < candidates.length; r++) {
      if (used[r]) continue;

      let score = 0;

      for (const k of pairsOf[r]) {
        if (uncovered.has(k)) score++;
      }

      if (score > bestScore) {
        best = r;
        bestScore = score;
      }
    }

    if (best < 0) break;

    used[best] = true;
    result.push(candidates[best]);
    pairsOf[best].forEach((k) => uncovered.delete(k));
  }

  render(data.headers, result);
}
