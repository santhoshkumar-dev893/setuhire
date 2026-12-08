// Profile types and choices shared by onboarding and (later) settings.
// Keep these in step with api/app/schemas.py.

export const CITIES = ["Bengaluru", "Hyderabad", "Pune"] as const;
export const WORK_MODES = [
  { value: "hybrid", label: "Hybrid" },
  { value: "onsite", label: "Onsite" },
  { value: "remote", label: "Remote" },
] as const;
export const NOTICE_OPTIONS = [
  { days: 0, label: "Immediate" },
  { days: 15, label: "15 Days" },
  { days: 30, label: "30 Days" },
  { days: 60, label: "60 Days" },
  { days: 90, label: "90 Days" },
] as const;

export type Profile = {
  full_name: string | null;
  skills: string[];
  target_roles: string[];
  exp_years: number | null;
  current_ctc_lpa: number | null;
  expected_ctc_lpa: number | null;
  notice_days: number | null;
  cities: string[];
  work_modes: string[];
  digest_opt_in: boolean;
  onboarded_at?: string | null;
};

export type Me = { id: string; email: string | null; profile: Profile | null };
