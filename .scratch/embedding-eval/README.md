# Embedding evaluation dataset

Purpose: test the embedding model as a whole (does text group as expected, or is it unreliable?), across
12 professions. It is not a test of Layer 3 scoring. Label rules: `SPEC.md`.

## Files

| File | What it is |
|---|---|
| `chunks.json` | 300 chunks: `{ id, field, cv, level, order, kind, text }`. 36 simulated CVs of 8 to 9 consecutive ~200-character windows (3 per field, junior / mid / senior). `kind` is `evidence`, `adjacent`, `trap` or `generic`. |
| `requirements.json` | 60 requirements: `{ id, field, text, tier }`, 5 per field. |
| `ground-truth.json` | Per requirement: `{ requirementId, strong: [chunk ids], related: [chunk ids] }`. Every chunk not listed is `weak`. 60 x 300 = 18,000 pairs. |

Fields: nursing, accounting, software, construction, teaching, sales, marketing, legal, hospitality,
logistics, hr, manufacturing.

## How to use it

Embed each requirement as a query (with `REQUIREMENT_QUERY_INSTRUCTION`, as production does) and each chunk
as a document, then compare the cosine similarity of every pair against its label. Questions it can answer:

- **Separation**: do strong > related > weak hold on average, and how much do the score distributions overlap
  (AUC strong-vs-rest, related-vs-weak)?
- **Grouping**: for a requirement, are its own field's chunks ranked above other fields' (field purity of the
  top 10)?
- **Traps**: do `kind = trap` chunks (shared words, no evidence) score like strong, or like weak?
- **Generic**: do `kind = generic` chunks (contact lines, soft skills, hobbies) stay low for every requirement?
- **Levels**: does a junior or student chunk score like a senior one for the same requirement?
- **Cross-field**: which fields bleed into each other (sales vs marketing, accounting vs HR, logistics vs
  manufacturing)?

## Rebuild

Edit `fields/<slug>.json` (the per-field sources) or `cross-field.json` (labels added across fields), then:

```bash
node .scratch/embedding-eval/build.mjs
```

It rewrites the three files above and validates ids, counts, lengths and the kind mix.

## Known limits

- One generator wrote the text and the labels (no human rater). The labels are a strict recruiter's reading of
  one snippet, not measured truth. `review-notes.md` lists doubtful labels a reviewer noticed.
- English only, no Arabic. Synthetic CVs: employers and people are invented.
- 158 strong and 295 related pairs out of 18,000 (0.9% strong), so per-requirement positives are few (about
  2.6 strong, 4.9 related). 16 strong and 55 related of those were added by a cross-field pass
  (`cross-field.json`, 21 requirements) because each field's author only saw its own field.
- `review-notes.md` lists 11 borderline within-field labels a reviewer flagged and nobody ruled on (e.g.
  `manufacturing-r2` / `manufacturing-cv1-08`, `sales-r5` / `sales-cv1-04`). Rule on them before trusting
  small differences between strong and related.
