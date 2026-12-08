import type { Metadata } from "next";

import { MatchedJobs } from "./MatchedJobs";

export const metadata: Metadata = { title: "Matched Jobs · SetuHire" };

export default function DashboardPage() {
  return <MatchedJobs />;
}
