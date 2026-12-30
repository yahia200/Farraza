# Embedding evaluation dataset: spec for field agents

Goal: test the embedding model as a whole (does text about the same thing land close together, and does a
requirement land closer to evidence than to non-evidence?), across many professions, not only tech. This is
NOT a test of the Layer 3 scoring maths.

Real pipeline, for realism (packages/shared/src/embedding-match.ts): CV text extracted from a PDF/DOCX is cut
into fixed 200-character windows with 24 characters of overlap. Each window is embedded alone (a "document").
A job requirement is embedded alone as a query. So a label must be judged on the text of ONE window, never on
the CV around it.

## What you produce (one field per agent)

One JSON file: `.scratch/embedding-eval/fields/<slug>.json`

```json
{
  "field": "<slug>",
  "cvs": [
    {
      "id": "<slug>-cv1",
      "level": "junior | mid | senior",
      "chunks": [
        { "id": "<slug>-cv1-01", "text": "…", "kind": "evidence | adjacent | trap | generic" }
      ]
    }
  ],
  "requirements": [
    { "id": "<slug>-r1", "text": "…", "tier": "must_have | nice_to_have" }
  ],
  "groundTruth": [
    { "requirementId": "<slug>-r1", "strong": ["<chunk id>"], "related": ["<chunk id>"] }
  ]
}
```

Anything not listed under `strong` or `related` for a requirement is `weak`. Valid JSON only, no comments.

## Chunks: exactly 25 per field, in 3 simulated CVs (9 + 8 + 8)

- Each CV is one fictional person at a different level (junior / mid / senior, in any order). The chunks of a
  CV are its consecutive windows, in order, so the CV reads like one real document: header and summary first,
  then experience (employers, dates, bullets), education, certifications, skills, languages, interests last.
- Each chunk is 150 to 260 characters (aim near 200), the way a fixed window would cut extracted text.
  About one chunk in four should start or end mid-sentence or mid-word, and not every chunk is
  self-contained. Many contain several topics at once (a date range, a company, half a bullet).
- Extraction noise, in a few chunks per CV: "•" bullets run together, ALL-CAPS headings, "03/2019 - Present",
  " | " separators, odd spacing, a heading glued to a sentence. Do not overdo it.
- Invent employers, schools and people. No real people. No real phone numbers or e-mail addresses (use
  "+00 000 000 0000" style or leave contact lines out of the text).
- Write like real CVs of that profession: its jargon, its tools, its certifications, regional variety is good.
  Vary phrasing between the three people; do not reuse sentences.
- `kind` mix across the 25 chunks (the tag describes the chunk on its own, not any one requirement):
  - `evidence`: at least 9. States a skill, duty, tool, achievement, credential or years of experience.
  - `adjacent`: at least 5. Same profession but a different topic, a lower level, a student placement,
    a neighbouring skill, or a near-miss tool.
  - `trap`: at least 3. Shares words with the profession or with a likely requirement but is not evidence of
    it (a budget for a school fundraiser, "managed a team" of a football club, a tool named only as
    something the person wants to learn, a skill the person says they lack).
  - `generic`: at least 4. Contact or header lines, soft skills ("hard-working team player"), languages,
    hobbies, references, availability. Nothing about the profession's actual work.

## Requirements: exactly 5 per field

- Written like a job-ad line, 6 to 20 words. Three `must_have`, two `nice_to_have`.
- Cover different shapes: one years-of-experience requirement, one credential or degree, one tool or system,
  one concrete duty or skill, one broad or soft requirement (broad ones are the hard cases).
- At least 2 of the 5 must be paraphrased so that the evidence in the chunks uses different words (synonyms,
  abbreviations, a specific example of a general term). Do not just copy a chunk's words into the requirement.
- Requirements are about the profession in general, not about one of your three people.

## Ground truth labels (per requirement, per chunk)

Judge each chunk ON ITS OWN TEXT, as a fair recruiter reading only that snippet.

- `strong`: the chunk by itself states something that would satisfy the requirement (a skill used, a duty
  done, a credential held, enough years of the relevant work). A recruiter would tick the box from this
  snippet alone.
- `related`: same domain or a neighbouring skill, lower or partial evidence, a near-miss tool, a student
  placement for a years requirement, education in the subject for a skill requirement. Relevant, but a
  recruiter would not tick the box from it.
- `weak`: everything else: other topics, generic lines, traps that only share vocabulary.

Hard rules:

1. Do the full pass: for every requirement, read all 25 chunks one by one and decide. Do not list only the
   chunks you had in mind while writing.
2. Every requirement has at least 1 and at most 6 `strong`, and at least 2 `related`.
3. A chunk is never in both lists of the same requirement.
4. Be strict with `strong`. If you hesitate between strong and related, it is related. If you hesitate
   between related and weak, decide by whether a recruiter would say "relevant to this requirement".
5. A chunk that only mentions a tool in a negative, aspirational or unrelated way is not strong.
6. Chunk ids in `groundTruth` must exist in this file.

## Self-check before you finish

Re-read the file once: valid JSON, 25 chunks (9+8+8), 5 requirements, 5 groundTruth entries, all ids exist,
lengths within 150 to 260 characters (shorter or longer is acceptable only for a cut-off last window of a CV),
the kind mix is met, rules 1 to 6 hold. Then reply with ONE short line: the file path and the chunk count.
Do not paste the JSON into your reply.
