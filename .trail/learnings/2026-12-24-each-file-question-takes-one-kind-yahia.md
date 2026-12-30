---
title: "Each file question takes one kind of file, so each kind can have its own size limit"
author: Yahia
date: 2026-12-24
branch: staging
cost: { minutes: 16, tokens: 43942 }
id: l-1709d368
scope: repo
status: active
src: agent
touches:
  - ".scratch/limits-audit/spec.md"
---

## Decided
A file question accepts exactly one kind (document, image, video or audio), each with its own suggested and maximum size. The owner wants every limit enforced on its own and documents kept small. It stays a single question type rather than four, because that changes much less code. With no users yet, limits could be lowered without a migration.

## Tried and ruled out
Letting a mixed question take the largest accepted kind's maximum (a large document would get through). Checking each upload against its own kind inside a mixed question (more code). Three groups with video and audio together (the owner meant four). Lowering the stored CV text cap was offered and declined, since the CV file size already bounds it.

## Watch out
Agreed on 2026-12-25 but not yet built. Test data with a mixed question must be fixed before that form can be saved again.

In the code: the spec is .scratch/limits-audit/spec.md (document 5/20 MB, image 10/20, video 100/100, audio 10/25).
