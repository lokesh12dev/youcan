# GEMINI.md — YOUCAN instructions for Gemini agents

You are working in `/Users/m.lokesh/Desktop/youcan` on **YOUCAN** (formerly
FORGE FITNESS), a connected Client / Trainer / Owner fitness platform.

## Read before acting

1. `AGENTS.md` — universal engineering rules and hard invariants.
2. `docs/YOUCAN_MASTER_SPEC.md` — authoritative consolidated product spec.
3. `IMPLEMENTATION_STATUS.md` — what exists, with honest statuses and evidence.
4. `FORGE_V4_EXECUTION_STATE.md` — continuation ledger: checkpoint, verified
   work, known failures, next task.
5. Supporting detail as needed: `MASTER_BLUEPRINT.md`,
   `YOUCAN_V5_MASTER_SPEC.md`, `app.md`, `cloud.md`, `docs/owner/`,
   `docs/integrations/`, `docs/verification/`.

## Verify actual state

Before implementing, inspect the real repository:

```bash
git status --short
git branch --show-current
git log -12 --oneline
df -h /System/Volumes/Data
```

Never trust a report over the source tree. Do not restart completed work.

## Continue the next unfinished requirement

- Find the highest-impact unfinished requirement in the spec + ledger.
- Preserve all existing implementation; investigate before overwriting.
- Build a complete vertical slice: backend contract → UI → persistence →
  targeted verification → ledger update.
- Prefer Workout Programs and the professional Workout Engine after any
  genuinely blocking defects (see the V9.0 roadmap in the master spec).
- Keep building after the first slice; do not ask the user to re-approve the
  already approved scope.

## Maintain verified GitHub checkpoints

- Active branch: `gemini/v9-master-construction`.
- Commit coherent groups; push normally; verify the remote SHA matches.
- Never force-push, never touch `main`, never auto-merge to production.
- Never commit secrets, private records, dumps or build output.
- If a push fails, keep the local commit and record the blocker.

## Platform rules

Xcode-first with the existing iPhone 17 simulator. **Zero Android emulators.**
One heavy build at a time; protect disk space and never delete source, Git
history, databases, approved media, signing credentials or toolchains.

## Honesty

Use only the official statuses. Do not claim tests you did not run passed.
Do not fabricate data, media, pose landmarks, AI results or financial effects.
