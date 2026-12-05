-- =====================================================================
-- 001: SetuHire app tables.
--
-- Run once in the Supabase SQL editor (same project as the scraper).
-- Safe to run more than once. It only adds a new `app` schema; the
-- scraper's tables in `public` are not changed.
-- =====================================================================

CREATE SCHEMA IF NOT EXISTS app;

-- One row per user. Filled in by onboarding and the settings screen.
CREATE TABLE IF NOT EXISTS app.profiles (
    user_id            uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name          text,
    skills             text[]   NOT NULL DEFAULT '{}',
    exp_years          numeric(4,1),
    current_ctc_lpa    numeric(7,2),
    expected_ctc_lpa   numeric(7,2),
    notice_days        smallint CHECK (notice_days IS NULL OR notice_days BETWEEN 0 AND 180),
    cities             text[]   NOT NULL DEFAULT '{}',   -- e.g. {'Bengaluru','Pune'}
    work_modes         text[]   NOT NULL DEFAULT '{}',   -- subset of {'remote','hybrid','onsite'}
    digest_opt_in      boolean  NOT NULL DEFAULT false,  -- unticked by default (DPDP)
    onboarded_at       timestamptz,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now()
);

-- Saved and applied jobs. One row per user and job.
CREATE TABLE IF NOT EXISTS app.user_jobs (
    user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    job_id      text NOT NULL REFERENCES public.jobs(job_id) ON DELETE CASCADE,
    saved_at    timestamptz,
    applied_at  timestamptz,
    note        text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, job_id)
);
CREATE INDEX IF NOT EXISTS idx_user_jobs_saved   ON app.user_jobs (user_id, saved_at DESC)   WHERE saved_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_user_jobs_applied ON app.user_jobs (user_id, applied_at DESC) WHERE applied_at IS NOT NULL;

-- One row per digest email sent, so a user never gets two on one day.
CREATE TABLE IF NOT EXISTS app.digest_log (
    user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    sent_on      date NOT NULL,
    job_ids      text[] NOT NULL DEFAULT '{}',
    provider_id  text,             -- message id from the email provider
    created_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, sent_on)
);

-- Row-level security on, with no policies: browsers using the public
-- (anon) key can't read these tables. Only the API's own database
-- connection can.
ALTER TABLE app.profiles   ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.user_jobs  ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.digest_log ENABLE ROW LEVEL SECURITY;
