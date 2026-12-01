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
