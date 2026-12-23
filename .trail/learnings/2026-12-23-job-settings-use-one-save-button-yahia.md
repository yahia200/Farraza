---
title: "Job settings use one Save button, not a save per section"
author: Yahia
date: 2026-12-23
standing: true
id: l-36887fdf
scope: repo
status: active
src: init-sessions
touches:
  - "apps/web/components/dashboard/jobs/settings/settings-save.tsx#SettingsSaveProvider"
  - "apps/web/components/dashboard/jobs/settings/settings-save.tsx#useSettingsSection"
---

## Decided
- The team wanted a single Save changes bar. Sections still save as separate requests, so one can fail while others succeed.
- In the code: Sections register through `useSettingsSection` inside `SettingsSaveProvider` (`settings-save.tsx`). A failed section keeps its edits and shows the error. All-or-nothing would need a new API endpoint.

_From past Claude sessions here, Dec 23._
