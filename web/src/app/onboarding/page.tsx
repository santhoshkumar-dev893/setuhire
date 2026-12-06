import type { Metadata } from "next";

import { OnboardingForm } from "./OnboardingForm";

export const metadata: Metadata = { title: "Set up your profile · SetuHire" };

export default function OnboardingPage() {
  return <OnboardingForm />;
}
