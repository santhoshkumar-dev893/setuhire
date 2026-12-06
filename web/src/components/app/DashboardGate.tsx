"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { authedFetch } from "@/lib/api";
import type { Me } from "@/lib/profile";

// Temporary dashboard body until PR 4: sends users without a profile to
// onboarding, and shows a summary of the saved profile otherwise.
export function DashboardGate() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authedFetch<Me>("/me")
      .then((data) => (data.profile ? setMe(data) : router.replace("/onboarding")))
      .catch(() => setError("Couldn't reach the API. Is it running on port 8000?"));
  }, [router]);

  if (error) return <p className="text-body-md text-error">{error}</p>;
  if (!me?.profile) return <p className="text-body-md text-on-surface-variant">Loading…</p>;
  const p = me.profile;
  return (
    <div className="flex flex-col gap-3 text-body-md">
      <p>
        Signed in as <strong>{me.email}</strong>. Your profile is saved:
      </p>
      <ul className="list-disc pl-5 text-on-surface-variant">
        <li>Skills: {p.skills.join(", ")}</li>
        <li>
          {p.exp_years} yrs experience · expects ₹{p.expected_ctc_lpa} LPA · notice {p.notice_days} days
        </li>
        <li>
          {p.cities.join(", ")} · {p.work_modes.join(", ")}
        </li>
      </ul>
      <Link href="/onboarding" className="font-label text-label-lg text-primary hover:underline">
        Edit profile
      </Link>
    </div>
  );
}
