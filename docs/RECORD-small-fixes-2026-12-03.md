# BoatBuddy small fixes — 2026-12-03

Scope: Roger's five approved changes in `fix/einnahmen-clarity-news-delete-2026-12-03`.
Claude owns the existing work-board claim; the reviewer commits. No board/MCP calls,
installs, commits, pushes, deployments, schema/migration or access-code changes.

## Implementation progress

- Shared contribution classification preserves the income table's standard-amount/on-the-first rule (CHF 300 through 2023, CHF 400 afterwards). Grid cells and totals now use the same classification.
- Contribution footer separates monthly and special amounts; Jan's visible start comes from the shared `FAHRER_START` definition.
- One due-date helper applies the first-of-month rule with the existing membership start. Grid badge and cells use it; future years have their own badge.
- Search/read of Dashboard `OffenePostenCard`, `useBeitraege`, `useAbrechnung` and contribution consumers found no other outstanding-contribution calculation. Dashboard open items count expense reimbursements and guest deposits only.
- News confirmation describes the four specified cascades; generic text remains for missing/unknown sources. Existing entry date and title (including any amount) supply context without more queries. Source ID is required, matching the cascade's null guard.
- Maintenance distinguishes an empty list from existing, completed tasks.

Regression tests and registry notes added. Existing E2E text assertions updated.
Validation: `npm.cmd run lint` passed (exit 0, no warnings/errors). PowerShell blocks
`npm.ps1`, so the equivalent `.cmd` launchers are used without changing system policy.
`npx.cmd vitest run` passed: 354 passed, 0 failed, 13 skipped (367 tests);
18 files passed, 1 skipped (19 files), duration 27.30 s. Includes 33 new regression tests.
`npm.cmd run build` passed (exit 0): TypeScript and Vite, 3,331 modules,
Vite build duration 2.13 s. Vitest/build emitted the existing configuration warning
about `__dirname` and future native config loading; no config change was needed.
Registry rows verified: 74 E2E covered,
3 unit-only, 5 uncovered = 82. UTF-8 scan found no mojibake in the changed UI/tests.
Do not run Playwright suites per Roger.

## Handoff

All five changes implemented. Four new test files add 33 regression cases (13 helper,
7 contribution UI, 9 news confirmation, 4 maintenance). Existing assertions in
`e2e/critical-path.spec.ts` updated; Playwright suites deliberately not run.
`git diff --check` passed. Final status contains only the implementation, tests and docs
for this task; schema/migrations and access/password files have no diff.
Changes remain uncommitted for the reviewer on the requested branch.

No classification-rule change. Confirmation context uses the original title verbatim
to retain any amount without parsing editable text, and labels the date as the entry date.
A known type with no source ID uses the generic dialog, matching the SQL cascade guard.
