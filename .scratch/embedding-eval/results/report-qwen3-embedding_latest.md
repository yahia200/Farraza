# Embedding evaluation: qwen3-embedding:latest

dimensions 4096, query instruction ON, 300 chunks x 60 requirements = 18000 pairs.
Scores are raw cosine similarity. "own field" = requirement and chunk from the same profession.

## 1. Score by label
| group | n | mean | p10 | median | p90 |
|---|---|---|---|---|---|
| strong | 158 | 0.551 | 0.444 | 0.556 | 0.658 |
| related | 295 | 0.447 | 0.351 | 0.445 | 0.545 |
| weak, own field | 1118 | 0.380 | 0.285 | 0.380 | 0.474 |
| weak, other field | 16429 | 0.288 | 0.222 | 0.287 | 0.357 |

## 2. Separation (AUC: chance a random positive outscores a random negative; 0.5 = coin flip, 1 = perfect)
| question | AUC |
|---|---|
| strong vs everything else | 0.989 |
| strong vs related | 0.832 |
| strong vs weak | 0.991 |
| related vs weak | 0.944 |
| strong or related vs weak | 0.960 |
| strong vs weak, own field only (hard: same vocabulary) | 0.940 |
| related vs weak, own field only | 0.734 |

## 3. Ranking per requirement (all 300 chunks ranked by cosine)
- mean reciprocal rank of the first strong chunk: **0.854** (1.0 = a strong chunk is always rank 1)
- strong chunks found in the top 10 (recall@10, capped at 10): **0.932**
- top 10 that are strong or related (precision@10, capped): **0.749**
- top 10 that come from the requirement's own field: **0.830**
- per-requirement AUC strong vs rest: mean 0.990, min 0.786

Worst 8 requirements (lowest AUC for strong vs rest):
| requirement | AUC | first strong at rank | text |
|---|---|---|---|
| accounting-r5 | 0.786 | 65 | Strong attention to detail and ability to work under tight reporting deadlines |
| logistics-r3 | 0.926 | 2 | Working knowledge of warehouse management or ERP software used for stock and order processing |
| hr-r5 | 0.953 | 6 | Excellent stakeholder management and ability to influence managers and senior leaders |
| sales-r5 | 0.961 | 1 | Strong negotiation and relationship-building skills with senior decision makers |
| marketing-r5 | 0.973 | 1 | Strong stakeholder communication and collaboration skills in a cross-functional team |
| construction-r5 | 0.974 | 1 | Strong commitment to health and safety and a safe working culture on site |
| software-r2 | 0.975 | 1 | Bachelor's degree or equivalent in Computer Science, Software Engineering or a related technical discipline |
| accounting-r3 | 0.977 | 1 | Hands-on experience with ERP systems such as SAP or Oracle |

## 4. Chunk kind x label (own-field pairs only: which kinds of text fool the model?)
| chunk kind | n pairs | mean cosine | % of pairs labelled strong/related |
|---|---|---|---|
| evidence | 670 | 0.447 | 39.4% |
| adjacent | 335 | 0.424 | 28.7% |
| trap | 190 | 0.373 | 6.3% |
| generic | 305 | 0.335 | 3.3% |

- traps (own field, labelled weak) scoring at least as high as the weakest strong chunk: **9.0%** of 178; as high as the median strong chunk: **1.1%**
- generic chunks (own field, weak) scoring at least as high as the weakest strong chunk: **3.1%** of 295

## 5. Does seniority change the score? (strong pairs only)
| CV level | n | mean cosine |
|---|---|---|
| junior | 23 | 0.551 |
| mid | 58 | 0.559 |
| senior | 77 | 0.545 |

## 6. Field confusion: mean cosine, requirements of row field vs chunks of column field
```
        accou const hospi hr    legal logis manuf marke nursi sales softw teach
account 0.41  0.32  0.32  0.32  0.31  0.32  0.29  0.30  0.29  0.33  0.30  0.26 
constru 0.32  0.43  0.30  0.31  0.29  0.32  0.32  0.27  0.30  0.30  0.32  0.28 
hospita 0.30  0.29  0.41  0.30  0.27  0.31  0.28  0.25  0.30  0.29  0.29  0.26 
hr      0.31  0.30  0.29  0.39  0.32  0.31  0.28  0.28  0.29  0.32  0.30  0.25 
legal   0.30  0.30  0.27  0.30  0.42  0.29  0.25  0.28  0.26  0.32  0.27  0.25 
logisti 0.31  0.31  0.32  0.31  0.28  0.41  0.32  0.27  0.29  0.32  0.32  0.26 
manufac 0.26  0.30  0.28  0.27  0.25  0.30  0.36  0.24  0.28  0.27  0.28  0.24 
marketi 0.30  0.29  0.28  0.31  0.29  0.30  0.26  0.40  0.26  0.35  0.32  0.26 
nursing 0.29  0.29  0.31  0.30  0.27  0.30  0.28  0.25  0.45  0.28  0.29  0.29 
sales   0.30  0.28  0.27  0.31  0.29  0.30  0.25  0.33  0.25  0.42  0.29  0.24 
softwar 0.30  0.31  0.29  0.30  0.28  0.30  0.29  0.30  0.28  0.31  0.41  0.27 
teachin 0.28  0.28  0.28  0.28  0.27  0.28  0.26  0.25  0.30  0.27  0.28  0.42 
```
- diagonal mean 0.410, off-diagonal mean 0.289, gap 0.121
- most confusable field pairs (requirements of A against chunks of B): marketing->sales 0.35, sales->marketing 0.33, accounting->sales 0.33, legal->sales 0.32, construction->manufacturing 0.32
- requirements whose top 10 is mostly (>50%) from OTHER fields: accounting-r5, hr-r4, hr-r5, manufacturing-r5, marketing-r5

## 7. Do chunks group by profession? (chunk to chunk, requirements not involved)
- mean cosine, same field (other CV): 0.474; different field: 0.390
- AUC same-field pair vs different-field pair: **0.780**
- of each chunk's 5 nearest neighbours in other CVs, the share from the same field: **0.565** (chance is 0.057)
- same-field neighbour share by chunk kind: generic 0.12, evidence 0.78, adjacent 0.70, trap 0.30
