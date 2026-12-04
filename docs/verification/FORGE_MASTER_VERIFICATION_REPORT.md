# FORGE independent recovery audit

The source baseline is `00d4dc623eb10f33e090693c31232fbbb6c49ad9`. The recovery checkout and local `origin/main` pointed to this commit at inspection. The tracked tree at the recovery checkout had no edits. The untracked master asset archive and directory remain in that checkout. The original login view, header and four assets under `forge-app/assets/auth/` trace to `64119e7`. The recovered commit has no Flutter changes relative to its parent.

Workstream A runs in the separate `codex/forge-workstream-a` worktree. The former Codex branch is eight commits ahead of the recovery source and differs across 35 Flutter, 19 backend, six owner web and two documentation files. It was inspected as historical evidence and was not merged. Antigravity is the historical source. Codex owns backend and integration and OpenCode DeepSeek owns Flutter and visual acceptance.

| Recovery check | Status | Evidence |
| --- | --- | --- |
| Historical checkpoint and tracked source | IMPLEMENTED AND VERIFIED | Git references and tree compared. |
| Original login and tracked assets | IMPLEMENTED AND VERIFIED | Source and four original files present. Exact visual acceptance belongs to OpenCode. |
| Authentication, role gates and offline core | PARTIALLY IMPLEMENTED | Member authentication and vault tests pass. Baseline private coaching authorization has a separate defect. |
| Database | IMPLEMENTED AND VERIFIED | Clean PostgreSQL `forge_test` applied all 10 migrations at the baseline. |
| iOS readiness | IMPLEMENTED BUT UNVERIFIED | iOS source exists. `xcode-select -p` reports CommandLineTools, and the host has no full Xcode installation. |

Read the [owner phases](OWNER_FEATURE_MATRIX.md), [client features](CLIENT_FEATURE_MATRIX.md), [trainer features](TRAINER_FEATURE_MATRIX.md), [defect register](DEFECT_REGISTER.md), [test evidence](TEST_EVIDENCE.md) and [integration contract](API_INTEGRATION_MATRIX.md). Build results apply to the recovered checkpoint. Phase acceptance requires the individual functional gates.
