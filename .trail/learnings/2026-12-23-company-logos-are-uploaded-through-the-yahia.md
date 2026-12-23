---
title: Company logos are uploaded through the API into a separate public bucket at a fixed path
author: Yahia
date: 2026-12-23
standing: true
id: l-8d6f126f
scope: repo
status: active
src: init-sessions
touches:
  - docs/db-schema.md
---

## Decided
- After weighing direct browser upload, the team chose upload via the web app to the API, which validates and overwrites one file per company. Direct upload would overwrite the live logo before checking, and the session cookie doesn't reach the API's own address.
- In the code: Path is `<companyId>/logo` in the public bucket, with `?v=<logo_uploaded_at>` for cache busting. Prod needs `S3_PUBLIC_BUCKET` and `S3_PUBLIC_URL` (https) or the API won't boot. See ADR-0009 and `docs/db-schema.md` §9. Only RustFS was tested.

_From past Claude sessions here, Dec 23._
