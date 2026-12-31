# Fit more into the free tier: decisions

Session of 2026-12-31. The goal: get more use out of the free plans, Neon above all, before paying for anything.

No code was changed in this session. Yahia answered every topic below, so nothing on the list is still open. How to build it: [spec.md](spec.md).

## At a glance

| #   | Topic                                | Decision                                         | State                     |
| --- | ------------------------------------ | ------------------------------------------------ | ------------------------- |
| 1   | CV vectors                           | Stop storing them                                | Decided, not built        |
| 2   | Neon's maximum size                  | 0.5 CU on the main database                      | Done by Yahia in Neon     |
| 3   | Public page cache                    | One week, plus three fixes                       | Decided, not built        |
| 4   | Vectors of old Requirements versions | Delete them, together with 1                     | Decided, not built        |
| 5   | File size limits                     | Video 25 MB, documents and images 10 MB          | Decided, not built        |
| 6   | Upload files only on Send            | Yes, with clear progress; autofill keeps working | Decided, not built        |
| 7   | Applications per Job                 | Keep the planned 200                             | Decided, limit not built  |
| 8   | Open Jobs per Company                | No limit                                         | Decided, nothing to build |

## What uses up the free plan

- **Compute: 100 CU-hours a month**, which is size multiplied by hours awake. The database falls asleep 5 minutes after the last query, so every separate wake-up costs at least those 5 minutes. All databases of the Neon project share the 100. ([Neon plans](https://neon.com/docs/introduction/plans#compute))
- **Storage: 1 GB.** At the limit, saving new data fails.
- **Faster queries are not the goal.** What counts is how often the database wakes up, not how long a query takes.

December, with Yahia as the only visitor: 28 wake-ups, 11.4 hours awake, 2.9 CU-hours. That is about 24 minutes per wake-up. Some of them may have been development work. It shows that a few brief visits already cost a lot. It says nothing about how the database behaves under load.

## Decided

### 1. Stop storing CV vectors

Scoring makes the vectors, saves the score and throws the vectors away. A Re-check makes them again from the saved CV text.

- **Why:** they are about 107 KB of the roughly 114 KB an Application takes. By that estimate, 1 GB holds about 9,400 Applications with them and very roughly 150,000 without.
- **Ranking does not change.** It reads the saved keyword counts and the saved score, never the vectors. The CV file and its text stay too.
- **The cost:** Re-checks get slower, and use about 1 to 2 of Cloudflare's 10,000 free neurons a day per CV.

Rejected options, consequences and what the build has to handle: [ADR-0011](../../docs/adr/0011-cv-vectors-are-not-stored.md).

### 2. Cap Neon's size at 0.5 CU

Yahia set the maximum of the main database (`ep-steep-mud-b9kqlxiy`) to 0.5 CU. It was 2.

- **Why:** a heavy moment can no longer use up the month quickly. 100 CU-hours now last at least 200 hours awake. At 2 CU it could have been 50. At the smallest size, 0.25 CU, they last 400.
- **The cost:** a real rush of visitors gets less power. If pages feel slow under load, raise it again.
- **It is a safety net, not a saving:** the database has hardly ever grown past 0.25 CU.
- **Left as it is:** the second database (`ep-spring-bonus-b90gyne5`) still has a maximum of 2. It has not been used since 23 December, but it shares the same 100 CU-hours.

Where the setting is: [Neon, "Enable autoscaling for a compute"](https://neon.com/docs/guides/autoscaling-guide#enable-autoscaling-for-a-compute).

### 3. Cache public pages for one week, and fix three missed refreshes

**The cache.** The public pages (Company page, apply page and branding) are kept for one hour today. A visit after that asks the database again, for every open Job, even when the person only looks. That becomes one week: `cacheLife('weeks')` in `apps/web/lib/public-jobs.ts`.

- **Why:** the simulated ceiling goes from about 50 to about 130 Applications a day (see "How sure are the numbers").
- **Edits in the app still show on the next load.** After a save, the app calls `updateTag`, which throws the cached page away. This already works today. Moving around inside the site can still show a copy up to 5 minutes old, as it can now.
- **The cost:** a change made straight in the database can take a week or more to show, because the first visit after a week still gets the old page while a new one is made.
- **Why not 30 days (`max`):** a missed refresh would stay wrong for that long. A week costs at most about 4 awake hours a month with 10 active Jobs.
- **Detail to confirm when building:** keep "not found" answers at one hour, so a wrong one does not stay for a week.

**The three fixes.** Sometimes a save works but its reply is lost, for example in a timeout. Opening, closing and publishing a Job refresh the public page even then. These three refresh only after a clear success:

| Action                            | Function                                                       |
| --------------------------------- | -------------------------------------------------------------- |
| Edit a Job's title or description | `updateJob` in `apps/web/app/actions/jobs.ts`                  |
| Change a Company's name or color  | `updateCompanySettings` in `apps/web/app/actions/companies.ts` |
| Upload a logo                     | `uploadCompanyLogo` in `apps/web/app/actions/companies.ts`     |

Today the one-hour limit hides this. With a week it would not, so **the fixes must ship before the longer cache, or together with it**. The pattern to follow is `refreshAfterStatusChange` in `apps/web/lib/public-jobs.ts`. One thing to check: `refreshesPublicPages` in `@repo/shared` does not count 413 (file too large) as a refusal, and a logo upload can answer that.

Docs, in `apps/web/node_modules/next/dist/docs/app/api-reference/functions/`: `cacheLife.md` ("Preset cache profiles" and "Conditional cache lifetimes") and `updateTag.md`.

### 4. Delete the vectors of old Requirements versions

Built together with decision 1. Only the vectors of a Job's current Requirements version are kept (`requirement_embeddings`).

- **Why:** each old version can hold up to about 59 KB (10 Requirements), nothing uses it once scoring has moved to a newer version, and nothing deletes it today.
- **What stays:** the old Requirements themselves (`job_requirement_versions`), and every saved score.
- **The cost:** none expected. The vectors can be made again from the Requirement's text.
- **Watch out when building:** a submit or a Re-check that started just before the change may still be working with the old version. If its vectors disappear halfway, scoring throws an error today ("No vector for a Requirement", `embedding-match.service.ts`). Such a run must end cleanly, and one that saves old vectors late must not leave them behind for good.
- **Existing rows** of old versions need one clean-up when this ships.

### 5. Lower the file size limits

The most a file question may allow. HR can always choose less.

| Kind                 | Now    | New       |
| -------------------- | ------ | --------- |
| Video                | 100 MB | 25 MB     |
| Documents and images | 20 MB  | 10 MB     |
| Audio                | 25 MB  | no change |
| The CV               | 5 MB   | no change |

- **Why:** without the vectors, the 10 GB of file storage (R2, shared with other projects) fills up first. One hundred videos of 100 MB would fill it; at 25 MB it takes about 400.
- **The cost:** 25 MB is a short video. A phone records roughly 60 to 130 MB a minute in full HD (from general knowledge, not measured), so about 10 to 25 seconds. 50 MB was the other option. If applicants run into the limit, raise it.
- **Existing forms:** a published form keeps its old limit and still takes the larger files. A form that allows more than the new limit can't be saved again until HR lowers that number. The form schema already answers with the allowed range ("Set a file size limit from 1 to 25 MB for video.").
- **Where:** `FILE_SIZE_MB` in `packages/shared/src/files.ts`. The number suggested for a new video question is 100 today and must go down to 25 as well. The demo script `apps/api/scripts/seed-landing-extras.ts` and some tests use 100 MB for video and need the new number too.
- **Watch out when building:** the API uses the document limit again at Send, to recognise some Word files. Lowering it there too would refuse valid files of 10 to 20 MB on forms that are already published.
- **Chosen by Yahia:** 25 MB for video. The 10 MB for documents and images was suggested and he did not object.

### 6. Upload files only when the applicant presses Send

Picking a file only checks it. All files upload after Send, with clear progress, and then the Application is sent.

- **Why:** an applicant wakes the database about once instead of twice, and most files of people who never finish are never uploaded. The simulated ceiling goes from about 130 to about 220 Applications a day.
- **Yahia's two conditions:**
  1. Autofill from the CV must keep working. It can: the CV is read in the browser from the picked file, not from the upload ([ADR-0006](../../docs/adr/0006-cv-text-extracted-in-the-browser.md)).
  2. The applicant must see clearly what is uploading and how much of it is done.
- **The cost:** Send takes longer with a big file or a weak connection, and an upload error shows only at the end.

**Suggested progress screen** (the look is not decided): every file on its own line, with its name and one of waiting, uploading ("42% · 10.5 of 25 MB"), done, or failed with "Try again". Above them, a bar for all files together. Then "Sending your application…".

**What happens when picking a file does not change:** the type, size and length checks, shrinking a large image, and reading the CV.

**Watch out when building:**

- `send()` in `apps/web/components/apply/upload-control.tsx` checks the file, starts reading the CV and uploads it, all in one go. Only the upload moves. Reading the CV must stay at the pick.
- The form counts a file step as answered by its uploaded file's id. Before Send there is no id yet, so a picked file has to count, both for "required" and for the shared answer checks.
- Upload only after the browser's own checks of the answers pass.
- A failed Send must not upload everything again: keep the ids of files that finished. A visitor gets 20 upload links and 5 Sends per 10 minutes.
- An upload link lasts 5 minutes, so ask for each one just before its file goes, not all at the start.
- "Try again" on a failed CV upload can also read the CV again and fill in empty answers today. After Send that would add answers the applicant has not seen, so there it must not fill anything in.
- A file that was moved or deleted after it was picked fails at Send. The message has to ask for it again.
- The line under a picked file says "uploaded" today and needs other words.
- The end-to-end tests of the apply page and `.claude/rules/web/uploads.md` describe the old order.

### 7. Keep 200 Applications per Job

**During the beta it is 100** (decided later on 2026-12-31, [beta decisions](../beta/decisions.md)). The 200 stays the plan for afterwards.

The planned limit of the standard tier stays at 200. It is not built yet: today a Job accepts any number. The plan is in the [backlog](../../docs/feature-backlog.md), "Job tiers and the Application limit".

- **Why:** lowering it to 100 was the first idea, to save space. Without the CV vectors, 200 Applications take only about 1.4 MB of the database.

### 8. No limit on open Jobs per Company

- **Why:** a limit of 3 was the first idea, because every open Job wakes the database again each hour today. With the one-week cache (decision 3), the simulated ceiling was the same with 3, 10 and 30 Jobs, and many small companies hire for more than 3 roles at once.
- **The cost:** a Company can still bring many Applications by opening many Jobs. A cap for paid plans can come later, as a pricing choice.

## Suggested build order

Not decided. Each step can ship on its own.

1. **The three refresh fixes, then the one-week cache** (3). Small, and it saves the most awake time for the work.
2. **File size limits** (5). Small, and better before more forms are published with the old limits.
3. **CV vectors and old Requirement vectors** (1 and 4). It changes the database, so it needs the most care.
4. **Upload on Send** (6). The largest change to what applicants see.

The limit of 200 Applications per Job (7) belongs to the Job tiers work.

## Looked at and not suggested

- **A limit on Applications per day.** Many at once cost about the same awake time as a few, so it would turn people away and save little.
- **Making queries faster.** See "What uses up the free plan".

## How sure are the numbers

- **Applications a day are simulated, not measured:** about 50 now, 130 with the longer cache, 220 with uploads on Send as well. The simulation assumes 10 active Jobs, 5 page views per Application, 5 minutes between upload and Send, an hour of dashboard use a day, and a database that stays at 0.25 CU. If it often runs at 0.5 CU, the ceilings are lower.
- **The first estimate of 100 a day was wrong.** It left out the hourly page refreshes.
- **Storage is an estimate** from a local measurement with random vectors and a typical CV length.
- **No full `/api-audit` was run.** Only its list of earlier findings was used.
