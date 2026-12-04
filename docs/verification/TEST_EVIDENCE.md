# Recovery baseline test evidence

Baseline `00d4dc6`. npm and Flutter dependencies were prepared in the separate worktree. PostgreSQL 16 ran in a new temporary cluster on loopback port 55442 using database `forge_test`. The recovered Prisma schema uses PostgreSQL. Earlier SQLite instructions cannot run that schema.

| Check | Observation |
| --- | --- |
| Backend Prisma validate, generate, migrate deploy and migrate status | Schema valid. All 10 migrations applied. Schema up to date. |
| Backend TypeScript and Nest build | Both exited 0. |
| Backend unit `npm test -- --runInBand` | Five suites and 25 tests passed. |
| Backend E2E without a process JWT secret | 10 suites passed and Phase 7's six tests failed at bootstrap, 33 tests passed. A rerun with a disposable JWT secret passed 11 suites and all 39 tests. |
| Owner web lint, build and TypeScript | Exited 0. Lint reported an unoptimized image and unused inbox setter. |
| Flutter analysis `flutter analyze --no-pub` | Exited 0 without issues. |
| Flutter tests `flutter test --no-pub -j 2 --reporter expanded` | 27 passed. Includes 390×844 widgets, vault close and reopen, offline outbox replay and 401 handling. |
| Android | Baseline debug APK built. An isolated Workstream A APK installed and launched on Pixel 8 without replacing an existing package. |
| iOS | Command Line Tools selected. No full Xcode installation detected. |
