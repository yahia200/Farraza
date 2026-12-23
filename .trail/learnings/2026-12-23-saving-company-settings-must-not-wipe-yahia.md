---
title: Saving company settings must not wipe an uploaded logo
author: Yahia
date: 2026-12-23
standing: true
id: l-e0b0aa70
scope: repo
status: active
src: init-sessions
---

## Watch out
- Review found a stale settings form could delete a newer logo on rename, and a pick-then-Remove path also lost the upload. The team made Save change the logo only if the user changed it.
- In the code: When touching logo handling in company settings forms, send a logo change only if the user touched it. The API reports whether the logo is an upload or a link. Re-test rename, pick-then-Remove and the two-tab stale-form case.

_From past Claude sessions here, Dec 23._
