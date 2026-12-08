// One job in the Matched Jobs list (the mockup's "card-interactive").
// The top of the card opens the job; the buttons underneath save or hide it.
import { HideButton, SaveButton } from "@/components/jobs/JobActions";
import { ScorePill } from "@/components/jobs/ScoreParts";
import { Icon } from "@/components/Icon";
import { ctcLabel, expLabel, noticeLabel, placeLabel, postedLabel, sourceLabel, type JobCard, type JobState } from "@/lib/jobs";

type Props = { job: JobCard; selected: boolean; onSelect: () => void; onChange: (next: JobState) => void };

export function JobListCard({ job, selected, onSelect, onChange }: Props) {
  const facts = [
    ctcLabel(job.ctc_min_lpa, job.ctc_max_lpa),
    expLabel(job.exp_min_years, job.exp_max_years),
    noticeLabel(job.notice_period_days),
  ].filter(Boolean) as string[];
  const posted = postedLabel(job.posted_at);

  return (
    <article
      className={`rounded-md border transition-colors duration-150 ${
        // The highlight only shows on wide screens, where the side panel shows the selected job.
        selected
          ? "bg-surface-container-lowest border-outline-variant hover:border-primary xl:bg-primary-soft xl:border-primary"
          : "bg-surface-container-lowest border-outline-variant hover:border-primary"
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className="w-full text-left p-6 pb-4 rounded-t-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={`w-11 h-11 rounded flex items-center justify-center font-headline text-title-lg shrink-0 ${
                selected ? "bg-surface-container text-on-surface xl:bg-primary xl:text-on-primary" : "bg-surface-container text-on-surface"
              }`}
              aria-hidden="true"
            >
              {(job.company ?? "?").charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span
                  className={`px-2 py-0.5 rounded-full border border-outline-variant font-label text-label-md text-on-surface ${
                    selected ? "bg-surface-container-lowest" : "bg-surface-container-low"
                  }`}
                >
                  {sourceLabel(job.provider)}
                </span>
                {job.is_new && (
                  <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md">
                    New today
                  </span>
                )}
                {job.applied_at && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-md">
                    <Icon name="check" className="text-body-md" />
                    Applied
                  </span>
                )}
              </div>
              <h2 className="font-title text-title-lg text-on-surface">{job.title}</h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                {[job.company, placeLabel(job)].filter(Boolean).join(" • ")}
              </p>
            </div>
          </div>
          <ScorePill score={job.score} label={job.label} />
        </div>
      </button>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mx-6 pb-4 pt-3 border-t border-outline-variant font-body text-body-sm text-on-surface-variant">
        {facts.map((f, i) => (
          <span key={f} className={`whitespace-nowrap ${i === 0 && f.startsWith("₹") ? "font-mono text-mono-md text-on-surface tabular-nums" : ""}`}>
            {f}
          </span>
        ))}
        {posted && <span className="whitespace-nowrap">{posted}</span>}
        <div className="ml-auto flex items-center gap-2">
          <HideButton job={job} onChange={onChange} compact />
          <SaveButton job={job} onChange={onChange} compact />
        </div>
      </div>
    </article>
  );
}
