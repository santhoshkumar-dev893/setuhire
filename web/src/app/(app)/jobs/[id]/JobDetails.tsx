"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Markdown from "react-markdown";

import { Icon } from "@/components/Icon";
import { ApplyControl, HideButton, SaveButton } from "@/components/jobs/JobActions";
import { PillarBars, ScoreCircle } from "@/components/jobs/ScoreParts";
import { ApiError, authedFetch } from "@/lib/api";
import {
  applyLabel,
  ctcLabel,
  expLabel,
  LABEL_TEXT,
  noticeLabel,
  placeLabel,
  postedLabel,
  scoreStyle,
  sourceLabel,
  updatedLabel,
  type JobDetail,
  type JobState,
} from "@/lib/jobs";

type State = { id: string; job: JobDetail | null; error: string | null };

// Job Details (mockup: job-details.html): the full post, the score
// breakdown with reasons, and the skills you have or are missing.
export function JobDetails() {
  const { id } = useParams<{ id: string }>();
  const jobId = decodeURIComponent(id);
  const router = useRouter();
  const [state, setState] = useState<State | null>(null);

  useEffect(() => {
    let cancelled = false;
    authedFetch<JobDetail>(`/jobs/${encodeURIComponent(jobId)}`)
      .then((job) => !cancelled && setState({ id: jobId, job, error: null }))
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 409) return router.replace("/onboarding");
        const msg = e instanceof ApiError && e.status === 404 ? "This job isn't in our feed any more." : "Couldn't load this job.";
        setState({ id: jobId, job: null, error: msg });
      });
    return () => {
      cancelled = true;
    };
  }, [jobId, router]);

  const current = state?.id === jobId ? state : null;
  const job = current?.job;

  return (
    <main className="flex-1 px-4 sm:px-6 py-6 flex flex-col gap-6 max-w-6xl w-full mx-auto">
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 font-label text-label-lg text-on-surface-variant hover:text-primary"
        >
          <Icon name="arrow_back" className="text-title-md" />
          Back to Matched Jobs
        </Link>
        {job?.apply_url && job.is_open && (
          <a
            href={job.apply_url}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-2 px-5 py-2.5 rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container"
          >
            {applyLabel(job)}
            <Icon name="open_in_new" className="text-title-md" />
          </a>
        )}
      </div>

      {current?.error ? (
        <div className="bg-surface-container-lowest border border-outline-variant rounded-md p-8 text-center flex flex-col items-center gap-3">
          <Icon name="work_off" className="text-headline-lg text-outline" />
          <p className="font-body text-body-md text-on-surface">{current.error}</p>
          <Link href="/dashboard" className="font-label text-label-lg text-primary hover:underline">
            See your matched jobs
          </Link>
        </div>
      ) : !job ? (
        <div className="h-64 rounded-md bg-surface-container-low border border-outline-variant animate-pulse" aria-busy="true" />
      ) : (
        <Loaded
          job={job}
          onChange={(next: JobState) => setState((st) => (st?.job ? { ...st, job: { ...st.job, ...next } } : st))}
        />
      )}
    </main>
  );
}

