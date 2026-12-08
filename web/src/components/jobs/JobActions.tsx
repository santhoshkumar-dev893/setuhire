"use client";

// Save, "Not interested" and application buttons, shared by Matched Jobs,
// Job Details, Saved and Applied. Each updates the screen straight away,
// then saves to the API; if the API call fails the change is undone.
import { useState } from "react";

import { useTracking } from "@/components/app/TrackingProvider";
import { Icon } from "@/components/Icon";
import { shortDate, STATUSES, type AppStatus, type JobState } from "@/lib/jobs";
import { clearApplication, setApplication, setHidden, setSaved } from "@/lib/tracking";

type Props = { job: JobState; onChange: (next: JobState) => void };

const now = () => new Date().toISOString();

// Runs an optimistic change: show `guess` now, then the API's answer (or roll back).
function useAction({ job, onChange }: Props) {
  const { refresh } = useTracking();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function run(guess: Partial<JobState>, call: () => Promise<JobState>) {
    const before = job;
    setBusy(true);
    setFailed(false);
    onChange({ ...job, ...guess });
    try {
      onChange(await call());
      refresh();
    } catch {
      onChange(before);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return { run, busy, failed };
}

export function SaveButton({ job, onChange, compact = false }: Props & { compact?: boolean }) {
  const { run, busy, failed } = useAction({ job, onChange });
  const saved = Boolean(job.saved_at);
  const label = saved ? "Saved" : "Save";
  return (
    <button
      type="button"
      disabled={busy}
      aria-pressed={saved}
      onClick={() =>
        run(saved ? { saved_at: null } : { saved_at: now(), hidden_at: null }, () => setSaved(job.job_id, !saved))
      }
      title={failed ? "Couldn't save. Try again." : saved ? "Remove from Saved" : "Save for later"}
      className={`inline-flex items-center justify-center gap-1.5 rounded border font-label text-label-lg disabled:opacity-60 ${
        compact ? "w-10 h-10" : "px-4 py-2.5"
      } ${
        saved
          ? "bg-primary-soft text-on-primary-soft border-primary"
          : "bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container-low"
      } ${failed ? "border-error" : ""}`}
    >
      <span className="material-symbols-outlined text-title-md" style={saved ? { fontVariationSettings: "'FILL' 1" } : undefined} aria-hidden="true">
        bookmark
      </span>
      {compact ? <span className="sr-only">{label}</span> : label}
    </button>
  );
}

export function HideButton({ job, onChange, compact = false }: Props & { compact?: boolean }) {
  const { run, busy } = useAction({ job, onChange });
  const hidden = Boolean(job.hidden_at);
  const label = hidden ? "Show again" : "Not interested";
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() =>
        run(hidden ? { hidden_at: null } : { hidden_at: now(), saved_at: null }, () => setHidden(job.job_id, !hidden))
      }
      title={hidden ? "Put this job back in Matched Jobs" : "Hide this job from Matched Jobs"}
      className={`inline-flex items-center justify-center gap-1.5 rounded border border-outline-variant bg-surface-container-lowest text-on-surface-variant font-label text-label-lg hover:bg-surface-container-low hover:text-on-surface disabled:opacity-60 ${
        compact ? "w-10 h-10" : "px-4 py-2.5"
      }`}
    >
      <Icon name={hidden ? "visibility" : "block"} className="text-title-md" />
      {compact ? <span className="sr-only">{label}</span> : label}
    </button>
  );
}

// "Mark as applied", which turns into a status dropdown once applied.
export function ApplyControl({ job, onChange, full = false }: Props & { full?: boolean }) {
  const { run, busy, failed } = useAction({ job, onChange });
  if (!job.applied_at) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => run({ applied_at: now(), status: "applied", hidden_at: null }, () => setApplication(job.job_id))}
        className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded border border-outline-variant bg-surface-container-lowest text-on-surface font-label text-label-lg hover:bg-surface-container-low disabled:opacity-60 ${
          full ? "w-full" : ""
        } ${failed ? "border-error" : ""}`}
        title="Record that you applied on the company's site"
      >
        <Icon name="task_alt" className="text-title-md" />
        Mark as applied
      </button>
    );
  }
  return (
    <div className={`flex flex-col gap-1.5 ${full ? "w-full" : ""}`}>
      <StatusSelect job={job} onChange={onChange} />
      <p className="font-body text-body-sm text-on-surface-variant">
        Applied {shortDate(job.applied_at)} ·{" "}
        <button
          type="button"
          disabled={busy}
          onClick={() => run({ applied_at: null, status: null }, () => clearApplication(job.job_id))}
          className="text-primary hover:underline disabled:opacity-60"
        >
          Undo
        </button>
      </p>
    </div>
  );
}

export function StatusSelect({ job, onChange }: Props) {
  const { run, busy, failed } = useAction({ job, onChange });
  return (
    <label className="flex flex-col gap-1">
      <span className="sr-only">Application status</span>
      <select
        value={job.status ?? "applied"}
        disabled={busy}
        onChange={(e) => {
          const status = e.target.value as AppStatus;
          run({ status }, () => setApplication(job.job_id, { status }));
        }}
        className={`px-3 py-2 rounded border bg-surface-container-lowest font-label text-label-lg text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none disabled:opacity-60 ${
          failed ? "border-error" : "border-outline-variant"
        }`}
      >
        {STATUSES.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
    </label>
  );
}
