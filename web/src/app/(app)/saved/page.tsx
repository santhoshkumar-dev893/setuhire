import type { Metadata } from "next";

import { SavedJobs } from "./SavedJobs";

export const metadata: Metadata = { title: "Saved Jobs · SetuHire" };

export default function SavedPage() {
  return <SavedJobs />;
}
