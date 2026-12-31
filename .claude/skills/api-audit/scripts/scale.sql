-- Synthetic data for the audit database `farraza_scale` (run by scale-db.mjs, never by hand on
-- another database). About 50k Applications in 200 companies; `company-1` is the large tenant:
-- 40 Jobs (12 open, 20 closed, 8 draft) and about 10k Applications, 312 per non-draft Job.
-- Ids and values come from hashes, so every rebuild gives the same rows. Dates are relative to now().
\set ON_ERROR_STOP on
SET client_min_messages = warning;
BEGIN;

-- Same name, same UUID (version 4 layout, so the API's UUID checks accept it).
CREATE FUNCTION pg_temp.uid(name text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT (substr(h, 1, 12) || '4' || substr(h, 14, 3) || '8' || substr(h, 18, 15))::uuid
  FROM (SELECT md5('scale:' || name) AS h) s
$$;
-- Same name, same number from 0 to n - 1.
CREATE FUNCTION pg_temp.pick(name text, n int) RETURNS int LANGUAGE sql IMMUTABLE AS $$
  SELECT (('x' || substr(md5('pick:' || name), 1, 7))::bit(28)::int) % n
$$;

INSERT INTO companies (id, name, slug, brand_color, created_at, updated_at)
SELECT pg_temp.uid('company' || c), 'Company ' || c, 'company-' || c, '#8b20bd',
       now() - interval '500 days', now()
FROM generate_series(1, 200) c;

-- Three members per company: an owner, a recruiter and an interviewer.
CREATE TEMP TABLE member AS
SELECT c, m, pg_temp.uid('user' || c || '-' || m) AS user_id, pg_temp.uid('membership' || c || '-' || m) AS id
FROM generate_series(1, 200) c, generate_series(1, 3) m;

INSERT INTO users (id, email, email_verified, name, created_at, updated_at)
SELECT user_id, format('member-%s-%s@scale.example', c, m), true, format('Member %s %s', c, m), now(), now()
FROM member;
INSERT INTO memberships (id, user_id, company_id, role, created_at, applications_seen_before)
SELECT id, user_id, pg_temp.uid('company' || c), (ARRAY['owner', 'recruiter', 'interviewer'])[m],
       now() - interval '500 days', now() - interval '30 days'
FROM member;

CREATE TEMP TABLE job AS
SELECT c, j, pg_temp.uid(format('job%s-%s', c, j)) AS id, pg_temp.uid('company' || c) AS company_id,
       CASE WHEN c = 1 THEN CASE WHEN j <= 12 THEN 'open' WHEN j <= 32 THEN 'closed' ELSE 'draft' END
            ELSE (ARRAY['open', 'open', 'closed', 'draft'])[j] END AS status
FROM generate_series(1, 200) c, LATERAL generate_series(1, CASE WHEN c = 1 THEN 40 ELSE 4 END) j;

-- Four Questions on every form. Their keys are per Job, like real forms.
CREATE TEMP TABLE form AS
SELECT id AS job_id, pg_temp.uid('short' || id) AS k_short, pg_temp.uid('long' || id) AS k_long,
       pg_temp.uid('yes' || id) AS k_yes, pg_temp.uid('num' || id) AS k_num
FROM job;

INSERT INTO jobs (id, company_id, title, slug, description, status, created_by, opened_at, closed_at,
                  highlighted_question_keys, rating_criteria, created_at, updated_at)
SELECT job.id, job.company_id, 'Job ' || j, 'job-' || j, repeat('We are hiring for this role. ', 60), status,
       pg_temp.uid('user' || c || '-1'),
       CASE WHEN status <> 'draft' THEN now() - interval '400 days' END,
       CASE WHEN status = 'closed' THEN now() - interval '20 days' END,
       CASE WHEN status = 'draft' THEN '[]'::jsonb ELSE jsonb_build_array(k_yes, k_num) END,
       '["communication", "culture_fit"]', now() - interval '410 days', now()
FROM job JOIN form ON form.job_id = job.id;

INSERT INTO form_versions (id, company_id, job_id, version, fields, cv_mode, published_at, created_at, updated_at)
SELECT pg_temp.uid('form' || job.id), job.company_id, job.id, 1,
  jsonb_build_array(
    jsonb_build_object('key', k_short, 'type', 'short_text', 'label', 'Current title', 'helpText', null,
                       'required', true, 'presetKey', null, 'config', '{"maxLength": 200}'::jsonb),
    jsonb_build_object('key', k_long, 'type', 'long_text', 'label', 'Why this role?', 'helpText', null,
                       'required', true, 'presetKey', null, 'config', '{"maxLength": 1500}'::jsonb),
    jsonb_build_object('key', k_yes, 'type', 'yes_no', 'label', 'Can you relocate?', 'helpText', null,
                       'required', true, 'presetKey', null, 'config', '{}'::jsonb),
    jsonb_build_object('key', k_num, 'type', 'number', 'label', 'Years of experience', 'helpText', null,
                       'required', true, 'presetKey', null,
                       'config', '{"min": null, "max": null, "integerOnly": true}'::jsonb)),
  'optional', CASE WHEN status <> 'draft' THEN now() - interval '400 days' END, now() - interval '401 days', now()
FROM job JOIN form ON form.job_id = job.id;

CREATE TEMP TABLE stage AS
SELECT job.id AS job_id, company_id, s.*, pg_temp.uid(s.name || job.id) AS id
FROM job, (VALUES ('Applied', 0, 'normal', 'received'), ('Screening', 1, 'normal', 'in_review'),
                  ('Interview', 2, 'normal', 'interview'), ('Offer', 3, 'normal', 'offer'),
                  ('Rejected', 4, 'rejected', 'closed'), ('Hired', 5, 'hired', 'closed'))
          AS s(name, position, kind, public_label);
INSERT INTO stages (id, company_id, job_id, name, position, kind, public_label, created_at, updated_at)
SELECT id, company_id, job_id, name, position, kind, public_label, now(), now() FROM stage;

-- 312 Applications per non-draft Job in company-1, 67 elsewhere. Of 100: 40 Applied, 10 Screening,
-- 6 Interview, 2 Offer, 38 Rejected (10 of them by a Screening rule), 4 Hired.
CREATE TEMP TABLE app AS
SELECT a.*, pg_temp.uid('application' || key) AS id, pg_temp.uid('candidate' || key) AS candidate_id,
       CASE WHEN roll < 40 THEN 'Applied' WHEN roll < 50 THEN 'Screening' WHEN roll < 56 THEN 'Interview'
            WHEN roll < 58 THEN 'Offer' WHEN roll < 96 THEN 'Rejected' ELSE 'Hired' END AS stage_name,
       roll BETWEEN 58 AND 67 AS screening_rejected,
       now() - interval '1 minute' * pg_temp.pick('when' || key, 400 * 24 * 60) AS submitted_at,
       format('applicant-%s@scale.example', n) AS email, '+2010' || lpad(n::text, 8, '0') AS phone,
       pg_temp.pick('cv' || key, 10) < 8 AS has_cv
FROM (
  SELECT job.c, job.j, job.id AS job_id, job.company_id, format('%s-%s-%s', c, j, i) AS key, i,
         row_number() OVER (ORDER BY c, j, i) AS n, pg_temp.pick(format('stage%s-%s-%s', c, j, i), 100) AS roll
  FROM job, LATERAL generate_series(1, CASE WHEN c = 1 THEN 312 ELSE 67 END) i
  WHERE status <> 'draft'
) a;
CREATE UNIQUE INDEX ON app (id);
ANALYZE app;

INSERT INTO candidates (id, company_id, email, name, phone, created_at, updated_at)
SELECT candidate_id, company_id, email, 'Applicant ' || n, phone, submitted_at, submitted_at FROM app;

INSERT INTO applications (id, company_id, job_id, candidate_id, email, phone, form_version_id, stage_id, status,
                          answers, source, screening_rejected, submitted_at, updated_at)
SELECT app.id, app.company_id, app.job_id, candidate_id, email, phone, pg_temp.uid('form' || app.job_id), stage.id,
       CASE stage.kind WHEN 'normal' THEN 'active' ELSE stage.kind END,
       jsonb_build_object(k_short, 'Engineer', k_long, repeat('I enjoy this kind of work. ', 40),
                          k_yes, roll % 2 = 0, k_num, roll % 15),
       (ARRAY['linkedin', 'referral', NULL])[1 + roll % 3], screening_rejected, submitted_at, submitted_at
FROM app JOIN form ON form.job_id = app.job_id
JOIN stage ON stage.job_id = app.job_id AND stage.name = app.stage_name;

UPDATE jobs SET last_application_at = last.at
FROM (SELECT job_id, max(submitted_at) AS at FROM app GROUP BY job_id) last WHERE last.job_id = jobs.id;

INSERT INTO application_events (company_id, application_id, type, to_stage_id, data, created_at)
SELECT company_id, id, 'applied', pg_temp.uid('Applied' || job_id), '{"source": null}'::jsonb, submitted_at FROM app
UNION ALL
SELECT company_id, id, 'auto_rejected', pg_temp.uid('Rejected' || job_id), '{"rules": []}'::jsonb, submitted_at
FROM app WHERE screening_rejected
UNION ALL
SELECT company_id, id, CASE stage_name WHEN 'Rejected' THEN 'rejected' WHEN 'Hired' THEN 'hired' ELSE 'stage_changed' END,
       pg_temp.uid(stage_name || job_id),
       jsonb_build_object('fromStageName', 'Applied', 'toStageName', stage_name), submitted_at + interval '1 day'
FROM app WHERE stage_name <> 'Applied' AND NOT screening_rejected;

INSERT INTO notes (company_id, application_id, author_id, body, created_at, updated_at)
SELECT company_id, id, pg_temp.uid('user' || c || '-2'), 'Spoke on the phone, worth a second look.',
       submitted_at + interval '2 days', submitted_at + interval '2 days'
FROM app WHERE roll % 3 = 0;
INSERT INTO ratings (company_id, application_id, user_id, overall, criteria, created_at, updated_at)
SELECT company_id, id, pg_temp.uid('user' || c || '-' || m), 1 + pg_temp.pick('rate' || key || m, 5),
       '{"communication": 4}', submitted_at, submitted_at
FROM app, generate_series(1, 2) m WHERE stage_name IN ('Screening', 'Interview', 'Offer', 'Hired') AND (roll + m) % 2 = 0;
INSERT INTO application_views (company_id, membership_id, application_id, seen_at)
SELECT company_id, pg_temp.uid('membership' || c || '-' || m), id, now()
FROM app, generate_series(1, 3) m WHERE pg_temp.pick('seen' || key || m, 10) < 4;

INSERT INTO files (id, company_id, job_id, application_id, purpose, storage_key, original_name, mime_type,
                   size_bytes, status, uploaded_at, created_at)
SELECT pg_temp.uid('cv' || key), company_id, job_id, id, 'cv', 'scale/' || key, 'cv.pdf', 'application/pdf',
       200000, 'uploaded', submitted_at, submitted_at
FROM app WHERE has_cv;
INSERT INTO cv_texts (company_id, job_id, file_id, status, text, extractor_version, created_at)
SELECT company_id, job_id, pg_temp.uid('cv' || key), 'readable',
       (SELECT string_agg(md5(key || line), ' ') FROM generate_series(1, 90) line), 5, submitted_at
FROM app WHERE has_cv;

INSERT INTO job_requirement_versions (company_id, job_id, version, requirements, created_at)
SELECT company_id, id, 1,
       (SELECT jsonb_agg(jsonb_build_object('id', pg_temp.uid('req' || id || r), 'text', 'Requirement ' || r,
                'tier', CASE WHEN r <= 2 THEN 'must_have' ELSE 'nice_to_have' END, 'keywords', jsonb_build_array('kw' || r)))
        FROM generate_series(1, 5) r), now() - interval '400 days'
FROM job WHERE status <> 'draft';
-- Everything matches, except the first must-have for one Application in four.
INSERT INTO application_requirement_results (company_id, job_id, application_id, version, results, missed_must_have,
                                             must_haves_matched, nice_to_haves_matched, checked_at)
SELECT company_id, job_id, id, 1,
       (SELECT jsonb_object_agg(pg_temp.uid('req' || job_id || r),
                CASE WHEN r = 1 AND roll % 4 = 0 THEN '{"matched": false, "terms": []}'::jsonb
                     ELSE '{"matched": true, "terms": ["kw"]}'::jsonb END)
        FROM generate_series(1, 5) r),
       roll % 4 = 0, CASE WHEN roll % 4 = 0 THEN 1 ELSE 2 END, 3, submitted_at
FROM app WHERE has_cv;
INSERT INTO application_match_scores (company_id, job_id, application_id, status, requirements_version, model, scores, score,
                                      chunker_version, updated_at)
SELECT company_id, job_id, id, 'scored', 1, 'scale-model',
       (SELECT jsonb_object_agg(pg_temp.uid('req' || job_id || r), 0.45) FROM generate_series(1, 5) r),
       0.3 + pg_temp.pick('score' || key, 40) / 100.0, 1, submitted_at
FROM app WHERE has_cv;

-- Vectors are large, so only company-1's job-1 has them: 5 Requirements, 8 chunks per CV.
INSERT INTO requirement_embeddings (company_id, job_id, version, requirement_id, model, dimensions, vector)
SELECT company_id, id, 1, pg_temp.uid('req' || id || r), 'scale-model', 1024, array_fill(0.03125::real, ARRAY[1024])
FROM job, generate_series(1, 5) r WHERE c = 1 AND j = 1;
INSERT INTO cv_chunk_embeddings (company_id, job_id, application_id, chunk_index, chunker_version, model, dimensions, vector)
SELECT company_id, job_id, id, chunk, 1, 'scale-model', 1024, array_fill(0.03125::real, ARRAY[1024])
FROM app, generate_series(0, 7) chunk WHERE c = 1 AND j = 1 AND has_cv;

COMMIT;
VACUUM ANALYZE;
SELECT (SELECT count(*) FROM applications) AS applications,
       (SELECT count(*) FROM applications WHERE company_id = (SELECT id FROM companies WHERE slug = 'company-1')) AS company_1,
       (SELECT count(*) FROM application_events) AS events, pg_size_pretty(pg_database_size(current_database())) AS size;
