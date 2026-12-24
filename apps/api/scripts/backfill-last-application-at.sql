-- Fills jobs.last_application_at for Jobs that had Applications before the column existed.
-- Run once per database, after the column is added. Safe to run again.
UPDATE jobs
SET last_application_at = newest.submitted_at
FROM (
  SELECT job_id, max(submitted_at) AS submitted_at
  FROM applications
  GROUP BY job_id
) AS newest
WHERE jobs.id = newest.job_id
  AND (jobs.last_application_at IS NULL OR jobs.last_application_at < newest.submitted_at);
