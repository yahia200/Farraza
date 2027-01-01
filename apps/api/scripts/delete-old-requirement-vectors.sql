-- Deletes the vectors of every Requirements version of a Job but its current one. Only the current ones
-- are compared with a CV, and saving the Requirements now deletes the older ones itself: this is for
-- those from before. The Requirements themselves (job_requirement_versions) and all scores stay.
--
-- Run once per database, once only the new API is running: an older one can fail to score an Application
-- when the vectors it works with go away. Safe to run again: a second run deletes 0. The vectors can be
-- made again from the text of the Requirements.
--
-- After a rollback to an API that keeps them, run this again after the next release.
DELETE FROM requirement_embeddings AS embedding
WHERE embedding.version < (
  SELECT max(saved.version)
  FROM job_requirement_versions AS saved
  WHERE saved.job_id = embedding.job_id
);
