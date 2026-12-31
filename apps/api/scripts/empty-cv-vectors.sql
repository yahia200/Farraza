-- Empties cv_chunk_embeddings: the API no longer reads or writes the vectors of a CV (ADR-0011), and
-- they take most of the space in the database.
--
-- THIS CAN'T BE UNDONE. The vectors can only be made again, by scoring each CV again.
--
-- Run it once only the new API is running: an older one still writes this table. Run
-- fill-chunker-versions.sql first, because the vectors are the only other place that says how the CV of
-- an older score was cut. While a score that has CV vectors is without that number, this script stops
-- with an error and changes nothing. It is one statement, so it does everything or nothing, whatever
-- runs it. Safe to run again.
--
-- After a rollback to an API that stores CV vectors, run both scripts again after the next release.
DO $$
DECLARE
  missing bigint;
  emptied bigint;
BEGIN
  -- `status` too: an older API leaves the number on a row that is no longer scored, and no CHECK ties them.
  SELECT count(*) INTO missing
  FROM application_match_scores AS score
  WHERE score.status = 'scored'
    AND score.chunker_version IS NULL
    AND EXISTS (SELECT FROM cv_chunk_embeddings AS chunk WHERE chunk.application_id = score.application_id);
  IF missing > 0 THEN
    RAISE EXCEPTION '% scores with CV vectors have no chunker version. Nothing was changed. Run fill-chunker-versions.sql first.', missing;
  END IF;

  SELECT count(*) INTO emptied FROM cv_chunk_embeddings;
  -- Not DELETE, which would leave the space taken. TRUNCATE can be rolled back like it.
  TRUNCATE cv_chunk_embeddings;
  RAISE NOTICE 'Removed % CV vectors.', emptied;
END
$$;
