-- Minimal stand-ins for the Supabase and scraper tables our migrations
-- and queries depend on. Only used by tests on a throwaway database.
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text);

CREATE TABLE IF NOT EXISTS public.jobs (
    job_id        text PRIMARY KEY,
    company       text,
    job_title     text,
    is_active     boolean DEFAULT true,
    closed_at     timestamptz,
    duplicate_of  text
);

CREATE TABLE IF NOT EXISTS public.skills (
    skill_name        text PRIMARY KEY,
    validation_status text DEFAULT 'pending'
);
