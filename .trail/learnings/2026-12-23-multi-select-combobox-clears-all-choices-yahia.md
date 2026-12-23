---
title: Multi-select combobox clears all choices when Escape is pressed while closed
author: Yahia
date: 2026-12-23
standing: true
id: l-bdf00dde
scope: repo
status: active
src: init-sessions
---

## Watch out
- Base UI's multiple combobox clears every selection on Escape while closed, which in rating criteria would save an empty list.
- In the code: In the rating criteria combobox in job settings, keep the Escape handling that blocks clearing when the list is closed. Check this for any new multi-select combobox.

_From past Claude sessions here, Dec 23._
