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


## Workstream A follow-up

- Chrome against a local QA API and the recovered Owner web build completed owner sign-in at 1440×920, opened the CRM, changed the theme, then opened CRM and inbox at 390×844. Both viewport and document widths were 390. No page exceptions or HTTP 5xx were seen on that journey.
- Pixel 8 ran `app.forgefitness.forge_app.workstreama`. The invalid password produced “The email, phone number, or password is incorrect.” The correct password entered the member shell. With “Keep me signed in” selected, the session survived an Android process stop and restart. There is separate Flutter offline vault evidence above.
- A second fresh `forge_test` database on port 55443 applied all 11 final migrations. `prisma migrate status` reported that the database schema is up to date. The Phase 8 focused E2E passed product and warehouse creation, scope restrictions, pagination, duplicate validation and creation audit records.
- `npm run test:e2e` with a `forge_dev` URL exited 1 before running any suite.
- Final backend TypeScript and Nest build exited 0. Unit tests passed 25 of 25. The full backend E2E run passed 41 of 41 across 13 suites on the fresh PostgreSQL cluster. The accounting suite recorded average journal insert latency of 5.09 ms and maximum 6.20 ms in its local fixture.
