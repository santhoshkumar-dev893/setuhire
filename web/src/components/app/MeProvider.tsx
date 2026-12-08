"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import { authedFetch } from "@/lib/api";
import type { Me, Profile } from "@/lib/profile";

type MeWithProfile = Me & { profile: Profile };

const MeContext = createContext<MeWithProfile | null>(null);

// Loads the signed-in user once for every app page (dashboard, job details).
// Users who haven't finished onboarding are sent there first.
export function MeProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<MeWithProfile | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    authedFetch<Me>("/me")
      .then((data) => (data.profile ? setMe(data as MeWithProfile) : router.replace("/onboarding")))
      .catch(() => setError(true));
  }, [router]);

  if (error) {
    return (
      <main className="flex-1 flex items-center justify-center p-page-margin text-center">
        <p className="font-body text-body-md text-error">
          Couldn&apos;t reach the SetuHire API. Check that it&apos;s running on port 8000, then refresh.
        </p>
      </main>
    );
  }
  if (!me) {
    return (
      <main className="flex-1 flex items-center justify-center">
        <p className="font-body text-body-md text-on-surface-variant">Loading…</p>
      </main>
    );
  }
  return <MeContext.Provider value={me}>{children}</MeContext.Provider>;
}

export function useMe(): MeWithProfile {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe must be used inside <MeProvider>");
  return me;
}
