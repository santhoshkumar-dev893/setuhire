"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Icon } from "@/components/Icon";
import { ApplyControl, HideButton, SaveButton } from "@/components/jobs/JobActions";
import { EmptyState, TrackedRow } from "@/components/jobs/TrackedRow";
import { ApiError, authedFetch } from "@/lib/api";
import { applyLabel, shortDate, type JobCard, type JobState } from "@/lib/jobs";

type Tab = "open" | "closed" | "hidden";
type Lists = { saved: JobCard[]; hidden: JobCard[] };
type TrackedList = { jobs: JobCard[]; total: number };

const TABS: { key: Tab; label: string }[] = [
  { key: "open", label: "Open" },
  { key: "closed", label: "Closed" },
  { key: "hidden", label: "Not interested" },
];

// Saved jobs, split into still-open and closed, plus the jobs the user hid.
export function SavedJobs() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("open");
  const [lists, setLists] = useState<Lists | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([authedFetch<TrackedList>("/me/jobs/saved"), authedFetch<TrackedList>("/me/jobs/hidden")])
      .then(([saved, hidden]) => !cancelled && setLists({ saved: saved.jobs, hidden: hidden.jobs }))
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 409) router.replace("/onboarding");
        else setError("Couldn't load your saved jobs. Check that the API is running, then refresh.");
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  // Keep the job on screen with its new state; it leaves its tab on the next visit.
  function update(next: JobState) {
    const patch = (jobs: JobCard[]) => jobs.map((j) => (j.job_id === next.job_id ? { ...j, ...next } : j));
    setLists((l) => l && { saved: patch(l.saved), hidden: patch(l.hidden) });
  }

  const shown =
    lists == null
      ? []
      : tab === "hidden"
        ? lists.hidden
        : lists.saved.filter((j) => (tab === "open" ? j.is_open : !j.is_open));
  const count = (t: Tab) =>
    lists == null ? 0 : t === "hidden" ? lists.hidden.length : lists.saved.filter((j) => (t === "open") === j.is_open).length;

  return (
    <main className="flex-1 flex flex-col min-w-0">
      <header className="bg-surface-container-lowest border-b border-outline-variant px-4 sm:px-6 py-4 flex flex-col gap-4">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">Saved Jobs</h1>
          <p className="font-body text-body-sm text-on-surface-variant">Jobs you bookmarked. We tell you when one closes.</p>
        </div>
        <div role="tablist" aria-label="Saved jobs" className="flex gap-1 -mb-4">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`px-3 py-2.5 border-b-2 font-label text-label-lg whitespace-nowrap ${
                tab === t.key ? "border-primary text-primary" : "border-transparent text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {t.label}
              {lists && <span className="ml-1.5 tabular-nums">({count(t.key)})</span>}
            </button>
          ))}
        </div>
      </header>

      <section className="p-4 sm:p-6 flex flex-col gap-3 max-w-5xl w-full" role="tabpanel">
        {error ? (
          <p className="font-body text-body-md text-error">{error}</p>
        ) : lists == null ? (
          [0, 1, 2].map((i) => <div key={i} className="h-24 rounded-md bg-surface-container-low border border-outline-variant animate-pulse" />)
        ) : shown.length === 0 ? (
          <Empty tab={tab} />
        ) : (
          <ul className="flex flex-col gap-3">
            {shown.map((job) =>
              tab === "hidden" ? (
                <TrackedRow key={job.job_id} job={job} meta={job.hidden_at && `Hidden ${shortDate(job.hidden_at)}`}>
                  <HideButton job={job} onChange={update} />
                </TrackedRow>
              ) : (
                <TrackedRow key={job.job_id} job={job} meta={job.saved_at && `Saved ${shortDate(job.saved_at)}`}>
                  {job.is_open && job.apply_url && !job.applied_at && (
                    <a
                      href={job.apply_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container"
                    >
                      {applyLabel(job)}
                      <Icon name="open_in_new" className="text-title-md" />
                    </a>
                  )}
                  {job.is_open && <ApplyControl job={job} onChange={update} />}
                  <SaveButton job={job} onChange={update} compact />
                </TrackedRow>
              ),
            )}
          </ul>
        )}
      </section>
    </main>
  );
}

function Empty({ tab }: { tab: Tab }) {
  if (tab === "hidden")
    return (
      <EmptyState icon="visibility" title="Nothing hidden">
        Jobs you mark &ldquo;Not interested&rdquo; land here, so you can bring them back.
      </EmptyState>
    );
  if (tab === "closed")
    return (
      <EmptyState icon="event_busy" title="No closed jobs">
        When a company takes down a job you saved, it moves here.
      </EmptyState>
    );
  return (
    <EmptyState icon="bookmark" title="No saved jobs yet">
      <p>
        Tap the bookmark on any job in{" "}
        <Link href="/dashboard" className="text-primary hover:underline">
          Matched Jobs
        </Link>{" "}
        to keep it here.
      </p>
    </EmptyState>
  );
}
