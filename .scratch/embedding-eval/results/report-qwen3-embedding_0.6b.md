# Embedding evaluation: qwen3-embedding:0.6b

dimensions 1024, query instruction ON, 300 chunks x 60 requirements = 18000 pairs.
Scores are raw cosine similarity. "own field" = requirement and chunk from the same profession.

## 1. Score by label
| group | n | mean | p10 | median | p90 |
|---|---|---|---|---|---|
| strong | 158 | 0.525 | 0.408 | 0.532 | 0.624 |
| related | 295 | 0.435 | 0.326 | 0.432 | 0.547 |
| weak, own field | 1118 | 0.368 | 0.271 | 0.365 | 0.472 |
| weak, other field | 16429 | 0.288 | 0.207 | 0.286 | 0.372 |

## 2. Separation (AUC: chance a random positive outscores a random negative; 0.5 = coin flip, 1 = perfect)
| question | AUC |
|---|---|
| strong vs everything else | 0.976 |
| strong vs related | 0.774 |
| strong vs weak | 0.979 |
| related vs weak | 0.906 |
| strong or related vs weak | 0.931 |
| strong vs weak, own field only (hard: same vocabulary) | 0.910 |
| related vs weak, own field only | 0.724 |

## 3. Ranking per requirement (all 300 chunks ranked by cosine)
- mean reciprocal rank of the first strong chunk: **0.746** (1.0 = a strong chunk is always rank 1)
- strong chunks found in the top 10 (recall@10, capped at 10): **0.848**
- top 10 that are strong or related (precision@10, capped): **0.643**
- top 10 that come from the requirement's own field: **0.695**
- per-requirement AUC strong vs rest: mean 0.979, min 0.656

Worst 8 requirements (lowest AUC for strong vs rest):
| requirement | AUC | first strong at rank | text |
|---|---|---|---|
| accounting-r5 | 0.656 | 104 | Strong attention to detail and ability to work under tight reporting deadlines |
| accounting-r3 | 0.847 | 2 | Hands-on experience with ERP systems such as SAP or Oracle |
| logistics-r3 | 0.874 | 1 | Working knowledge of warehouse management or ERP software used for stock and order processing |
| marketing-r5 | 0.932 | 19 | Strong stakeholder communication and collaboration skills in a cross-functional team |
| hr-r5 | 0.938 | 2 | Excellent stakeholder management and ability to influence managers and senior leaders |
| sales-r5 | 0.939 | 12 | Strong negotiation and relationship-building skills with senior decision makers |
| construction-r5 | 0.955 | 1 | Strong commitment to health and safety and a safe working culture on site |
| software-r5 | 0.960 | 13 | Strong communication and collaboration skills when working in agile, cross-functional teams |

## 4. Chunk kind x label (own-field pairs only: which kinds of text fool the model?)
| chunk kind | n pairs | mean cosine | % of pairs labelled strong/related |
|---|---|---|---|
| evidence | 670 | 0.425 | 39.4% |
| adjacent | 335 | 0.421 | 28.7% |
| trap | 190 | 0.371 | 6.3% |
| generic | 305 | 0.324 | 3.3% |

- traps (own field, labelled weak) scoring at least as high as the weakest strong chunk: **14.0%** of 178; as high as the median strong chunk: **6.2%**
- generic chunks (own field, weak) scoring at least as high as the weakest strong chunk: **4.7%** of 295

## 5. Does seniority change the score? (strong pairs only)
| CV level | n | mean cosine |
|---|---|---|
| junior | 23 | 0.548 |
| mid | 58 | 0.526 |
| senior | 77 | 0.517 |

## 6. Field confusion: mean cosine, requirements of row field vs chunks of column field
```
        accou const hospi hr    legal logis manuf marke nursi sales softw teach
account 0.39  0.30  0.30  0.33  0.29  0.29  0.28  0.30  0.27  0.34  0.30  0.26 
constru 0.30  0.40  0.30  0.32  0.30  0.30  0.32  0.29  0.30  0.31  0.32  0.28 
hospita 0.30  0.29  0.39  0.32  0.29  0.29  0.27  0.29  0.29  0.31  0.28  0.26 
hr      0.31  0.31  0.30  0.41  0.33  0.30  0.29  0.32  0.28  0.35  0.29  0.27 
legal   0.31  0.30  0.29  0.32  0.41  0.28  0.26  0.32  0.26  0.35  0.29  0.26 
logisti 0.29  0.30  0.29  0.30  0.28  0.37  0.30  0.27  0.27  0.32  0.29  0.25 
manufac 0.28  0.31  0.29  0.30  0.27  0.30  0.36  0.26  0.28  0.31  0.30  0.26 
marketi 0.30  0.29  0.28  0.33  0.29  0.27  0.27  0.43  0.27  0.37  0.32  0.27 
nursing 0.27  0.27  0.28  0.28  0.26  0.28  0.27  0.23  0.42  0.28  0.26  0.27 
sales   0.32  0.29  0.28  0.34  0.31  0.28  0.27  0.36  0.26  0.41  0.30  0.25 
softwar 0.28  0.30  0.28  0.30  0.27  0.26  0.27  0.30  0.26  0.31  0.39  0.26 
teachin 0.26  0.27  0.25  0.29  0.26  0.25  0.24  0.25  0.26  0.26  0.25  0.39 
```
- diagonal mean 0.397, off-diagonal mean 0.289, gap 0.108
- most confusable field pairs (requirements of A against chunks of B): marketing->sales 0.37, sales->marketing 0.36, hr->sales 0.35, legal->sales 0.35, sales->hr 0.34
- requirements whose top 10 is mostly (>50%) from OTHER fields: accounting-r3, accounting-r5, construction-r5, hr-r5, logistics-r5, manufacturing-r2, manufacturing-r5, marketing-r5, sales-r2, software-r5, teaching-r4

## 7. Do chunks group by profession? (chunk to chunk, requirements not involved)
- mean cosine, same field (other CV): 0.385; different field: 0.308
- AUC same-field pair vs different-field pair: **0.737**
- of each chunk's 5 nearest neighbours in other CVs, the share from the same field: **0.422** (chance is 0.057)
- same-field neighbour share by chunk kind: generic 0.07, evidence 0.58, adjacent 0.55, trap 0.22
