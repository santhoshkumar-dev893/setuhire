-- Test data for the end-to-end tests. Loaded by scripts/db-reset.mjs into a
-- throwaway local database, never into Supabase.
--
-- The "Priya" persona used by most tests (see tests/fixtures.ts):
--   skills Python, FastAPI, PostgreSQL, Docker; target role Backend Engineer;
--   4 years; expects ₹20 LPA; 30-day notice; Bengaluru; hybrid or onsite.
-- Expected match scores for Priya are in the comments (api/app/scoring.py).

INSERT INTO public.skills (skill_name, validation_status) VALUES
  ('Python', 'approved'), ('FastAPI', 'approved'), ('PostgreSQL', 'approved'),
  ('Docker', 'approved'), ('Django', 'approved'), ('Kubernetes', 'approved'),
  ('React', 'approved'), ('Go', 'approved'), ('Pytorch', 'pending'),
  ('Pythonish', 'rejected');

INSERT INTO public.jobs
  (job_id, provider, company, job_title, location, city, cities, work_mode, department, employment_type,
   apply_url, ctc_min_lpa, ctc_max_lpa, exp_min_years, exp_max_years, notice_period_days,
   skills, skills_detail, description, posted_at, scraped_at, last_seen_at, is_active, closed_at, duplicate_of)
