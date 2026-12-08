-- PR 5: save, hide and track applications.
-- Adds to app.user_jobs (one row per user and job, created in 001):
--   hidden_at          set when the user clicks "Not interested"; hidden jobs leave Matched Jobs
--   status             where an application stands; set when applied_at is set
--   status_changed_at  when status last changed
--   updated_at         last change of any kind
-- Safe to run more than once.
ALTER TABLE app.user_jobs ADD COLUMN IF NOT EXISTS hidden_at timestamptz;
ALTER TABLE app.user_jobs ADD COLUMN IF NOT EXISTS status text;
ALTER TABLE app.user_jobs ADD COLUMN IF NOT EXISTS status_changed_at timestamptz;
ALTER TABLE app.user_jobs ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_jobs_status_check') THEN
        ALTER TABLE app.user_jobs ADD CONSTRAINT user_jobs_status_check CHECK (
            status IS NULL OR status IN ('applied', 'interviewing', 'offer', 'rejected', 'withdrawn')
        );
    END IF;
END $$;

-- Applications made before this migration start as "applied".
UPDATE app.user_jobs SET status = 'applied', status_changed_at = applied_at
WHERE applied_at IS NOT NULL AND status IS NULL;

CREATE INDEX IF NOT EXISTS idx_user_jobs_hidden ON app.user_jobs (user_id) WHERE hidden_at IS NOT NULL;
