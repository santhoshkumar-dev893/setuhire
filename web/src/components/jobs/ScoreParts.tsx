// Score pieces shared by the job list and the job details page.
import { barColor, LABEL_TEXT, PILLARS, scoreStyle, type JobCard, type MatchLabel } from "@/lib/jobs";

export function ScorePill({ score, label }: { score: number; label: MatchLabel }) {
  const st = scoreStyle(label);
  return (
    <div className="flex flex-col items-end gap-1 shrink-0">
      <span className={`px-3 py-1 rounded-full font-mono text-mono-md tabular-nums ${st.pill}`}>
        {score}%
      </span>
      <span className={`font-label text-label-md ${st.text}`}>{LABEL_TEXT[label]}</span>
    </div>
  );
}

export function ScoreCircle({ score, label, size = "md" }: { score: number; label: MatchLabel; size?: "md" | "lg" }) {
  const dims = size === "lg" ? "w-20 h-20" : "w-16 h-16";
  return (
    <div
      className={`${dims} rounded-full ${label === "great" ? "bg-primary text-on-primary" : scoreStyle(label).pill} flex items-center justify-center shrink-0`}
      aria-label={`${score}% match`}
    >
      <span className="font-mono text-mono-lg tabular-nums">{score}%</span>
    </div>
  );
}

// The three bars ("Why you match this role"). With `reasons`, each bar
// gets its one-line explanation underneath.
export function PillarBars({ job, reasons = false }: { job: JobCard; reasons?: boolean }) {
  return (
    <div className={`flex flex-col ${reasons ? "gap-4" : "gap-2.5"}`}>
      {PILLARS.map(({ key, label }) => {
        const p = job[key];
        return (
          <div key={key} className="flex flex-col gap-1">
            <div className="flex justify-between font-label text-label-md">
              <span className="text-on-surface">{label}</span>
              <span className="font-mono text-primary tabular-nums">{p.score}%</span>
            </div>
            <div
              className="h-2 rounded-full bg-surface-container overflow-hidden"
              role="meter"
              aria-label={label}
              aria-valuenow={p.score}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className={`h-full rounded-full ${barColor(p.score)} transition-all duration-300`} style={{ width: `${p.score}%` }} />
            </div>
            {reasons && p.reason && <p className="font-body text-body-sm text-on-surface-variant">{p.reason}</p>}
          </div>
        );
      })}
    </div>
  );
}
