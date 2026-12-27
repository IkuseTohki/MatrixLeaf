"use strict";

// 静的な整合性チェック(npm run check)
// - HTML と JS の ID 参照、読み込むファイル、構文、スクリプトの読み込み順
// - 絵文字を使わない規約、グローバル名の衝突(window のプロパティと同名の宣言)

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const APP = path.join(ROOT, "app"); // 利用者に配布するフォルダ
const read = (p) => fs.readFileSync(path.join(APP, p), "utf8"); // app/ からの相対パス
const errors = [];
const warnings = [];
const fail = (msg) => errors.push(msg);

const html = read("index.html");
const jsFiles = fs
  .readdirSync(path.join(APP, "js"))
  .filter((f) => f.endsWith(".js"))
  .map((f) => `js/${f}`);
const css = read("css/style.css");

// 1. HTML の ID(重複なし)と、JS からの参照
const htmlIds = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const seen = new Set();

for (const id of htmlIds) {
  if (seen.has(id)) fail(`HTML の id が重複しています: ${id}`);
  seen.add(id);
}

// ルール編集ドロワーの中身は JS が生成する
const DYNAMIC_IDS = new Set([
  "ifArea",
  "thenArea",
  "ruleName",
  "ruleMemo",
  "rulePreview",
]);

for (const file of jsFiles) {
  const src = read(file);
  const refs = [
    ...src.matchAll(/getElementById\("([^"]+)"\)/g),
    ...src.matchAll(/\$\("([^"]+)"\)/g),
  ].map((m) => m[1]);

  for (const id of new Set(refs)) {
    if (!seen.has(id) && !DYNAMIC_IDS.has(id)) {
      fail(`${file}: HTML に存在しない id を参照しています: ${id}`);
    }
  }
}

// 2. 読み込むファイルの存在
const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(
  (m) => m[1],
);

for (const ref of [
  ...scripts,
  ...[...html.matchAll(/(?:href|src)="((?:css|img)\/[^"]+)"/g)].map(
    (m) => m[1],
  ),
]) {
  if (!fs.existsSync(path.join(APP, ref)))
    fail(`HTML が参照するファイルがありません: ${ref}`);
}

for (const file of jsFiles) {
  if (!scripts.includes(file))
    fail(`${file} が index.html で読み込まれていません`);
}

// 3. スクリプトの読み込み順(先に読み込まれている必要があるもの)
const ORDER = [
  ["js/ui.js", "js/icons.js"], // iconSvg は icons.js。constraints.js の読込時に使う
  ["js/icons.js", "js/constraints.js"],
  ["js/matrixleaf.js", "js/pairwise.js"],
  ["js/status.js", "js/autosave.js"], // 復元は history の初期状態より前
  ["js/autosave.js", "js/history.js"],
  ["js/history.js", "js/layout.js"],
];

for (const [before, after] of ORDER) {
  if (scripts.indexOf(before) > scripts.indexOf(after)) {
    fail(
      `読み込み順が不正です: ${before} は ${after} より前に読み込む必要があります`,
    );
  }
}

// 4. 構文
for (const file of jsFiles) {
  const r = spawnSync(process.execPath, ["--check", path.join(APP, file)], {
    encoding: "utf8",
  });

  if (r.status !== 0) fail(`構文エラー: ${file}\n${r.stderr}`);
}

// 5. 絵文字を使わない(アイコンは icons.js の SVG)
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u;

for (const [file, src] of [
  ["index.html", html],
  ["css/style.css", css],
  ...jsFiles.map((f) => [f, read(f)]),
]) {
  src.split("\n").forEach((line, i) => {
    if (EMOJI.test(line))
      fail(
        `${file}:${i + 1}: 絵文字が使われています(SVG アイコンを使ってください)`,
      );
  });
}

// 6. window のプロパティと同名のグローバル宣言(過去に history で衝突した)
const RESERVED =
  "history|location|name|status|top|parent|length|event|screen|document|window|self|frames|open|close|stop|focus|blur|print|alert|confirm|prompt|scroll|find";
const decl = new RegExp(`^(?:let|const|var|function)\\s+(${RESERVED})\\b`);

for (const file of jsFiles) {
  read(file)
    .split("\n")
    .forEach((line, i) => {
      if (decl.test(line))
        fail(
          `${file}:${i + 1}: window と衝突する名前をグローバルに宣言しています`,
        );
    });
}

// 7. 使われていない CSS クラス(警告のみ)
const usedIn = html + jsFiles.map(read).join("\n");
const classes = new Set(
  [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.([a-zA-Z][\w-]*)/g)].map(
    (m) => m[1],
  ),
);

for (const c of [...classes].sort()) {
  if (!usedIn.includes(c))
    warnings.push(`使われていない可能性がある CSS クラス: .${c}`);
}

