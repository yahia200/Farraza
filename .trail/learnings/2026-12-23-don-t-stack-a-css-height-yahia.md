---
title: "Don't stack a CSS height transition on the animated collapsible panels"
author: Yahia
date: 2026-12-23
standing: true
id: l-b2ee5b7d
scope: repo
status: active
src: init-sessions
touches:
  - "apps/web/components/ui/collapsible.tsx#CollapsibleContent"
---

## Watch out
- Collapsibles jumped before closing because the JS-animated panel and the leftover CSS transition both animated height.
- In the code: `CollapsibleContent` is Animate UI's panel, which animates height in JS. Don't add `COLLAPSIBLE_PANEL_CLASS` or other CSS height transitions to it. Same applies to anything Animate UI/Motion animates.

_From past Claude sessions here, Dec 23._
