// 入力の検証(画面に依存しない純粋な関数)
// カードの警告・「チェック実行」・JSON 読込で共用する。
// 方針: 入力は勝手に変えない。問題を見つけて知らせ、ユーザーに直してもらう。

const NUMBER_TEXT = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const FULLWIDTH_SEPARATOR = /[\u3001\uFF0C]/; // 全角の「、」「,」
const CONTROL_CHAR = /[\u0000-\u001F\u007F]/; // D.C. の内部表現(DC_MARK)が制御文字を含むため、値には使えない

// 値一覧の入力(カンマ区切り)を値の配列にする。getConditions() と同じ規則
function splitValues(text) {
  return text
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

// 値の一覧を、メッセージ用に短くまとめる
function listText(values, max = 5) {
  const shown = values.slice(0, max).join("、");

  return values.length > max ? `${shown} ほか${values.length - max}件` : shown;
}

/**
 * 条件の入力を検査する。
 * @param {{id:string,name:string,type:string,valuesText:string}[]} list getConditionsRaw() の結果
 * @returns {{conditionId:string,index:number,name:string,field:"name"|"values",
 *   level:"error"|"warn"|"info",kind:string,text:string,card:boolean}[]}
 *   card=false は、カードには出さず、チェック結果にだけ出す(情報)
 */
function validateConditions(list) {
  const issues = [];
  const names = list.map((c) => c.name.trim());

  list.forEach((c, index) => {
    const name = names[index];
    const values = splitValues(c.valuesText);
    const add = (field, level, kind, text, card = true) =>
      issues.push({
        conditionId: c.id,
        index,
        name,
        field,
        level,
        kind,
        text,
        card,
      });

    // 未入力の条件は、生成・チェックの対象にならない(カードでは、入力欄を離れてから表示する)
    if (!name && !values.length) {
      add(
        "name",
        "warn",
        "incomplete",
        "条件名と値が未入力です(この条件は無視されます)",
      );
    } else if (!name) {
      add(
        "name",
        "warn",
        "incomplete",
        "条件名が未入力です(この条件は無視されます)",
      );
    } else if (!values.length) {
      add(
        "values",
        "warn",
        "incomplete",
        "値が未入力です(この条件は無視されます)",
      );
    }

    if (name && names.filter((n) => n === name).length > 1) {
      add(
        "name",
        "warn",
        "duplicate-name",
        `条件名「${name}」が重複しています`,
      );
    }

    if (FULLWIDTH_SEPARATOR.test(c.valuesText)) {
      add(
        "values",
        "warn",
        "fullwidth-separator",
        "全角の区切り(、 ,)が含まれています。1つの値として扱われます。区切りは半角のカンマ(,)です",
      );
    }

    // 制御文字は、D.C. の内部表現と衝突しうるため、値に使えない
    if (values.some((v) => CONTROL_CHAR.test(v))) {
      add(
        "values",
        "warn",
        "control-char",
        "使えない文字(制御文字)が含まれています。取り除いてください",
      );
    }

    const dup = [...new Set(values.filter((v, i) => values.indexOf(v) !== i))];

    if (dup.length) {
      add(
        "values",
        "warn",
        "duplicate-value",
        `値が重複しています: ${listText(dup)}(重複は1つにまとめて生成されます)`,
      );
    }

    const pipe = values.filter((v) => v.includes("|"));

    if (pipe.length) {
      add(
        "values",
        "warn",
        "pipe",
        `値に | が含まれています: ${listText(pipe)}。制約ルールの OR の区切りと衝突し、IF で指定できません`,
      );
    }

    if (c.type === "number") {
      const bad = values.filter((v) => !NUMBER_TEXT.test(v));

      if (bad.length) {
        const hint = bad.some((v) => /[０-９]/.test(v))
          ? "(全角数字は半角にしてください)"
          : "";

        add(
          "values",
          "warn",
          "not-number",
          `数値として読めない値があります: ${listText(bad)}${hint}`,
        );
      }

      const zero = values.filter((v) => /^[+-]?0\d/.test(v));

      if (zero.length) {
        add(
          "values",
          "info",
          "leading-zero",
          `先頭が 0 の値(${listText(zero)})は、= では文字列として、> などでは数値として比較されます`,
          false,
        );
      }
    }
  });

  return issues;
}

const IMPORT_TYPES = ["list", "number", "string"];
const IMPORT_OPERATORS = ["=", "!=", ">", ">=", "<", "<="];
const IMPORT_ACTIONS = ["DC", "FIX", "EXCLUDE"];

/**
 * JSON 読込の前に、構造を検査する。問題がなければ空の配列。
 * version 1(条件名で参照)と version 2(ID で参照)の両方に対応する。
 */
function validateImport(json) {
  const v1 = (json.version ?? 1) < 2;
  const problems = [];
  const bad = (path, msg) => problems.push(`${path}: ${msg}`);
  const isStr = (x) => typeof x === "string";
  const isNumOrNull = (x) =>
    x === null ||
    x === undefined ||
    (typeof x === "number" && Number.isFinite(x));
  const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);

  if (!Array.isArray(json.conditions)) {
    bad("conditions", "配列ではありません");
  } else {
    const ids = new Set();

    json.conditions.forEach((c, i) => {
      const at = `conditions[${i}]`;

      if (!isObj(c)) return bad(at, "オブジェクトではありません");
      if (!isStr(c.name)) bad(`${at}.name`, "文字列ではありません");
      if (!IMPORT_TYPES.includes(c.type))
        bad(
          `${at}.type`,
          `${JSON.stringify(c.type)} は使えません(list / number / string)`,
        );
      if (!Array.isArray(c.values) || !c.values.every(isStr))
        bad(`${at}.values`, "文字列の配列ではありません");
      if (!v1) {
        if (!isStr(c.id) || !c.id) bad(`${at}.id`, "ID がありません");
        else if (ids.has(c.id))
          bad(`${at}.id`, `ID「${c.id}」が重複しています`);
        else ids.add(c.id);
      }
    });
  }

  const refKey = v1 ? "name" : "conditionId";

  if (json.boundaries !== undefined) {
    if (!Array.isArray(json.boundaries)) {
      bad("boundaries", "配列ではありません");
    } else {
      json.boundaries.forEach((b, i) => {
        const at = `boundaries[${i}]`;

        if (!isObj(b)) return bad(at, "オブジェクトではありません");
        if (!isStr(b[refKey])) bad(`${at}.${refKey}`, "文字列ではありません");
        if (!isNumOrNull(b.min)) bad(`${at}.min`, "数値ではありません");
        if (!isNumOrNull(b.max)) bad(`${at}.max`, "数値ではありません");
      });
    }
  }

  if (json.rules !== undefined) {
    if (!Array.isArray(json.rules)) {
      bad("rules", "配列ではありません");
    } else {
      const ifKey = v1 ? "condition" : "conditionId";

      json.rules.forEach((r, i) => {
        const at = `rules[${i}]`;

        if (!isObj(r)) return bad(at, "オブジェクトではありません");
        if (!Array.isArray(r.ifs)) bad(`${at}.ifs`, "配列ではありません");
        if (!Array.isArray(r.thens)) bad(`${at}.thens`, "配列ではありません");

        (Array.isArray(r.ifs) ? r.ifs : []).forEach((c, k) => {
          const p = `${at}.ifs[${k}]`;

          if (!isObj(c)) return bad(p, "オブジェクトではありません");
          if (!isStr(c[ifKey])) bad(`${p}.${ifKey}`, "文字列ではありません");
          if (!IMPORT_OPERATORS.includes(c.operator))
            bad(`${p}.operator`, `${JSON.stringify(c.operator)} は使えません`);
          if (!isStr(c.value)) bad(`${p}.value`, "文字列ではありません");
        });

        (Array.isArray(r.thens) ? r.thens : []).forEach((t, k) => {
          const p = `${at}.thens[${k}]`;

          if (!isObj(t)) return bad(p, "オブジェクトではありません");
          if (!IMPORT_ACTIONS.includes(t.action))
            bad(
              `${p}.action`,
              `${JSON.stringify(t.action)} は使えません(DC / FIX / EXCLUDE)`,
            );
          else if (t.action !== "EXCLUDE" && !isStr(t[ifKey]))
            bad(`${p}.${ifKey}`, "文字列ではありません");
        });
      });
    }
  }

  return problems;
}
