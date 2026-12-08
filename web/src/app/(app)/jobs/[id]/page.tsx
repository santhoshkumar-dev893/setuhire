import type { Metadata } from "next";

import { JobDetails } from "./JobDetails";

export const metadata: Metadata = { title: "Job Details · SetuHire" };

export default function JobDetailsPage() {
  return <JobDetails />;
}
