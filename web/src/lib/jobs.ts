// Job types returned by the API (api/app/schemas.py) and small display helpers.

export type Pillar = { score: number; reason: string };

export type MatchLabel = "great" | "good" | "stretch";
// Where an application stands (Applied page).
export type AppStatus = "applied" | "interviewing" | "offer" | "rejected" | "withdrawn";

export type JobCard = {
  job_id: string;
  title: string;
  company: string | null;
  location: string | null;
  city: string | null;
  work_mode: "remote" | "hybrid" | "onsite" | null;
  provider: string | null;
  apply_url: string | null;
  ctc_min_lpa: number | null;
  ctc_max_lpa: number | null;
  exp_min_years: number | null;
  exp_max_years: number | null;
  notice_period_days: number | null;
  posted_at: string | null;
  is_new: boolean;
  score: number;
  label: MatchLabel;
  skills: Pillar;
  ctc_notice: Pillar;
  location_exp: Pillar;
  // Still open on the company's board (saved and applied jobs can close later).
  is_open: boolean;
  // What the user has done with this job.
  saved_at: string | null;
  hidden_at: string | null;
  applied_at: string | null;
  status: AppStatus | null;
};

export type JobState = Pick<JobCard, "job_id" | "saved_at" | "hidden_at" | "applied_at" | "status">;

export type JobList = {
  jobs: JobCard[];
  total: number;
  scored: number;
  min_score: number;
  updated_at: string | null;
  stale: boolean;
};

export type JobDetail = JobCard & {
  description: string | null;
  department: string | null;
  employment_type: string | null;
  collected_at: string | null;
  matched_skills: string[];
  missing_skills: string[];
};

export const PILLARS = [
  { key: "skills", label: "Skills & Domain" },
  { key: "ctc_notice", label: "CTC & Notice" },
  { key: "location_exp", label: "Location & Experience" },
] as const;

const PROVIDERS: Record<string, string> = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  adzuna: "Adzuna",
};

// Where we collected the job. Greenhouse, Lever and Ashby host companies'
// own careers pages, so "Apply" goes to the company's page.
export function sourceLabel(provider: string | null): string {
  return provider ? (PROVIDERS[provider] ?? provider) : "Company site";
}

export function applyLabel(job: Pick<JobCard, "provider" | "company">): string {
  if (job.provider === "adzuna") return "Apply on Adzuna";
  return job.company ? `Apply on ${job.company}` : "Apply on company site";
}

const MODES = { remote: "Remote", hybrid: "Hybrid", onsite: "Onsite" } as const;

export function placeLabel(job: Pick<JobCard, "city" | "location" | "work_mode">): string {
  const mode = job.work_mode ? MODES[job.work_mode] : null;
  if (job.work_mode === "remote") return "Remote";
  const place = job.city ?? job.location ?? "India";
  return mode ? `${place} (${mode})` : place;
}

const n = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));

export function ctcLabel(min: number | null, max: number | null): string | null {
  if (min != null && max != null) return min === max ? `₹${n(min)} LPA` : `₹${n(min)}–${n(max)} LPA`;
  if (min != null) return `₹${n(min)}+ LPA`;
  if (max != null) return `Up to ₹${n(max)} LPA`;
  return null;
}

export function expLabel(min: number | null, max: number | null): string | null {
  if (min != null && max != null) return `${n(min)}–${n(max)} yrs exp`;
  if (min != null) return `${n(min)}+ yrs exp`;
  if (max != null) return `Up to ${n(max)} yrs exp`;
  return null;
}

export function noticeLabel(days: number | null): string | null {
  if (days == null) return null;
  return days === 0 ? "Immediate joiners" : `Notice up to ${days} days`;
}

// The API sends the label (thresholds live in api/app/config.py).
export const LABEL_TEXT: Record<MatchLabel, string> = { great: "Great match", good: "Good match", stretch: "Stretch" };

export function scoreStyle(label: MatchLabel) {
  if (label === "great") return { pill: "bg-success-container text-on-success-container", text: "text-success", bar: "bg-primary" };
  if (label === "good") return { pill: "bg-warning-container text-on-warning-container", text: "text-warning", bar: "bg-warning" };
  return { pill: "bg-surface-container text-on-surface", text: "text-on-surface-variant", bar: "bg-warning" };
}

export function barColor(score: number): string {
  return score >= 80 ? "bg-primary" : score >= 60 ? "bg-warning" : "bg-error";
}

const DAY = 24 * 60 * 60 * 1000;

export function postedLabel(iso: string | null): string | null {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / DAY);
  if (days <= 0) return "Posted today";
  if (days === 1) return "Posted 1 day ago";
  if (days < 30) return `Posted ${days} days ago`;
  return `Posted ${new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
}

// "Updated today, 6:10 AM" or "Updated 2 Dec, 6:10 AM", in the user's time zone.
export function updatedLabel(iso: string | null): string {
  if (!iso) return "Not updated yet";
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
  const today = new Date().toDateString() === d.toDateString();
  const day = today ? "today" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return `Updated ${day}, ${time}`;
}

export function jobHref(jobId: string): string {
  return `/jobs/${encodeURIComponent(jobId)}`;
}

export const STATUSES: { value: AppStatus; label: string }[] = [
  { value: "applied", label: "Applied" },
  { value: "interviewing", label: "Interviewing" },
  { value: "offer", label: "Offer" },
  { value: "rejected", label: "Rejected" },
  { value: "withdrawn", label: "Withdrawn" },
];

export function shortDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
