-- Minimal stand-ins for the Supabase and scraper tables our migrations
-- and queries depend on. Only used by tests on a throwaway database.
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text);

-- The columns the app reads from the scraper's jobs table
-- (job-scraper: supabase_setup/init.sql + ingest_v2.sql).
CREATE TABLE IF NOT EXISTS public.jobs (
    job_id              text PRIMARY KEY,
    provider            text,
    company             text,
    job_title           text,
    location            text,
    description         text,
    city                text,
    cities              text[],
    work_mode           text,
    department          text,
    employment_type     text,
    apply_url           text,
    ctc_min_lpa         numeric(7,2),
    ctc_max_lpa         numeric(7,2),
    exp_min_years       numeric(4,1),
    exp_max_years       numeric(4,1),
    notice_period_days  smallint,
    skills              jsonb,
    skills_detail       jsonb,
    posted_at           timestamptz,
    scraped_at          timestamptz DEFAULT now(),
    last_seen_at        timestamptz,
    is_active           boolean DEFAULT true,
    closed_at           timestamptz,
    duplicate_of        text
);

CREATE TABLE IF NOT EXISTS public.skills (
    skill_name        text PRIMARY KEY,
    validation_status text DEFAULT 'pending'
);
