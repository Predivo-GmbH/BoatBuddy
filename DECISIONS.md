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

## 2026-12-22 - deploys the web host did not answer: re-run on a fresh GitHub machine, automatically

- Chosen: a new workflow `.github/workflows/retry-unreachable-host.yml`. When a Deploy run of main fails ONLY in the
  lane's deploy job (`deploy-staging` on a push, `deploy` on a release), ONLY at its first step "Verify FTP credentials
  (fail fast on a stale secret)", and the log says "FTP connection failed (curl exit 28)", it re-runs the run's failed
  jobs - at most twice per run. It never re-runs when a newer Deploy run of the same kind exists, or when main moved
  past the commit with anything but documentation (so it can never put an older commit back on the site). Triggered by
  `workflow_run` (push runs, releases a person pressed) and by a schedule every 20 minutes (the releases
  release-when-green dispatches: GitHub starts no `workflow_run` for a run the workflow token started, measured
  22.12 on release 50953044562).
- Alternatives: (a) keep re-running by hand from a session each time (what happened 12.12 and 17.-22.12); (b) a
  second copy of the ~440-line deploy job as a fallback job on a fresh machine; (c) a longer connect timeout or more
  in-step retries; (d) uploading from a self-hosted machine; (e) asking Metanet why their host drops some GitHub
  addresses.
- Why: since 17.12 the web host does not answer 1 in 10 to 1 in 5 GitHub machines at all (fleet-probes), and a
  re-run draws a new machine, which is exactly what made 50849672920 green (attempt 4). (b) duplicates the release
  path; (c) does not help, the connection never opens from a dropped machine; (d) is forbidden for a public repo
  (SR-SUP-08); (e) is a message to an outside company, outside what a worker may send. The pre-flight is the deploy
  job's first step, so a failure there changed nothing, and a re-run repeats only what the run had already decided
  to ship.
