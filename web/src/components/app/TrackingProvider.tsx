"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { authedFetch } from "@/lib/api";
import type { TrackingSummary } from "@/lib/tracking";

type Tracking = { summary: TrackingSummary | null; refresh: () => void };

const TrackingContext = createContext<Tracking>({ summary: null, refresh: () => {} });

// Saved / Applied counts for the sidebar. Pages call refresh() after a change.
export function TrackingProvider({ children }: { children: ReactNode }) {
  const [summary, setSummary] = useState<TrackingSummary | null>(null);

  const refresh = useCallback(() => {
    authedFetch<TrackingSummary>("/me/jobs/summary")
      .then(setSummary)
      .catch(() => {
        // The sidebar just shows no counts; the page shows its own error.
      });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return <TrackingContext.Provider value={{ summary, refresh }}>{children}</TrackingContext.Provider>;
}

export const useTracking = () => useContext(TrackingContext);
