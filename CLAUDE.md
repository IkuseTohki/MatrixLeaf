@AGENTS.md

# Claude Code 固有の事柄

- 共通のルールは、上で取り込んだ `AGENTS.md` にある。ここには、Claude Code に固有の事柄だけを書く。
- スラッシュコマンド `/verify`・`/review` は、`.claude/commands/` にある。本文は `docs/ai/` に置いてあり、ここのファイルは、そこを読ませるだけ。
- 実行を許可・拒否するコマンドは、`.claude/settings.json` で決めている(`git push` と `rm -rf` は拒否)。
- 個人用の指示は `CLAUDE.local.md` に書く(`.gitignore` で除外済み。コミットしない)。
