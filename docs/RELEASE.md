# リリース手順

バージョンは `v0.1.0` のような **セマンティックバージョニング**(メジャー.マイナー.パッチ)で付ける。
安定するまでは `v0.x`。安定したと判断した時点で `v1.0.0` にする。

## 仕組み

- `v*` のタグを push すると、`.github/workflows/release.yml` が自動で次を行う。
  1. タグと `package.json` のバージョンが一致するか確認
  2. `npm run verify`(静的チェック・整形チェック・テスト)
  3. `app/` だけを固めた `MatrixLeaf-vX.Y.Z.zip` を作成(展開すると `MatrixLeaf/` フォルダになる)
  4. GitHub のリリースを作成し、ZIP を添付(リリースノートは自動生成)
- GitHub が自動で付ける「Source code」の ZIP は、`.gitattributes` の `export-ignore` により、
  `tests/` `scripts/` `docs/` や設定ファイルを含まない(`app/` と LICENSE と README は残る)。
  `git clone` には影響しない。

## 手順

1. 動作確認を済ませ、変更をすべてコミットする。
2. バージョンを **2 か所**で更新する(`npm run check` が一致を検査する)。
   - `package.json` の `version`(`npm version` は使わず手で書き換える。`package-lock.json` の先頭の `version` も同じ値にする)
   - `app/index.html` の `id="appVersion"` の表示(`v` 付き)
3. `npm run verify` が通ることを確認し、「リリース vX.Y.Z」のようなメッセージでコミットする。
4. タグを付けて push する。

   ```sh
   git tag v0.1.0
   git push origin main v0.1.0
   ```

5. Actions の「Release」が成功したら、Releases ページで ZIP と、自動生成されたリリースノートを確認する。
   必要ならリリースノートを編集する。

## ZIP の中身を事前に確認する

```sh
git archive --format=zip --prefix=MatrixLeaf/ -o /tmp/MatrixLeaf.zip HEAD:app
unzip -l /tmp/MatrixLeaf.zip     # index.html / css / js / img だけが入っていること
```

## Actions を使わずに手動でリリースする場合

```sh
git archive --format=zip --prefix=MatrixLeaf/ -o MatrixLeaf-v0.1.0.zip HEAD:app
gh release create v0.1.0 MatrixLeaf-v0.1.0.zip --generate-notes --verify-tag
```

## 注意

- **公開したタグ名は使い回さない。** 間違えたときは、バージョンを上げて出し直す。
- GitHub の「不変リリース」(公開後に添付ファイルの変更・タグの移動を禁止する機能)は、現在は使っていない。
  使う場合は、ドラフトで作成 → ファイルを添付 → 公開の順にする必要があり、この手順書とワークフローを見直す。
- 自動保存データの形式(`matrixleaf.autosave` の `v`)や JSON の `version` を変えるリリースでは、
  移行処理とテストを必ず含める。
