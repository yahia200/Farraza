# 11: Broken characters in a CV don't block a submit

**What to build:** An Applicant whose CV text contains half an emoji can send their Application. Cleaning CV text replaces each lone half of a surrogate pair with the replacement character; whole emoji are kept. Finding A-44. Spec story 29.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] Shared tests: a lone first half, a lone second half, a whole emoji, and a cut at the length limit
- [x] A local submit whose CV text has a lone half, in a value the form asks about, is accepted by Postgres; result recorded below

## Comments

**2026-12-25, local check (no browser needed).** The API from this branch ran on port 3111 against a throwaway database (`farraza_t11`, dropped afterwards) and the local RustFS. The form had one Question, Location (Preset `contact.location`), and an optional CV. The submit was a real one: `POST uploads`, `PUT` to storage, `POST applications`, with this CV text:

- `Location: Cairo \ud83d Egypt` (a lone first half, in the value the form asks about)
- `Whole 😀 second half \ude00` (a whole emoji and a lone second half)

| | Submit | Saved |
|---|---|---|
| Without the replacement in `normalizeCvText` | 500, Postgres "invalid input syntax for type json" | 0 Applications |
| With it | 201 `{"received":true}` | 1 Application; `cv_texts.result` holds `Cairo � Egypt` (bytes `efbfbd`, U+FFFD), and the whole 😀 is still in `cv_texts.text` |

`CV_EXTRACTOR_VERSION` stays at 6: no extractor heuristic changed, and a text whose result held a lone half was never saved.
