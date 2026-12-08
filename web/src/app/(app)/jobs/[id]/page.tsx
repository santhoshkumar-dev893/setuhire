import type { Metadata } from "next";
import { Suspense } from "react";

import { JobDetails } from "./JobDetails";

export const metadata: Metadata = { title: "Job Details · SetuHire" };

// The job id comes from the URL, which is only known at request time, so
// the details stream in behind a placeholder (Suspense).
export default function JobDetailsPage() {
  return (
    <Suspense
      fallback={
        <main className="flex-1 px-4 sm:px-6 py-6 max-w-6xl w-full mx-auto">
          <div className="h-64 rounded-md bg-surface-container-low border border-outline-variant animate-pulse" aria-busy="true" />
        </main>
      }
    >
      <JobDetails />
    </Suspense>
  );
}
