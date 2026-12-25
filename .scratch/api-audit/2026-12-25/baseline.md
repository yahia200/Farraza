Measured at 9b6fb48. ms is one local request.

| Route | Role | statements | rows | indexEntries | buffers | dbMs | bytes | ms |
|---|---|---|---|---|---|---|---|---|
| /companies/:companySlug/jobs/:jobSlug/applications | owner | 9 | 1196 | 16523 | 1699 | 7 | 164336 | 66 |
| /companies/:companySlug/jobs/:jobSlug/applications | interviewer | 9 | 1197 | 16523 | 1699 | 5.7 | 163984 | 63 |
| /companies/:companySlug/jobs/:jobSlug/recheck | owner | 5 | 746 | 6 | 1424 | 1 | 11 | 8 |
| /companies/:companySlug/jobs/:jobSlug/recheck | interviewer | 5 | 747 | 6 | 1424 | 0.7 | 11 | 7 |
| /companies/:companySlug/jobs/:jobSlug/recheck/status | owner | 5 | 746 | 6 | 1424 | 0.7 | 41 | 8 |
| /companies/:companySlug/jobs/:jobSlug/recheck/status | interviewer | 5 | 747 | 6 | 1424 | 1.2 | 41 | 9 |
| /companies/:companySlug/overview | interviewer | 8 | 768 | 798 | 301 | 0.5 | 2187 | 10 |
| /companies/:companySlug/overview/new-applications | owner | 5 | 118 | 26 | 257 | 0.2 | 4717 | 6 |
| /companies/:companySlug/overview/new-applications | interviewer | 4 | 95 | 12 | 215 | 0.2 | 4523 | 5 |
| /companies/:companySlug/overview | owner | 8 | 352 | 26 | 109 | 0.3 | 1658 | 8 |
| /companies/:companySlug/jobs/:jobSlug | owner | 5 | 112 | 6 | 69 | 0.2 | 3477 | 5 |
| /companies/:companySlug/jobs/:jobSlug | interviewer | 5 | 113 | 6 | 69 | 0.2 | 3477 | 6 |
| /companies/:companySlug/jobs/:jobSlug/applications/:applicationId | owner | 12 | 21 | 7 | 56 | 0.5 | 4178 | 12 |
| /companies/:companySlug/jobs/:jobSlug/applications/:applicationId | interviewer | 12 | 22 | 7 | 53 | 0.3 | 4178 | 10 |
| /companies/:companySlug/jobs | owner | 3 | 44 | 40 | 49 | 0.3 | 86039 | 6 |
| /companies/:companySlug/jobs | interviewer | 3 | 45 | 40 | 49 | 0.3 | 86039 | 4 |
| /companies/:companySlug/members | owner | 3 | 14 | 5 | 30 | 0.1 | 823 | 3 |
| /companies/:companySlug/members | interviewer | 3 | 15 | 5 | 30 | 0.1 | 823 | 3 |
| /companies/:companySlug/jobs/:jobSlug/form | owner | 5 | 12 | 6 | 19 | 0.1 | 876 | 5 |
| /companies/:companySlug/jobs/:jobSlug/form | interviewer | 5 | 13 | 6 | 19 | 0.1 | 876 | 6 |
| /companies/:companySlug/jobs/:jobSlug/applications/:applicationId/files/:fileId/download | owner | 4 | 12 | 6 | 18 | 0.1 | 503 | 5 |
| /companies/:companySlug/jobs/:jobSlug/applications/:applicationId/files/:fileId/download | interviewer | 4 | 13 | 6 | 18 | 0.1 | 503 | 5 |
| /companies/:companySlug/jobs/:jobSlug/applications/:applicationId/files/:fileId/view | owner | 4 | 12 | 6 | 18 | 0.1 | 539 | 5 |
| /companies/:companySlug/jobs/:jobSlug/applications/:applicationId/files/:fileId/view | interviewer | 4 | 13 | 6 | 18 | 0.1 | 539 | 5 |
| /public/:companySlug | visitor | 2 | 13 | 12 | 16 | 0.1 | 21584 | 3 |
| /public/:companySlug/:jobSlug | visitor | 4 | 10 | 6 | 14 | 0.1 | 2582 | 4 |
| /companies | owner | 2 | 203 | 0 | 10 | 0 | 156 | 3 |
| /companies | interviewer | 2 | 204 | 0 | 10 | 0 | 162 | 2 |
| /companies/:companySlug | owner | 2 | 4 | 0 | 9 | 0 | 154 | 3 |
| /companies/:companySlug | interviewer | 2 | 5 | 0 | 9 | 0 | 160 | 2 |
| /users/me | owner | 1 | 2 | 0 | 4 | 0 | 124 | 4 |
| /users/me | interviewer | 1 | 3 | 0 | 4 | 0 | 136 | 2 |
| /health | visitor | 1 | 1 | 0 | 2 | 0 | 2 | 2 |
| /public/:companySlug/branding | visitor | 1 | 1 | 0 | 2 | 0 | 77 | 1 |

Not measured: /auth/oidc/:provider/login (no value for a parameter)

Not measured: /auth/oidc/:provider/callback (no value for a parameter)
