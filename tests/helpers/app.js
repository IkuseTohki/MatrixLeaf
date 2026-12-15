"use strict";

// MatrixLeaf を jsdom で起動するテスト用ヘルパー
// - 読み込み順は app/index.html の <script src> の並びをそのまま使う
// - クラシックスクリプトの top-level const/let は eval の外に出ないため、var に置換して評価する

const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const APP_DIR = path.join(ROOT, "app");
const HTML_PATH = path.join(APP_DIR, "index.html");

function scriptPaths(html) {
  return [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) =>
    path.join(APP_DIR, m[1]),
  );
}

/**
 * @param {object} [options]
 * @param {Record<string,string>} [options.storage] 起動前に localStorage へ入れる値
 * @param {boolean|((msg:string)=>boolean)} [options.confirm] confirm() の答え(既定: true)
 * @param {(w:Window)=>void} [options.setup] スクリプト読込前に window を加工する
 */
async function loadApp({ storage = {}, confirm = true, setup } = {}) {
  const raw = fs.readFileSync(HTML_PATH, "utf8");
  const dom = new JSDOM(raw.replace(/<script src="[^"]*"><\/script>/g, ""), {
    runScripts: "outside-only",
    pretendToBeVisual: true,
    url: "http://localhost/",
  });
  const w = dom.window;

  w.alerts = [];
  w.alert = (m) => w.alerts.push(m);
  w.confirms = [];
  w.confirmAnswer = confirm;
  w.confirm = (m) => {
    w.confirms.push(m);
    return typeof w.confirmAnswer === "function"
      ? w.confirmAnswer(m)
      : w.confirmAnswer;
  };

  for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
  if (setup) setup(w);

  for (const file of scriptPaths(raw)) {
    w.eval(fs.readFileSync(file, "utf8").replace(/^(const|let) /gm, "var "));
  }

  // アプリの DOMContentLoaded ハンドラ(先に登録済み)がすべて終わってから解決する
  await new Promise((resolve) =>
    w.document.addEventListener("DOMContentLoaded", resolve, { once: true }),
  );

  w.AUTOSAVE_DELAY_MS = 5; // テストを速くする
  w.TYPING_IDLE_MS = 30;

  return w;
}

const $ = (w, id) => w.document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fire = (w, el, type = "input") =>
  el.dispatchEvent(new w.Event(type, { bubbles: true }));

// jsdom の別 realm のオブジェクトを、assert で比較できる形にする
const plain = (x) => JSON.parse(JSON.stringify(x));

// 条件・制約・境界値をまとめて設定する(条件の ID は t0, t1, ... になる)
function setModel(w, { conditions = [], rules = [], boundaries = [] } = {}) {
  const list = conditions.map((c, i) => ({
    id: c.id ?? `t${i}`,
    name: c.name,
    type: c.type ?? "list",
    valuesText: c.values.join(","),
  }));

  w.loadConditionsRaw(list);
  w.loadBoundaries(boundaries);
  w.loadRules(rules);
  w.recordHistory("テスト用モデル");

  return list.map((c) => c.id);
}

// 「生成」を押す(方式: "full" | "pairwise")
function generate(w, mode = "full") {
  w.document.querySelector(`[data-mode="${mode}"]`).click();
  $(w, "full").click();
}

const rule = (ifs, thens, extra = {}) => ({
  name: "",
  memo: "",
  enabled: true,
  ifs,
  thens,
  ...extra,
});

module.exports = { loadApp, $, sleep, fire, plain, setModel, generate, rule };
