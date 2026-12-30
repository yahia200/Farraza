---
title: "A table inside a card sits flush against the card's edges"
author: Yahia
date: 2026-12-24
branch: main
cost: { minutes: 1, tokens: 1266 }
id: l-314dc3ad
scope: repo
status: active
src: agent
---

## Decided
No margin between the applications table and the card that holds it, because the user asked for it: the table had its own rounded frame inside a padded card. The table runs edge to edge, with one line under the card heading, and the first column lines up with that heading because the outer cells take the card's padding. A table that stands on its own page keeps its rounded border, because there is no card to frame it.

## Watch out
The loading placeholder has to use the same flush shape, otherwise the page jumps when the data arrives.

In the code: pass `flush` to `DataTable` and its skeleton; the card takes `pb-0` and `CardContent` `px-0`. Classes in `apps/web/components/data-table/frame.ts`.
