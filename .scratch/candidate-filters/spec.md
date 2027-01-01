Status: resolved

# Candidate filters

Written on 2027-01-01 after the grilling session of the same day. Marked *(filled in)*: details the owner was not asked about.

Related: the glossary entries **Candidates toolbar**, **Highlighted question**, **Stage** and **Average rating**; the backlog (`docs/feature-backlog.md`: "Candidate list pagination", "Filter candidates by education").

**What this replaces.** "No 'flagged only' filter" in `.claude/rules/web/candidates.md`, and "Filtering or searching the list by a Highlighted question" under Out of Scope in `.scratch/highlighted-questions/spec.md`. No ADR is contradicted.

## Problem

The candidate table can be narrowed to one Stage, and the board can't be narrowed at all. The chosen Stage is lost on a refresh.

## Solution

Filters in the Candidates toolbar, shared by the table and the board: a search box, and one "Filters" button that opens a popover with the rest. Each active filter is a removable chip on a second line, with "Clear all".

| Filter | Choices |
|---|---|
| Search | Any part of the name or email, ignoring case |
| Stage | One or more, each with its total in the whole Job |
| Needs attention | Flagged, Missing must-have (only when the Job has Requirements) |
| Rating | Any, 2+, 3+, 4+, Not rated yet |
| Each Highlighted question | Yes/No: Yes, No. Select: its options. Number and date: from, to. All: No answer |

## Decisions

- **Combining:** "and" between filters, "or" between the choices of one.
- **Stage:** the table hides the other Stages. The board hides nothing and highlights the chosen columns (on a phone, the chosen tabs), because its columns are the Stages and a hidden one can't take a card.
- **Rating** compares the rounded average on screen, so someone shown as "4.0" is in "4+".
- **Text and link Questions have no filter.** Long text is cut at 200 characters before it reaches the list, so a filter would miss matches without saying so.
- **Select options** come from the answers in the list, because it gets labels and not option ids. An option nobody chose isn't offered, and one renamed between form versions shows under both names.
- **An answer of another type than the Question has now** matches no value, and not "No answer" either: the person did answer.
- **Changes apply at once.** There is no Apply button.
- **Counts:** while a filter is on that can hide someone, the toolbar says "12 of 48 candidates", and a board column counts the cards it shows.
- **No match:** "No candidates match these filters" with "Clear filters". The board shows it above its columns and keeps them. "No one has applied yet" is only for a Job without Applications.
- **Someone who stops matching** leaves the list at once. Their sheet stays open, because it is a route of its own.
- **In the URL,** written with `history.replaceState` as on the jobs list, so a refresh and a shared link keep the filters. The links to a candidate, back, and to the other view carry them. Browser Back leaves the page and doesn't undo a filter.
- **Search is not in the URL:** names and emails would end up in shared links, browser history and server logs. A refresh clears it, and so does leaving the Candidates tab, which drops the other filters too.
- **Old links:** a filter on a deleted Stage, on a Question that is no longer highlighted, or with a value that makes no sense is ignored.
- **Everyone who sees the list can filter it.** It opens unfiltered.
- **In the browser, over every Application already loaded** (at most 100 per Job). One function in `@repo/shared` narrows the list before both views, and the table's own column filter goes. There is no API or database change.
- *(filled in)* Rating is a `Select`, not a segmented control: five choices don't fit side by side in the popover.
- *(filled in)* A range whose start is after its end is kept and matches nobody: the chip shows why.
- *(filled in)* The file preview's way back to the candidate drops the filters, as it already dropped the view. It opens in a tab of its own.
- *(filled in)* One chip per filter, not per choice: "Stage: Screening, Interview". "Clear all" and "Clear filters" also empty the search box.

## URL

`stage=<id>` and `attention=flagged|missed_must_have` (repeated), `rating=2|3|4|none`, and `q.<Question key>` (repeated): `yes`, `no`, `is:<option label>`, `from:<value>`, `to:<value>`, `none`. A Question is named by its key, so filters on other Questions can be added later without breaking a link.

## Tests

- `packages/shared/src/candidate-filters.test.ts`: who is shown, reading and writing the URL, the chips and the options.
- One end-to-end test (`apps/e2e/tests/candidate-filters.spec.ts`): filter, open and close a candidate, switch views, reload.

## Out of scope

Filtering on any Question, text answers, education (backlog), and filtering on the server, which comes with pagination (backlog).
