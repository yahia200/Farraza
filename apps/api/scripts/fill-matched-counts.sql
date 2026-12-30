-- Fills application_requirement_results.must_haves_matched and nice_to_haves_matched for rows from
-- before the columns existed, from each row's saved results and the Requirements version it was
-- checked against. The rule is `matchedCounts` in packages/shared/src/requirements.ts: a Requirement
-- without keywords is not counted, and one with keywords but no stored result did not match.
-- A row whose Requirements version is gone stays empty.
--
-- Run once per database, after the API that writes the columns is deployed. Safe to run again: it
-- changes only rows that are empty.
--
-- After a rollback to an API that doesn't know the columns, a Re-check by that API replaced the
-- results but left the counts of before. Those rows are not empty, so empty all of them first:
--   UPDATE application_requirement_results SET must_haves_matched = NULL, nice_to_haves_matched = NULL;
UPDATE application_requirement_results AS result
SET (must_haves_matched, nice_to_haves_matched) = (
  SELECT
    count(*) FILTER (WHERE requirement ->> 'tier' = 'must_have'),
    count(*) FILTER (WHERE requirement ->> 'tier' = 'nice_to_have')
  FROM jsonb_array_elements(checked.requirements) AS requirement
  WHERE jsonb_array_length(requirement -> 'keywords') > 0
    AND result.results -> (requirement ->> 'id') ->> 'matched' = 'true'
)
FROM job_requirement_versions AS checked
WHERE checked.job_id = result.job_id
  AND checked.version = result.version
  AND result.must_haves_matched IS NULL;