// 10. 対応ブラウザ(Chrome/Edge 88 以降)より新しい機能を使わない
const TOO_NEW_JS = [
  [
    /\bstructuredClone\b/,
    "structuredClone(Chrome/Edge 98+)。cloneJson() を使う",
  ],
  [/\.at\(/, "Array/String の at()(92+)"],
  [/\bObject\.hasOwn\b/, "Object.hasOwn(93+)。hasOwnProperty を使う"],
  [/\.(findLast|findLastIndex)\(/, "findLast(97+)"],
  [/\.(toSorted|toReversed|toSpliced)\(/, "toSorted 等(110+)"],
  [/\bcrypto\.randomUUID\b/, "crypto.randomUUID(92+)。uid() を使う"],
  [/\bstatic\s*\{/, "クラスの static ブロック(94+)"],
  [/\(\?<[=!]/, "正規表現の後読み(lookbehind。Safari 16.4+)"],
];
const TOO_NEW_CSS = [
  [/:has\(/, ":has()(105+)"],
  [/@layer\b/, "@layer(99+)"],
  [/color-mix\(/, "color-mix()(111+)"],
  [/\b\d*\.?\d+(?:dvh|svh|lvh)\b/, "dvh/svh/lvh(108+)"],
  [/\bsubgrid\b/, "subgrid(117+)"],
];
const stripJsComments = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/\/\/.*$/gm, "");
const stripCssComments = (s) =>
  s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));

for (const [files, rules, strip] of [
  [jsFiles, TOO_NEW_JS, stripJsComments],
  [["css/style.css"], TOO_NEW_CSS, stripCssComments],
]) {
  for (const file of files) {
    strip(read(file))
      .split("\n")
      .forEach((line, i) => {
        for (const [re, what] of rules) {
          if (re.test(line))
            fail(`${file}:${i + 1}: 対応ブラウザより新しい機能です: ${what}`);
        }
      });
  }
}

// 8. バージョン: package.json と、ヘルプの表示(app/index.html)を一致させる
const pkg = JSON.parse(
  fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
);
const shown = html.match(/id="appVersion">([^<]+)</)?.[1];

if (shown !== `v${pkg.version}`) {
  fail(
    `バージョンが一致しません: package.json は v${pkg.version}、ヘルプの表示は ${shown ?? "(なし)"}`,
  );
}

// 9. .gitattributes: LICENSE・README・app/ は配布物から除外しない
const attrsPath = path.join(ROOT, ".gitattributes");

if (!fs.existsSync(attrsPath)) {
  fail(".gitattributes がありません");
} else {
  const lines = fs
    .readFileSync(attrsPath, "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

  let eolLf = false;

  for (const line of lines) {
    const [target, ...flags] = line.split(/\s+/);

    if (
      target === "*" &&
      flags.includes("text=auto") &&
      flags.includes("eol=lf")
    ) {
      eolLf = true;
    }

    const name = target.replace(/^\//, "").replace(/\/$/, "");

    if (
      flags.includes("export-ignore") &&
      ["LICENSE", "README.md", "app"].includes(name)
    ) {
      fail(
        `.gitattributes: ${name} は配布物に含める必要があります(export-ignore を外してください)`,
      );
    }
  }

  if (!eolLf) {
    fail(
      ".gitattributes に `* text=auto eol=lf` がありません(Windows で整形チェックが失敗します)",
    );
  }
}

// 10. AI 向けの指示: AGENTS.md を本体にし、AI 別のファイルは薄く保つ(内容をコピーしない)
if (!fs.existsSync(path.join(ROOT, "AGENTS.md"))) {
  fail("AGENTS.md がありません(AI 向けの指示の本体)");
}

const claudePath = path.join(ROOT, "CLAUDE.md");

if (fs.existsSync(claudePath)) {
  const claude = fs.readFileSync(claudePath, "utf8");

  if (!/^@AGENTS\.md\s*$/m.test(claude)) {
    fail(
      "CLAUDE.md が、先頭付近の `@AGENTS.md` で AGENTS.md を取り込んでいません",
    );
  }

  if (claude.split("\n").length > 40) {
    fail(
      "CLAUDE.md が長すぎます(共通ルールは AGENTS.md に書き、CLAUDE.md は Claude 固有の事柄だけにしてください)",
    );
  }
}

const commandsDir = path.join(ROOT, ".claude", "commands");

if (fs.existsSync(commandsDir)) {
  for (const f of fs
    .readdirSync(commandsDir)
    .filter((n) => n.endsWith(".md"))) {
    const body = fs.readFileSync(path.join(commandsDir, f), "utf8");
    const ref = body.match(/docs\/ai\/[\w-]+\.md/)?.[0];

    if (!ref) {
      fail(
        `.claude/commands/${f}: 本文は docs/ai/ に置き、ここからは参照だけにしてください`,
      );
    } else if (!fs.existsSync(path.join(ROOT, ref))) {
      fail(`.claude/commands/${f}: 参照先がありません: ${ref}`);
    }
  }
}

warnings.forEach((w) => console.warn("warn:", w));

if (errors.length) {
  errors.forEach((e) => console.error("error:", e));
  console.error(`\n${errors.length} 件の問題があります`);
  process.exit(1);
}

console.log(
  `OK: ${jsFiles.length} 個の JS / ${htmlIds.length} 個の id / ${scripts.length} 個のスクリプトを確認しました`,
);
