"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { useMe } from "@/components/app/MeProvider";
import { useTracking } from "@/components/app/TrackingProvider";
import { Toast, type ToastMessage } from "@/components/app/Toast";
import { Icon } from "@/components/Icon";
import { ApplyControl, SaveButton } from "@/components/jobs/JobActions";
import { JobListCard } from "@/components/jobs/JobListCard";
import { PillarBars, ScoreCircle } from "@/components/jobs/ScoreParts";
import { ApiError, authedFetch } from "@/lib/api";
import {
  applyLabel,
  ctcLabel,
  jobHref,
  placeLabel,
  sourceLabel,
  updatedLabel,
  type JobCard,
  type JobList,
  type JobState,
} from "@/lib/jobs";
import { setHidden } from "@/lib/tracking";

const PAGE = 50;

type Loaded = JobList & { key: string };

function listUrl(query: string, only80: boolean, offset: number): string {
  const params = new URLSearchParams({ limit: String(PAGE), offset: String(offset) });
  if (query) params.set("q", query);
  if (only80) params.set("min_score", "80");
  return `/jobs?${params}`;
}

// The Matched Jobs screen (mockup: dashboard.html): ranked list on the left,
// the selected job's score breakdown on the right.
export function MatchedJobs() {
  const router = useRouter();
  const { me } = useMe();
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [only80, setOnly80] = useState(false);
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastId = useRef(0);
  const closeToast = useCallback(() => setToast(null), []);
  const { refresh } = useTracking();

  // Wait until typing pauses before searching.
  useEffect(() => {
    const t = setTimeout(() => setQuery(input.trim()), 300);
    return () => clearTimeout(t);
  }, [input]);

  const key = `${query}|${only80}`;
  useEffect(() => {
    let cancelled = false;
    authedFetch<JobList>(listUrl(query, only80, 0))
      .then((res) => {
        if (cancelled) return;
        setData({ ...res, key: `${query}|${only80}` });
        setError(null);
      })
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 409) router.replace("/onboarding");
        else setError("Couldn't load your matches. Check that the API is running, then refresh.");
      });
    return () => {
      cancelled = true;
    };
  }, [query, only80, router]);

  const loading = !error && data?.key !== key;
  const jobs = data?.jobs ?? [];
  const selected = jobs.find((j) => j.job_id === selectedId) ?? jobs[0] ?? null;
  const filtered = Boolean(query) || only80;

  async function loadMore() {
    if (!data) return;
    setLoadingMore(true);
    try {
      const more = await authedFetch<JobList>(listUrl(query, only80, data.jobs.length));
      setData((d) => (d && d.key === key ? { ...d, jobs: [...d.jobs, ...more.jobs] } : d));
    } finally {
      setLoadingMore(false);
    }
  }

  // Save / apply / hide from a card or the side panel.
  function update(next: JobState) {
    const old = data?.jobs.find((j) => j.job_id === next.job_id);
    if (!old) return;
    if (next.hidden_at && !old.hidden_at) {
      // "Not interested": take it out of the list, with an Undo.
      setToast({ id: ++toastId.current, text: `Hidden "${old.title}"`, action: { label: "Undo", onClick: () => restore(old) } });
      // The action reports twice (instant guess, then the server's answer); count it once.
      setData((d) =>
        d && d.jobs.some((j) => j.job_id === next.job_id)
          ? { ...d, total: d.total - 1, jobs: d.jobs.filter((j) => j.job_id !== next.job_id) }
          : d,
      );
      return;
    }
    setData((d) => d && { ...d, jobs: d.jobs.map((j) => (j.job_id === next.job_id ? { ...j, ...next } : j)) });
  }

  // Undo a hide: un-hide on the server and put the card back where it was in the ranking.
  function restore(job: JobCard) {
    setHidden(job.job_id, false)
      .then((state) => {
        refresh();
        setData((d) => {
          if (!d || d.jobs.some((j) => j.job_id === job.job_id)) return d;
          const jobs = [...d.jobs, { ...job, ...state }].sort((a, b) => b.score - a.score);
          return { ...d, total: d.total + 1, jobs };
        });
      })
      .catch(() => setToast({ id: ++toastId.current, text: "Couldn't undo. The job is under Saved > Not interested." }));
  }

  function select(job: JobCard) {
    // Narrow screens have no side panel: go straight to the details page.
    if (window.matchMedia("(min-width: 1280px)").matches) setSelectedId(job.job_id);
    else router.push(jobHref(job.job_id));
  }

  return (
    <main className="flex-1 flex flex-col min-w-0">
      <header className="bg-surface-container-lowest border-b border-outline-variant px-4 sm:px-6 py-4 flex flex-col gap-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-headline text-headline-lg text-on-surface">Matched Jobs Across India</h1>
            <p className="font-body text-body-sm text-on-surface-variant">
              {data ? `${data.total} matched role${data.total === 1 ? "" : "s"}` : "Finding your matches…"} from company career
              pages • New jobs every morning
            </p>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <label className="relative flex items-center w-full md:w-72">
              <span className="sr-only">Search jobs</span>
              <Icon name="search" className="text-outline text-title-md absolute left-3 pointer-events-none" />
              <input
                type="search"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Search role, company, or city..."
                maxLength={80}
                className="w-full pl-9 pr-3 py-2 rounded bg-surface border border-outline-variant font-body text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
            </label>
            {data && (
              <span
                className={`inline-flex items-center gap-2 px-3 py-2 rounded font-label text-label-md whitespace-nowrap shrink-0 ${
                  data.stale
                    ? "bg-warning-container text-on-warning-container"
                    : "bg-surface-container-low border border-outline-variant text-on-surface-variant"
                }`}
                title="The job feed refreshes once every morning"
              >
                <Icon name={data.stale ? "history" : "schedule"} className={`text-title-md ${data.stale ? "" : "text-primary"}`} />
                {updatedLabel(data.updated_at)}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={only80}
            onClick={() => setOnly80((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border font-label text-label-md ${
              only80
                ? "bg-primary text-on-primary border-primary"
                : "bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container-low"
            }`}
          >
            <Icon name="verified" className="text-body-md" />
            80%+ Match Only
          </button>
        </div>
      </header>

      {data?.stale && (
        <div className="mx-4 sm:mx-6 mt-6 p-3.5 rounded bg-warning-container/60 border border-outline-variant flex items-start gap-2.5" role="status">
          <Icon name="warning" className="text-title-md text-warning shrink-0" />
          <p className="font-body text-body-sm text-on-surface">
            <strong>Today&apos;s job refresh is running late.</strong> You&apos;re seeing jobs collected earlier. Some may have
            closed. We&apos;ll update this list as soon as new jobs arrive.
          </p>
        </div>
      )}

      {error ? (
        <p className="p-6 font-body text-body-md text-error">{error}</p>
      ) : loading && !data ? (
        <ListSkeleton />
      ) : jobs.length === 0 && !filtered ? (
        <NoMatches scored={data?.scored ?? 0} minScore={data?.min_score ?? 50} digest={me?.profile.digest_opt_in ?? false} />
      ) : (
        <div className={`flex-1 grid grid-cols-1 xl:grid-cols-12 gap-6 p-4 sm:p-6 items-start ${loading ? "opacity-60" : ""}`}>
          <section aria-label="Matched jobs list" className="xl:col-span-7 flex flex-col gap-4 min-w-0">
            {jobs.length === 0 ? (
              <FilterEmpty
                onClear={() => {
                  setInput("");
                  setQuery("");
                  setOnly80(false);
                }}
              />
            ) : (
              jobs.map((job) => (
                <JobListCard
                  key={job.job_id}
                  job={job}
                  selected={job.job_id === selected?.job_id}
                  onSelect={() => select(job)}
                  onChange={update}
                />
              ))
            )}
            {data && data.jobs.length < data.total && (
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="self-center px-5 py-2.5 rounded border border-outline-variant bg-surface-container-lowest text-on-surface font-label text-label-lg hover:bg-surface-container-low disabled:opacity-60"
              >
                {loadingMore ? "Loading…" : `Show more (${data.total - data.jobs.length} left)`}
              </button>
            )}
          </section>
          {selected && <Preview job={selected} onChange={update} />}
        </div>
      )}
      <Toast toast={toast} onClose={closeToast} />
    </main>
  );
}

function Preview({ job, onChange }: { job: JobCard; onChange: (next: JobState) => void }) {
  const ctc = ctcLabel(job.ctc_min_lpa, job.ctc_max_lpa);
  return (
    <aside
      aria-label="Selected job match breakdown"
      className="hidden xl:flex xl:col-span-5 bg-surface-container-lowest border border-outline-variant rounded-md p-6 flex-col gap-5 xl:sticky xl:top-6 min-w-0"
    >
      <div className="flex items-start justify-between gap-4 pb-4 border-b border-outline-variant">
        <div className="min-w-0">
          <span className="font-label text-label-md text-secondary">Collected from {sourceLabel(job.provider)}</span>
          <h2 className="font-headline text-headline-md text-on-surface mt-0.5">{job.title}</h2>
          <p className="font-body text-body-md text-on-surface-variant mt-1">
            {[job.company, placeLabel(job), ctc].filter(Boolean).join(" • ")}
          </p>
        </div>
        <ScoreCircle score={job.score} label={job.label} />
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="font-title text-title-md text-on-surface">Why you match this role</h3>
        <PillarBars job={job} reasons />
      </div>
      <div className="flex flex-wrap items-start gap-3">
        <SaveButton job={job} onChange={onChange} />
        <ApplyControl job={job} onChange={onChange} />
      </div>
      <div className="flex flex-col sm:flex-row gap-3 pt-1">
        <Link
          href={jobHref(job.job_id)}
          className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-outline-variant bg-surface-container-lowest text-on-surface font-label text-label-lg hover:bg-surface-container-low"
        >
          View Full Details
        </Link>
        {job.apply_url && (
          <a
            href={job.apply_url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container"
          >
            {applyLabel(job)}
            <Icon name="open_in_new" className="text-title-md" />
          </a>
        )}
      </div>
    </aside>
  );
}

function NoMatches({ scored, minScore, digest }: { scored: number; minScore: number; digest: boolean }) {
  return (
    <section className="p-4 sm:p-6">
      <div className="max-w-2xl mx-auto bg-surface-container-lowest border border-outline-variant rounded-md p-8 sm:p-10 flex flex-col items-center text-center gap-4">
        <div className="w-14 h-14 rounded-md bg-primary-soft text-on-primary-soft flex items-center justify-center">
          <Icon name="travel_explore" className="text-headline-md" />
        </div>
        <h2 className="font-headline text-headline-md text-on-surface">No strong matches yet</h2>
        <p className="font-body text-body-md text-on-surface-variant max-w-md text-pretty">
          {scored === 0
            ? "There are no open jobs in the feed right now. New jobs arrive every morning."
            : `We scored ${scored.toLocaleString("en-IN")} open jobs against your profile and none reached ${minScore}%. Adding skills, cities or work modes usually helps. New jobs arrive every morning.`}
        </p>
        <Link
          href="/onboarding"
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container"
        >
          <Icon name="tune" className="text-title-md" />
          Edit Profile
        </Link>
        {digest && (
          <p className="font-body text-body-sm text-on-surface-variant pt-2">
            Your daily email digest will tell you when new 80%+ matches land.
          </p>
        )}
      </div>
    </section>
  );
}

function FilterEmpty({ onClear }: { onClear: () => void }) {
  return (
    <div className="bg-surface-container-lowest border border-outline-variant rounded-md p-8 flex flex-col items-center text-center gap-3">
      <Icon name="filter_alt_off" className="text-headline-lg text-outline" />
      <h2 className="font-title text-title-lg text-on-surface">No jobs match these filters</h2>
      <p className="font-body text-body-md text-on-surface-variant">Try another search, or turn off 80%+ Match Only.</p>
      <button
        type="button"
        onClick={onClear}
        className="mt-1 inline-flex items-center gap-2 px-4 py-2 rounded border border-outline-variant bg-surface-container-lowest text-on-surface font-label text-label-lg hover:bg-surface-container-low"
      >
        Clear Filters
      </button>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="p-4 sm:p-6 flex flex-col gap-4 xl:w-7/12" aria-busy="true" aria-label="Loading jobs">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-36 rounded-md bg-surface-container-low border border-outline-variant animate-pulse" />
      ))}
    </div>
  );
}
