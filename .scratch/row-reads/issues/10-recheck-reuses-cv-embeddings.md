# 10: Re-check reuses stored CV embeddings

**What to build:** After a Requirements edit, a Re-check compares the CV vectors already stored instead of embedding every CV again, and loads the Requirements and their vectors once per run. Scores are the same. ADR-0008 applies: vectors from different models or lengths are never compared. See report B3.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] No embedding call for a CV whose stored chunks match the current model, length and chunker version
- [ ] A changed model, chunker or CV still re-embeds
- [ ] Requirements and their vectors are read once per run and version
- [ ] Statement counts for a run before and after are reported
