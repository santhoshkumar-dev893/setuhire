-- =====================================================================
-- 002: Target job titles on the profile (onboarding step 1).
-- Run after 001_app_schema.sql. Safe to run more than once.
-- =====================================================================

ALTER TABLE app.profiles
    ADD COLUMN IF NOT EXISTS target_roles text[] NOT NULL DEFAULT '{}';
