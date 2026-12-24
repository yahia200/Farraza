-- Sets applications.screening_rejected for Applications from before the column existed. It is true
-- for one that is still `rejected`, with an `auto_rejected` event and no `rejected` event (only a
-- move by hand writes one).
-- Run once per database, after the column is added and the API that writes it is deployed. Safe to
-- run again: it changes only the rows that disagree, in either direction, so it also repairs one
-- that an older API moved (without clearing the column) since an earlier run.
UPDATE applications
SET screening_rejected = NOT screening_rejected
WHERE screening_rejected <> (
  status = 'rejected'
  AND EXISTS (
    SELECT 1 FROM application_events
    WHERE application_events.application_id = applications.id AND application_events.type = 'auto_rejected'
  )
  AND NOT EXISTS (
    SELECT 1 FROM application_events
    WHERE application_events.application_id = applications.id AND application_events.type = 'rejected'
  )
);
