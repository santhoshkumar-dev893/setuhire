import type { Metadata } from "next";

import { AppliedJobs } from "./AppliedJobs";

export const metadata: Metadata = { title: "Applied · SetuHire" };

export default function AppliedPage() {
  return <AppliedJobs />;
}
