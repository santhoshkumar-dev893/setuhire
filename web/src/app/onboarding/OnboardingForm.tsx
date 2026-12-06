"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { ChipInput } from "@/components/onboarding/ChipInput";
import { ChipToggle } from "@/components/onboarding/ChipToggle";
import { Alert, PrimaryButton, secondaryButton, TextField } from "@/components/ui";
import { ApiError, authedFetch } from "@/lib/api";
import { CITIES, NOTICE_OPTIONS, WORK_MODES, type Me, type Profile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/client";

// Form state. Numbers are kept as text while typing ("6.5"), then
// converted when saving.
type Draft = {
  full_name: string;
  skills: string[];
  target_roles: string[];
  exp_years: string;
  current_ctc_lpa: string;
  expected_ctc_lpa: string;
  notice_days: number | null;
  cities: string[];
  work_modes: string[];
  digest_opt_in: boolean;
};

const EMPTY: Draft = {
  full_name: "",
  skills: [],
  target_roles: [],
  exp_years: "",
  current_ctc_lpa: "",
  expected_ctc_lpa: "",
  notice_days: null,
  cities: ["Bengaluru"],
  work_modes: ["hybrid", "onsite"],
  digest_opt_in: false,
};

function fromProfile(p: Profile): Draft {
  const num = (n: number | null) => (n === null || n === undefined ? "" : String(n));
  return {
    full_name: p.full_name ?? "",
    skills: p.skills,
    target_roles: p.target_roles,
    exp_years: num(p.exp_years),
    current_ctc_lpa: num(p.current_ctc_lpa),
    expected_ctc_lpa: num(p.expected_ctc_lpa),
    notice_days: p.notice_days,
    cities: p.cities.length ? p.cities : EMPTY.cities,
    work_modes: p.work_modes.length ? p.work_modes : EMPTY.work_modes,
    digest_opt_in: p.digest_opt_in,
  };
}

function toggle(list: string[], value: string) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function isNumber(text: string, min: number, max: number) {
  const n = Number(text);
  return text.trim() !== "" && Number.isFinite(n) && n >= min && n <= max;
}

export function OnboardingForm() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [isEdit, setIsEdit] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));

  // Load the saved profile, or start from what sign-up stored (name, digest choice).
  useEffect(() => {
    (async () => {
      try {
        const me = await authedFetch<Me>("/me");
        if (me.profile) {
          setDraft(fromProfile(me.profile));
          setIsEdit(true);
          return;
        }
      } catch {
        // API not reachable: still let the user fill the form.
      }
      const { data } = await createClient().auth.getUser();
      const meta = data.user?.user_metadata ?? {};
      setDraft({ ...EMPTY, full_name: meta.full_name ?? meta.name ?? "", digest_opt_in: Boolean(meta.digest_opt_in) });
    })();
  }, []);

  const suggestSkills = useCallback(
    (q: string) => authedFetch<string[]>(`/skills?q=${encodeURIComponent(q)}`),
    [],
  );

  if (!draft) {
    return <p className="p-page-margin text-body-md text-on-surface-variant">Loading your profile…</p>;
  }

  function checkStep1(d: Draft): string[] {
    const e: string[] = [];
    if (!d.skills.length) e.push("Add at least one skill.");
    if (!isNumber(d.exp_years, 0, 50)) e.push("Enter your years of experience (0–50).");
    if (!d.cities.length) e.push("Pick at least one city.");
    if (!d.work_modes.length) e.push("Pick at least one work mode.");
    return e;
  }

  function checkStep2(d: Draft): string[] {
    const e: string[] = [];
    if (d.current_ctc_lpa && !isNumber(d.current_ctc_lpa, 0, 500)) e.push("Current CTC should be a number in ₹ LPA, like 18.5.");
    if (!isNumber(d.expected_ctc_lpa, 0, 500)) e.push("Enter your minimum expected CTC in ₹ LPA, like 24.");
    if (d.notice_days === null) e.push("Choose your notice period.");
    return e;
  }

  function next() {
    const e = checkStep1(draft!);
    setErrors(e);
    if (!e.length) {
      setStep(2);
      window.scrollTo(0, 0);
    }
  }

  async function save() {
    const d = draft!;
    const e = [...checkStep1(d), ...checkStep2(d)];
    setErrors(e);
    if (e.length) return;
    setSaving(true);
    try {
      await authedFetch("/me/profile", {
        method: "PUT",
        body: JSON.stringify({
          full_name: d.full_name.trim() || null,
          skills: d.skills,
          target_roles: d.target_roles,
          exp_years: Number(d.exp_years),
          current_ctc_lpa: d.current_ctc_lpa ? Number(d.current_ctc_lpa) : null,
          expected_ctc_lpa: Number(d.expected_ctc_lpa),
          notice_days: d.notice_days,
          cities: d.cities,
          work_modes: d.work_modes,
          digest_opt_in: d.digest_opt_in,
        }),
      });
      router.replace("/dashboard");
    } catch (err) {
      if (err instanceof ApiError && err.status === 422 && Array.isArray(err.detail)) {
        // FastAPI validation errors: [{loc: ["body", "skills"], msg: "..."}]
        setErrors(err.detail.map((x: { loc?: string[]; msg?: string }) => `${x.loc?.at(-1) ?? "field"}: ${x.msg}`));
      } else if (err instanceof ApiError && err.status === 429) {
        setErrors(["Too many saves in a minute. Please wait a moment and try again."]);
      } else {
        setErrors(["Couldn't save your profile. Is the API running? Please try again."]);
      }
      setSaving(false);
    }
  }

  const pill = (n: 1 | 2, label: string) => (
    <span
      aria-current={step === n ? "step" : undefined}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-label text-label-md ${
        step === n ? "bg-primary text-on-primary" : "bg-surface-container-low text-on-surface-variant border border-outline-variant"
      }`}
    >
      <span>{n}</span>
      <span className="hidden sm:inline">{label}</span>
    </span>
  );

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-surface-container-lowest border-b border-outline-variant">
        <div className="max-w-3xl mx-auto px-page-margin py-4 flex items-center justify-between gap-4">
          <Logo />
          <nav aria-label="Onboarding progress" className="flex items-center gap-2">
            {pill(1, "Skills & Role")}
            <span className="w-6 h-px bg-outline-variant" />
            {pill(2, "CTC & Notice")}
          </nav>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-page-margin py-section flex flex-col gap-gutter-lg">
        {errors.length > 0 && (
          <Alert>
            {errors.map((e) => (
              <span key={e} className="block">
                {e}
              </span>
            ))}
          </Alert>
        )}

        {step === 1 && (
          <section className="flex flex-col gap-gutter-lg">
            <header className="flex flex-col gap-2">
              <span className="font-label text-label-md text-primary">Step 1 of 2 • Profile Foundation</span>
              <h1 className="font-headline text-headline-lg">{isEdit ? "Update your profile" : "Your skills & target roles"}</h1>
              <p className="text-body-md text-on-surface-variant">
                We use these to score every job for you. Skills count for half of each match score.
              </p>
            </header>

            <TextField label="Full name" value={draft.full_name} onChange={(e) => set("full_name", e.target.value)} autoComplete="name" />

            <ChipInput
              label="Your skills"
              hint="Type a skill and press Enter. Pick from the suggestions to match how jobs name them."
              values={draft.skills}
              onChange={(v) => set("skills", v)}
              max={50}
              placeholder="e.g. Python, React, SQL"
              suggest={suggestSkills}
            />

            <ChipInput
              label="Target job titles (up to 5)"
              values={draft.target_roles}
              onChange={(v) => set("target_roles", v)}
              max={5}
              placeholder="e.g. Backend Engineer"
            />

            <TextField
              label="Total years of experience"
              inputMode="decimal"
              placeholder="e.g. 4.5"
              value={draft.exp_years}
              onChange={(e) => set("exp_years", e.target.value)}
            />

            <div className="flex flex-col gap-2">
              <span className="font-label text-label-md text-on-surface">Preferred cities</span>
              <div className="flex flex-wrap gap-2">
                {CITIES.map((c) => (
                  <ChipToggle key={c} label={c} on={draft.cities.includes(c)} onClick={() => set("cities", toggle(draft.cities, c))} />
                ))}
              </div>
              <span className="font-body text-body-sm text-on-surface-variant">
                We&apos;re starting with these three cities. More are coming soon.
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <span className="font-label text-label-md text-on-surface">Work mode</span>
              <div className="flex flex-wrap gap-2">
                {WORK_MODES.map((m) => (
                  <ChipToggle
                    key={m.value}
                    label={m.label}
                    on={draft.work_modes.includes(m.value)}
                    onClick={() => set("work_modes", toggle(draft.work_modes, m.value))}
                  />
                ))}
              </div>
            </div>

            <footer className="flex justify-end pt-gutter-md border-t border-outline-variant">
              <div className="w-full sm:w-auto">
                <PrimaryButton type="button" onClick={next}>
                  Continue to CTC &amp; Notice <Icon name="arrow_forward" className="text-title-md" />
                </PrimaryButton>
              </div>
            </footer>
          </section>
        )}

        {step === 2 && (
          <section className="flex flex-col gap-gutter-lg">
            <header className="flex flex-col gap-2">
              <span className="font-label text-label-md text-primary">Step 2 of 2 • Compensation &amp; Availability</span>
              <h1 className="font-headline text-headline-lg">Set your ₹ LPA &amp; notice period</h1>
              <p className="text-body-md text-on-surface-variant">
                Indian recruiters filter heavily by notice period and CTC. This keeps low-fit roles out of your top matches.
              </p>
            </header>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <TextField
                label="Current CTC (₹ LPA, optional)"
                inputMode="decimal"
                placeholder="e.g. 18"
                value={draft.current_ctc_lpa}
                onChange={(e) => set("current_ctc_lpa", e.target.value)}
              />
              <TextField
                label="Minimum expected CTC (₹ LPA)"
                inputMode="decimal"
                placeholder="e.g. 24"
                value={draft.expected_ctc_lpa}
                onChange={(e) => set("expected_ctc_lpa", e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <span className="font-label text-label-md text-on-surface">Official notice period</span>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {NOTICE_OPTIONS.map((o) => (
                  <button
                    key={o.days}
                    type="button"
                    aria-pressed={draft.notice_days === o.days}
                    onClick={() => set("notice_days", o.days)}
                    className={`p-3 rounded border text-center font-label text-label-md ${
                      draft.notice_days === o.days
                        ? "border-primary bg-primary-soft text-on-primary-soft"
                        : "border-outline-variant bg-surface-container-lowest text-on-surface hover:border-primary"
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.digest_opt_in}
                onChange={(e) => set("digest_opt_in", e.target.checked)}
                className="mt-0.5 accent-primary"
              />
              <span className="font-body text-body-sm text-on-surface-variant">
                Email me a daily digest of new jobs scoring 80%+ match. Optional, and you can turn it off anytime.
              </span>
            </label>

            <footer className="flex flex-col-reverse sm:flex-row justify-between gap-3 pt-gutter-md border-t border-outline-variant">
              <button type="button" onClick={() => setStep(1)} className={`${secondaryButton} sm:w-auto`}>
                Back
              </button>
              <div className="w-full sm:w-auto">
                <PrimaryButton type="button" onClick={save} loading={saving}>
                  See My Matched Jobs <Icon name="arrow_forward" className="text-title-md" />
                </PrimaryButton>
              </div>
            </footer>
          </section>
        )}
      </main>
    </div>
  );
}
