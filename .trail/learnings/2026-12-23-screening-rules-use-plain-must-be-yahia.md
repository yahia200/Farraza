---
title: "Screening rules use plain \"must be\" wording for ordinary HR users"
author: Yahia
date: 2026-12-23
standing: true
id: l-5da56359
scope: repo
status: active
src: init-sessions
touches:
  - apps/web/components/dashboard/jobs/settings/screening-rules-editor.tsx
---

## Decided
- The old wording made a Yes/No rule read backwards (it rejected people who answered No) and used double negatives. The team picked "The answer must be ... Otherwise Reject/Flag the application".
- In the code: Keep the rule phrasing in `apps/web/components/dashboard/jobs/settings/screening-rules-editor.tsx`: "must" is part of the sentence, and the connector is "Otherwise", not "If it isn't". Saving and checking logic is unchanged.

_From past Claude sessions here, Dec 23._
