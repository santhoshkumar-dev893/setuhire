"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Icon } from "@/components/Icon";
import { ApplyControl } from "@/components/jobs/JobActions";
import { EmptyState, TrackedRow } from "@/components/jobs/TrackedRow";
import { ApiError, authedFetch } from "@/lib/api";
import { STATUSES, type AppStatus, type JobCard, type JobState } from "@/lib/jobs";
import { downloadAppliedCsv } from "@/lib/tracking";

type TrackedList = { jobs: JobCard[]; total: number };

// The application tracker: every job the user marked as applied, newest first,
// with a status per job, search, a status filter and a CSV export.
export function AppliedJobs() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<AppStatus | "">("");
  const [jobs, setJobs] = useState<JobCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);

  // Wait until the user stops typing before searching.
  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    const qs = params.toString();
    authedFetch<TrackedList>(`/me/jobs/applied${qs ? `?${qs}` : ""}`)
      .then((res) => {
        if (cancelled) return;
        setJobs(res.jobs);
        setError(null);
      })
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 409) router.replace("/onboarding");
        else setError("Couldn't load your applications. Check that the API is running, then refresh.");
      });
    return () => {
      cancelled = true;
    };
  }, [q, status, router]);

  // Keep the row on screen after a change (even Undo), so a misclick is easy to fix.
  function update(next: JobState) {
    setJobs((list) => list && list.map((j) => (j.job_id === next.job_id ? { ...j, ...next } : j)));
  }

  async function exportCsv() {
    setExporting(true);
    setExportError(false);
    try {
      await downloadAppliedCsv();
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }

  const filtering = q !== "" || status !== "";

  return (
    <main className="flex-1 flex flex-col min-w-0">
      <header className="bg-surface-container-lowest border-b border-outline-variant px-4 sm:px-6 py-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-headline text-headline-lg text-on-surface">Applied</h1>
            <p className="font-body text-body-sm text-on-surface-variant">
              Track where each application stands. Only you can see this.
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <button
              type="button"
              onClick={exportCsv}
              disabled={exporting || !jobs?.length}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded border border-outline-variant bg-surface-container-lowest text-on-surface font-label text-label-lg hover:bg-surface-container-low disabled:opacity-60"
            >
              <Icon name="download" className="text-title-md" />
              {exporting ? "Exporting…" : "Export CSV"}
            </button>
            {exportError && <p className="font-body text-body-sm text-error">Export failed. Try again.</p>}
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <label className="relative flex-1">
            <span className="sr-only">Search applications</span>
            <Icon
              name="search"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-title-md text-on-surface-variant pointer-events-none"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by company or role"
              className="w-full pl-10 pr-3 py-2.5 rounded border border-outline-variant bg-surface-container-lowest font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            />
          </label>
          <label className="sm:w-52">
            <span className="sr-only">Filter by status</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as AppStatus | "")}
              className="w-full px-3 py-2.5 rounded border border-outline-variant bg-surface-container-lowest font-label text-label-lg text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            >
              <option value="">All statuses</option>
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      <section className="p-4 sm:p-6 flex flex-col gap-3 max-w-5xl w-full">
        {error ? (
          <p className="font-body text-body-md text-error">{error}</p>
        ) : jobs == null ? (
          [0, 1, 2].map((i) => <div key={i} className="h-24 rounded-md bg-surface-container-low border border-outline-variant animate-pulse" />)
        ) : jobs.length === 0 ? (
          filtering ? (
            <EmptyState icon="search_off" title="No matches">
              No applications match your search or filter.
            </EmptyState>
          ) : (
            <EmptyState icon="task_alt" title="No applications yet">
              <p>
                After you apply on a company&rsquo;s site, tap &ldquo;Mark as applied&rdquo; on the job in{" "}
                <Link href="/dashboard" className="text-primary hover:underline">
                  Matched Jobs
                </Link>{" "}
                and it will show up here.
              </p>
            </EmptyState>
          )
        ) : (
          <>
            <p className="font-body text-body-sm text-on-surface-variant tabular-nums">
              {jobs.length} {jobs.length === 1 ? "application" : "applications"}
            </p>
            <ul className="flex flex-col gap-3">
              {jobs.map((job) => (
                <TrackedRow key={job.job_id} job={job}>
                  <ApplyControl job={job} onChange={update} />
                </TrackedRow>
              ))}
            </ul>
          </>
        )}
      </section>
    </main>
  );
}