function Loaded({ job, onChange }: { job: JobDetail; onChange: (next: JobState) => void }) {
  const facts = [
    ctcLabel(job.ctc_min_lpa, job.ctc_max_lpa),
    expLabel(job.exp_min_years, job.exp_max_years),
    noticeLabel(job.notice_period_days),
    job.employment_type,
  ].filter(Boolean) as string[];
  const meta = [job.company, job.location ?? placeLabel(job), postedLabel(job.posted_at)].filter(Boolean);
  const st = scoreStyle(job.label);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-8 flex flex-col gap-6 min-w-0">
        <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-6 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-4 min-w-0">
              <div className="w-12 h-12 rounded bg-primary text-on-primary flex items-center justify-center font-headline text-title-lg shrink-0" aria-hidden="true">
                {(job.company ?? "?").charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="px-2 py-0.5 rounded-full bg-surface-container-low border border-outline-variant font-label text-label-md text-on-surface">
                    Via {sourceLabel(job.provider)}
                  </span>
                  {job.is_new && (
                    <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md">
                      New today
                    </span>
                  )}
                </div>
                <h1 className="font-headline text-headline-lg text-on-surface">{job.title}</h1>
                <p className="font-body text-body-md text-on-surface-variant mt-1">{meta.join(" • ")}</p>
                {job.collected_at && (
                  <p className="font-body text-body-sm text-outline mt-0.5">{updatedLabel(job.collected_at).replace("Updated", "Last seen")}</p>
                )}
              </div>
            </div>
            <div className="flex flex-col items-center gap-1">
              <ScoreCircle score={job.score} label={job.label} size="lg" />
              <span className={`font-label text-label-md ${st.text}`}>{LABEL_TEXT[job.label]}</span>
            </div>
          </div>
          {!job.is_open && (
            <p className="p-3 rounded bg-warning-container text-on-warning-container font-body text-body-sm" role="status">
              This job is closed: the company has taken the post down.
            </p>
          )}
          {facts.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 border-t border-outline-variant font-body text-body-md text-on-surface">
              {facts.map((f, i) => (
                <span key={f} className="flex items-center gap-3">
                  {i > 0 && <span className="text-outline">•</span>}
                  <span className={f.startsWith("₹") ? "font-mono text-mono-md tabular-nums" : ""}>{f}</span>
                </span>
              ))}
            </div>
          )}
        </section>

        <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-6 flex flex-col gap-4">
          <h2 className="font-title text-title-lg text-on-surface">About the role</h2>
          {job.description ? (
            // Job posts are Markdown (the scraper converts the ATS HTML).
            // react-markdown doesn't render raw HTML, so a post can't inject scripts.
            <div className="job-description font-body text-body-md text-on-surface">
              <Markdown
                components={{
                  a: ({ href, children }) => (
                    <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline">
                      {children}
                    </a>
                  ),
                }}
              >
                {job.description}
              </Markdown>
            </div>
          ) : (
            <p className="font-body text-body-md text-on-surface-variant">
              The post has no description here. Open it on {job.company ?? "the company site"} for the full details.
            </p>
          )}
        </section>
      </div>

      <aside className="lg:col-span-4 flex flex-col gap-6 lg:sticky lg:top-6 min-w-0">
        <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-6 flex flex-col gap-4">
          <h2 className="font-title text-title-lg text-on-surface">Match Score Breakdown</h2>
          <PillarBars job={job} reasons />
        </section>

        {(job.matched_skills.length > 0 || job.missing_skills.length > 0) && (
          <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-6 flex flex-col gap-3">
            <h2 className="font-title text-title-lg text-on-surface">Skills this job asks for</h2>
            <div className="flex flex-wrap gap-2">
              {job.matched_skills.map((s) => (
                <span key={s} className="px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-md">
                  ✓ {s}
                </span>
              ))}
              {job.missing_skills.map((s) => (
                <span key={s} className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-variant border border-outline-variant font-label text-label-md">
                  {s}
                </span>
              ))}
            </div>
            {job.missing_skills.length > 0 && (
              <p className="font-body text-body-sm text-on-surface-variant">
                Grey skills aren&apos;t in your profile. If you have them,{" "}
                <Link href="/onboarding" className="text-primary hover:underline">
                  add them
                </Link>{" "}
                to raise your score.
              </p>
            )}
          </section>
        )}

        <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-6 flex flex-col gap-3">
          {job.apply_url && job.is_open && (
            <a
              href={job.apply_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container"
            >
              {applyLabel(job)}
              <Icon name="open_in_new" className="text-title-md" />
            </a>
          )}
          <ApplyControl job={job} onChange={onChange} full />
          <div className="grid grid-cols-2 gap-3">
            <SaveButton job={job} onChange={onChange} />
            <HideButton job={job} onChange={onChange} />
          </div>
          {job.hidden_at && (
            <p className="font-body text-body-sm text-on-surface-variant">Hidden from Matched Jobs.</p>
          )}
        </section>
      </aside>
    </div>
  );
}
