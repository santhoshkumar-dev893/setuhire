import type { Metadata } from "next";
import { Suspense } from "react";

import { VerifyEmail } from "./VerifyEmail";

export const metadata: Metadata = { title: "Check your inbox · SetuHire" };

export default function VerifyPage() {
  return (
    <Suspense>
      <VerifyEmail />
    </Suspense>
  );
}
