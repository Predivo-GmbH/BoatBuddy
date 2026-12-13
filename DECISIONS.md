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
