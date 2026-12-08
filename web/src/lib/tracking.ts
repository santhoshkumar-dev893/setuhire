// Save, hide and application tracking (API: api/app/routers/tracking.py).
import { ApiError, API_URL, authedFetch } from "@/lib/api";
import type { AppStatus, JobState } from "@/lib/jobs";
import { createClient } from "@/lib/supabase/client";

export type TrackingSummary = { saved: number; applied: number; hidden: number };

const path = (jobId: string, what: "save" | "hide" | "application") => `/jobs/${encodeURIComponent(jobId)}/${what}`;

export function setSaved(jobId: string, on: boolean) {
  return authedFetch<JobState>(path(jobId, "save"), { method: on ? "PUT" : "DELETE" });
}

export function setHidden(jobId: string, on: boolean) {
  return authedFetch<JobState>(path(jobId, "hide"), { method: on ? "PUT" : "DELETE" });
}

// Marks the job as applied (today) or changes the status / date.
export function setApplication(jobId: string, body: { status?: AppStatus; applied_on?: string } = {}) {
  return authedFetch<JobState>(path(jobId, "application"), { method: "PUT", body: JSON.stringify(body) });
}

export function clearApplication(jobId: string) {
  return authedFetch<JobState>(path(jobId, "application"), { method: "DELETE" });
}

// The CSV needs the login token, so it can't be a plain link: fetch it, then save it.
export async function downloadAppliedCsv() {
  const { data } = await createClient().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError(401, "Not signed in");
  const res = await fetch(`${API_URL}/me/jobs/applied.csv`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new ApiError(res.status, null);
  const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "setuhire-applications.csv";
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
