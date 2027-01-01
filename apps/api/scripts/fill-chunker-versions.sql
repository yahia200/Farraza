-- Fills application_match_scores.chunker_version for scores from before the column existed, from the
-- CV vectors that each score was made with. Should one CV have vectors of two versions, the lower one
-- counts, so that the re-embed command scores it again.
-- A score without CV vectors stays empty. The re-embed command treats that as old too.
--
-- Run once per database, once only the API that writes the column is running. Safe to run again: it
-- changes only scores that are empty.
--
-- After a rollback to an API that doesn't know the column, that API's new scores are empty. Run this
-- again after the next release. A score that API replaced keeps its number, which is right as long as
-- both APIs have the same CHUNKER_VERSION.
UPDATE application_match_scores AS score
SET chunker_version = cut.chunker_version
FROM (
  SELECT application_id, min(chunker_version) AS chunker_version
  FROM cv_chunk_embeddings
  GROUP BY application_id
) AS cut
WHERE cut.application_id = score.application_id
  AND score.status = 'scored'
  AND score.chunker_version IS NULL;
