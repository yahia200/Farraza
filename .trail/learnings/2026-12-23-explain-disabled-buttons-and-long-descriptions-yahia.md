---
title: "Explain disabled buttons and long descriptions in tooltips, not visible text lines"
author: Yahia
date: 2026-12-23
standing: true
id: l-d0f92686
scope: repo
status: active
src: init-sessions
touches:
  - "apps/web/components/disabled-reason.tsx#DisabledReason"
  - "apps/web/components/info-tooltip.tsx#InfoTooltip"
---

## Decided
- The team made a UI rule to cut visible reasoning text. Disabled-button reasons and long section descriptions go in tooltips or a "?" info tooltip. Only short notes like limits stay visible.
- In the code: Use `DisabledReason` wrapper (focusable span as tooltip trigger) for disabled buttons, and `InfoTooltip` ("?" beside heading) for long descriptions. Rules are recorded in `.claude/rules/web.md`. Don't use `focusableWhenDisabled`; Base UI Toggle lacks it.

_From past Claude sessions here, Dec 23._