VALUES
  -- 100 for Priya: every skill, title, CTC, notice, city and experience fit.
  ('e2e-job-001', 'greenhouse', 'Acme Fintech', 'Senior Backend Engineer', 'Bengaluru, Karnataka', 'Bengaluru', '{Bengaluru}', 'hybrid',
   'Engineering', 'Full-time', 'https://example.com/jobs/acme-backend', 18, 28, 3, 6, 60,
   '["python","fastapi","postgresql","docker"]',
   '[{"name":"Python","requirement":"mandatory"},{"name":"FastAPI","requirement":"mandatory"},{"name":"PostgreSQL","requirement":"preferred"},{"name":"Docker","requirement":"optional"}]',
   E'## About Acme\n\nWe build payment rails for small businesses.\n\n- Design APIs in **FastAPI**\n- Own PostgreSQL schemas',
   now() - interval '1 day', now() - interval '2 hours', now() - interval '1 hour', true, NULL, NULL),

  -- 94: raw HTML in the description must not run or render.
  ('e2e-job-008', 'lever', 'Safe Render Pvt Ltd', 'Backend Engineer', 'Bengaluru', 'Bengaluru', '{Bengaluru}', 'hybrid',
   'Platform', 'Full-time', 'https://example.com/jobs/safe-render', NULL, NULL, 2, 6, 30,
   '["python","fastapi"]',
   '[{"name":"Python","requirement":"mandatory"},{"name":"FastAPI","requirement":"preferred"}]',
   E'Read the [apply guide](https://example.com/guide) first.\n\n<script>window.__xss = 1</script>\n\n<img src="x" onerror="window.__xss = 2">\n\n**Bold text** stays bold.',
   now() - interval '2 days', now() - interval '30 hours', now() - interval '1 hour', true, NULL, NULL),

  -- 79: remote; Priya didn't pick remote. Just under the 80% filter.
  ('e2e-job-003', 'ashby', 'Nimbus Cloud', 'Backend Engineer (Remote)', 'Remote, India', NULL, '{}', 'remote',
   'Engineering', 'Full-time', 'https://example.com/jobs/nimbus', 20, 30, 3, 8, NULL,
   '["python","kubernetes"]',
   '[{"name":"Python","requirement":"mandatory"},{"name":"Kubernetes","requirement":"preferred"}]',
   'Remote-first team working on cloud cost tools.',
   now() - interval '3 days', now() - interval '3 days', now() - interval '1 hour', true, NULL, NULL),

  -- 56: weak skills fit, title doesn't match; still above the 50 floor.
  ('e2e-job-002', 'adzuna', 'Zenith Labs', 'Python Developer', 'Bengaluru', 'Bengaluru', '{Bengaluru}', 'onsite',
   NULL, NULL, 'https://example.com/jobs/zenith', NULL, NULL, 2, 5, NULL,
   '["python","django","aws"]',
   '[{"name":"Python","requirement":"mandatory"},{"name":"Django","requirement":"mandatory"},{"name":"AWS","requirement":"preferred"}]',
   NULL,
   now() - interval '5 days', now() - interval '5 days', now() - interval '1 hour', true, NULL, NULL),

  -- Hidden: Pune and not remote (Priya only picked Bengaluru).
  ('e2e-job-004', 'greenhouse', 'Deccan Systems', 'Backend Engineer', 'Pune', 'Pune', '{Pune}', 'hybrid',
   NULL, 'Full-time', 'https://example.com/jobs/deccan', 18, 26, 3, 6, 30,
   '["python","fastapi"]', '[{"name":"Python","requirement":"mandatory"}]', 'Pune role.',
   now() - interval '1 day', now() - interval '1 day', now() - interval '1 hour', true, NULL, NULL),

  -- Hidden from the list: closed. Its details page still opens.
  ('e2e-job-005', 'lever', 'Old Corp', 'Backend Engineer (Closed)', 'Bengaluru', 'Bengaluru', '{Bengaluru}', 'hybrid',
   NULL, NULL, 'https://example.com/jobs/old', NULL, NULL, NULL, NULL, NULL,
   '["python"]', '[{"name":"Python","requirement":"mandatory"}]', 'This role has been filled.',
   now() - interval '40 days', now() - interval '40 days', now() - interval '10 days', false, now() - interval '9 days', NULL),

  -- Hidden: a duplicate of e2e-job-001 posted on another board.
  ('e2e-job-006', 'adzuna', 'Acme Fintech', 'Senior Backend Engineer', 'Bengaluru', 'Bengaluru', '{Bengaluru}', 'hybrid',
   NULL, NULL, 'https://example.com/jobs/acme-dup', 18, 28, 3, 6, 60,
   '["python","fastapi"]', '[{"name":"Python","requirement":"mandatory"}]', 'Duplicate post.',
   now() - interval '1 day', now() - interval '1 day', now() - interval '1 hour', true, NULL, 'e2e-job-001'),

  -- 26: below the 50 floor, so only seen with min_score=0.
  ('e2e-job-007', 'adzuna', 'Quick Data Services', 'Data Entry Operator', 'Bengaluru', 'Bengaluru', '{Bengaluru}', 'onsite',
   NULL, NULL, 'https://example.com/jobs/data-entry', 2, 3, NULL, NULL, NULL,
   '["excel","tally"]', '[{"name":"Excel","requirement":"mandatory"},{"name":"Tally","requirement":"mandatory"}]', 'Typing work.',
   now() - interval '1 day', now() - interval '1 day', now() - interval '1 hour', true, NULL, NULL);

-- 52 filler jobs scoring 77 each, so the list has more than one page (50).
INSERT INTO public.jobs
  (job_id, provider, company, job_title, location, city, cities, work_mode, apply_url,
   exp_min_years, exp_max_years, skills, skills_detail, posted_at, scraped_at, last_seen_at, is_active)
SELECT
  format('e2e-fill-%s', lpad(n::text, 3, '0')), 'greenhouse', format('Filler Co %s', n),
  format('Platform Engineer %s', n), 'Bengaluru', 'Bengaluru', '{Bengaluru}', 'hybrid',
  format('https://example.com/jobs/filler-%s', n), 6, 9,
  '["python"]', '[{"name":"Python","requirement":"mandatory"}]',
  now() - (n || ' days')::interval - interval '10 days', now() - interval '10 days', now() - interval '1 hour', true
FROM generate_series(1, 52) AS n;

-- 12 extra skills so /skills can be checked to stop at 10 suggestions.
INSERT INTO public.skills (skill_name, validation_status)
SELECT format('Zeta Skill %s', lpad(n::text, 2, '0')), 'approved' FROM generate_series(1, 12) AS n;
