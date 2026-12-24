# Decisions

Technical decisions a session settled alone, with the alternatives it weighed.

## 2026-12-01 - react-router advisory: bump to 7.18.7, not the first fixed release

- Chosen: react-router-dom `^7.18.7` (react-router 7.18.7, the newest 7.x on npm today).
- Alternatives: the first fixed releases (react-router 7.18.5 / react-router-dom 7.18.4), or
  an entry in `scripts/audit-allowlist.json` arguing the advisories (SSR, turbo-stream
  deserializer, meta-refresh HTML) do not reach a Vite single-page app.
- Why: a fix exists, so an exception would not have been honest, and the release gate
  (`npm audit --omit=dev --audit-level=high`) does not read the allowlist anyway. The newest
  patch in the same minor line carries the fix plus later patch fixes. The only other package
  that moves is set-cookie-parser 2.7.2 -> 2.7.3, which react-router pulls in.

## 2026-12-07 - cross-spawn advisories: hand-edit the one lockfile entry to 7.1.2

- Chosen: change only the `node_modules/cross-spawn` entry in `package-lock.json` from 7.0.6 to
  7.1.2 (version, tarball URL, integrity; the tarball's sha512 was recomputed locally and matches).
  It clears GHSA-ghv9-86vm-4v8m (critical), GHSA-m6qr-m48x-3xhh and GHSA-w3gc-668g-rf8f (high),
  all fixed by 7.1.1. cross-spawn is dev-only here (eslint asks for `^7.0.6`), and 7.1.2 has the
  same dependencies and engines as 7.0.6.
- Alternatives: `npm update cross-spawn --package-lock-only`, or `npm audit fix`, or an
  `overrides` pin in `package.json`.
- Why: npm 11.6.2 on the Windows work PC rewrote unrelated entries when it updated the lock
  (it dropped the optional `@emnapi/core` and `@emnapi/runtime` entries and added `peer` flags),
  which could break `npm ci` on the Linux runners. eslint's range already admits 7.1.2, so an
  override would only add a pin to remove later. `npm audit fix` would also move the
  moderate-only eslint/vitest chain, which is outside this high+ alarm.

## 2026-12-13 - Supabase settings step: write the Data API setting only when it differs, and retry a temporary fault

- Chosen: `scripts/configure-auth.mjs` reads `/postgrest` first and PATCHes it only when it differs from
  the plan (the same rule the script already had for SSL enforcement). Any call that ends in a 5xx or in no
  answer is tried again after 10, 30 and 60 seconds, the two member lookups included. A 4xx stays final at
  once. Two writes are never repeated: `PUT /ssl-enforcement`, because it can restart Postgres, and the
  creation of the shared member.
- Alternatives: only re-run the failed release; only add the retry; move the settings step out of the release.
- Why: production release 48953445898 (attempt 3) stopped on one HTTP 500 from `PATCH /postgrest`, a write that
  normally changes nothing. The other Supabase steps of `deploy.yml` already try four times. A retry alone
  would keep every release dependent on that needless write; the read alone would leave the other calls with
  one try. Every value is still proven by a read, so nothing is accepted that was refused before.
- Not changed: the FTP login check that stopped attempts 1 and 2 of the same run. It already tries three times,
  and those failures were the path from single GitHub runners to the web host.

## 2026-12-21 - vite 8.3.5 -> 8.3.8 for GHSA-p4f5-76q4-ffq7, with only the lockfile entries the bump needs

- Chosen: raise the dev dependency floor to `vite ^8.3.8` and move the lock to vite 8.3.8, rolldown 1.2.19
  (and its 15 platform bindings, plus the `wasm32-wasi` binding it now lists), `@oxc-project/types` 0.156.0,
  postcss 8.5.35, source-map-js 1.3.0, `@napi-rs/wasm-runtime` 1.2.6, `@tybys/wasm-util` 0.10.5. This clears
  the critical "network-exposed dev server permits remote code execution" advisory (affects >=8.3.0 <8.3.7,
  published 2026-12-16). vite is build tooling only; nothing of it ships to customers.
- Alternatives: `vite ^8.4.5` (what a plain `npm install vite@^8.3.8` resolved to, a minor release);
  keep `^8.0.12` and move only the lock; an `overrides` pin.
- Why: 8.3.8 is the smallest patch release that is not affected; 8.4 is a feature release this alarm does not
  need. The floor goes up so a regenerated lock can never fall back into the affected range. npm 11.6.2 on the
  Windows work PC again dropped the optional `@emnapi/core` / `@emnapi/runtime` 1.11.3 entries (which
  `@tailwindcss/oxide-wasm32-wasi` needs) and added `peer` flags to ~30 unrelated entries; both were put back
  from the old lock so only the vite chain moves. Checked: `npm audit` 0 critical / 0 high, `npm ci`,
  `npm run build` and `vitest run` (404 passed) on the result.

## 2026-12-22 - parse5 8.0.1 -> 8.1.1 for GHSA-wp8c-jm64-5g84, lockfile only

- Chosen: move only the lock: parse5 8.0.1 -> 8.1.1 (the first patched release) and its one dependency
  entities 8.0.0 -> 9.0.0 (parse5 8.1.1 asks for `entities ^9.0.0`; nothing else in the tree uses entities).
  Clears the high "parse5: denial of service through incorrect low-surrogate pairing" advisory (>=7.0.0 <8.1.1)
  that `npm audit` now reports for BoatBuddy main. parse5 reaches the tree only through jsdom (dev, the test
  environment); nothing of it ships to customers.
- Alternatives: an `overrides` pin `parse5 >=8.1.1`; a plain `npm update parse5`; raising jsdom.
- Why: jsdom 29.1.1 already accepts `parse5 ^8.0.1`, so 8.1.1 is inside its range and no manifest change is
  needed. `npm update` with npm 11.6.2 on the Windows work PC again dropped the optional `@emnapi/core` entry
  and added `peer` flags to unrelated entries (same as 2026-12-21), so the two entries were edited by hand
  with the registry's own tarball URLs and integrity hashes. An override would outlive its reason; a jsdom
  bump moves far more than this alarm needs. Checked: `npm audit --package-lock-only` 0 critical / 0 high.

## 2026-12-23 - es-toolkit 1.47.0 -> 1.53.1 for GHSA-mc5p-3gj7-h877, lockfile only

- Chosen: move only the lock entry of es-toolkit to 1.53.1, the first patched release. Clears the high advisory
  "es-toolkit compat template compiles attacker-controlled options into executable source" (>=1.26.0 <1.53.1,
  published 2026-12-22) that the fleet dependency audit reported for BoatBuddy main on 2026-12-23. es-toolkit has
  no dependencies of its own, so nothing else moves.
- It reaches the tree only through recharts (the finance charts), so unlike vite and parse5 it is a runtime
  dependency.
- Alternatives: 1.53.2 or 1.54.0 (newer than the fix needs); an `overrides` pin; raising recharts.
- Why: recharts already accepts `es-toolkit ^1.39.3`, so 1.53.1 is inside its range and no manifest change is
  needed. An override would outlive its reason. The entry was edited by hand with the registry's own tarball URL
  and integrity hash, because npm 11.6.2 on Windows rewrites unrelated entries (see 2026-12-21).

## 2026-12-24 - a nightly the web host did not answer continues on a fresh GitHub machine, inside the same run

- Chosen: two spare jobs in `deploy.yml`, `gate-e2e-machine-2` and `gate-e2e-machine-3`, with the same steps as
  `gate-e2e` (one YAML anchor). They run only on the nightly, and only when all six tries of "Verify staging is alive"
  got no HTTP answer at all. Any HTTP answer keeps the run on its machine, which then needs a 200 within the six tries,
  as before. The last machine has no successor, so a host that is really down still turns the nightly red. On a release
  `gate-e2e` fails exactly as before.
- Alternatives: a re-run sent from outside the run (pull requests 64 and 66: their reviews found it could push out a
  waiting staging deploy); one reusable workflow for the steps (it renames the job that the release gate and the guards
  read); more tries on the same machine (they never help); one spare machine (19.12 needed the third).
- Why: BoatBuddy must use GitHub's own machines (SR-SUP-08), and only some of those get no answer from the web host.
  The canonical template (project-starter, `deploy-supabase-staged.yml.template`) gets the same jobs on its own staging
  tests, which run on a push there (Predivo-GmbH/project-starter#19). It has no nightly run of its own.
- Not covered: the staging deploy and the production release. Their upload jobs still go red on such a machine and need
  a re-run by hand (pull request 64).

## 2026-12-24 - the error report answers with less waiting, and the release test repeats a report that got no answer

- What happened: release run 51501213196 (b20998f) stopped at `e2e/staging/error-notice.spec.ts`. The staging logs show
  that `report-client-error` started in 22 ms and received both reports, but its database calls were slow: 2.2 + 0.8 +
  0.8 + 0.3 s on the first try, 4.1 s for the first call alone on the second. The app waits 4 s, then shows the pre-filled
  mail. In that night's nightly the same four calls took 1.7 s together.
- Chosen, in the function: Auth is no longer asked about the public key that a signed-out browser sends as its bearer (it
  is never a user; that call took 0.4 to 0.9 s), and for a signed-in caller the shared counter and the user lookup run at
  the same time. The caller address is still limited first, before anything else is asked. Limits, the stored row and the
  answers are unchanged.
- Chosen, in the test: when the report got no answer at all within the app's 4 s, the test does the step again, three
  times at most (helper `e2e/reported-in-time.ts`, with its own offline tests). An answer the screen could not use (an
  error, or a 200 without a reference) fails at once, and three silent tries in a row are red. Playwright's own second
  run is off for these two tests, so a broken answer followed by a good one can no longer pass.
- Alternatives: a longer wait in the app (a person would look at a spinner for longer, for a fault of the staging
  database); running the staging gates after the release tests instead of beside them (it makes every release slower and
  changes how releases are ordered); one SQL function for all steps (a migration, more than this needs).
- Not proven: that the staging gates running beside the release caused the slow minute. The timing fits.
