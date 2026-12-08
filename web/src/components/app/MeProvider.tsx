"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import { authedFetch } from "@/lib/api";
import type { Me, Profile } from "@/lib/profile";

export type MeWithProfile = Me & { profile: Profile };
type MeState = { me: MeWithProfile | null; error: boolean };

const MeContext = createContext<MeState>({ me: null, error: false });

// Loads the signed-in user once for every app page (dashboard, job details).
// Users who haven't finished onboarding are sent there first.
//
// It always renders `children`, even while loading: Next.js checks every
// page can render straight away ("instant navigation"), and a layout that
// holds its pages back fails that check. Pages show their own loading state.
export function MeProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<MeState>({ me: null, error: false });

  useEffect(() => {
    authedFetch<Me>("/me")
      .then((data) =>
        data.profile ? setState({ me: data as MeWithProfile, error: false }) : router.replace("/onboarding"),
      )
      .catch(() => setState({ me: null, error: true }));
  }, [router]);

  return <MeContext.Provider value={state}>{children}</MeContext.Provider>;
}

// The signed-in user and profile, or null while loading.
export function useMe(): MeState {
  return useContext(MeContext);
}
