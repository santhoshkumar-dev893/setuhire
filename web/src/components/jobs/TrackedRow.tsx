// One job in the Saved and Applied lists: a compact row that links to the
// job, with page-specific controls on the right.
import Link from "next/link";
import type { ReactNode } from "react";

import { ScorePill } from "@/components/jobs/ScoreParts";
import { jobHref, placeLabel, type JobCard } from "@/lib/jobs";

export function TrackedRow({ job, meta, children }: { job: JobCard; meta?: ReactNode; children?: ReactNode }) {
  return (
    <li className="bg-surface-container-lowest border border-outline-variant rounded-md p-4 sm:p-5 flex flex-col md:flex-row md:items-center gap-4">
      <div className="flex items-start gap-3.5 min-w-0 flex-1">
        <div
          className="w-10 h-10 rounded bg-surface-container text-on-surface flex items-center justify-center font-headline text-title-md shrink-0"
          aria-hidden="true"
        >
          {(job.company ?? "?").charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={jobHref(job.job_id)} className="font-title text-title-md text-on-surface hover:text-primary hover:underline">
              {job.title}
            </Link>
            {!job.is_open && (
              <span className="px-2 py-0.5 rounded-full bg-error-container text-on-error-container font-label text-label-md">
                Job closed
              </span>
            )}
          </div>
          <p className="font-body text-body-sm text-on-surface-variant">{[job.company, placeLabel(job)].filter(Boolean).join(" • ")}</p>
          {meta && <div className="font-body text-body-sm text-on-surface-variant mt-1">{meta}</div>}
        </div>
        <div className="md:hidden">
          <ScorePill score={job.score} label={job.label} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 md:justify-end">
        <div className="hidden md:block">
          <ScorePill score={job.score} label={job.label} />
        </div>
        {children}
      </div>
    </li>
  );
}

export function EmptyState({ icon, title, children }: { icon: string; title: string; children: ReactNode }) {
  return (
    <div className="bg-surface-container-lowest border border-outline-variant rounded-md p-8 sm:p-10 flex flex-col items-center text-center gap-3">
      <div className="w-14 h-14 rounded-md bg-primary-soft text-on-primary-soft flex items-center justify-center">
        <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
          {icon}
        </span>
      </div>
      <h2 className="font-headline text-headline-md text-on-surface">{title}</h2>
      <div className="font-body text-body-md text-on-surface-variant max-w-md text-pretty">{children}</div>
    </div>
  );
}
