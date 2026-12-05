import type { Metadata } from "next";

import { ResetPasswordForm } from "./ResetPasswordForm";

export const metadata: Metadata = { title: "Set a new password · SetuHire" };

// Reached from the reset email: /auth/callback signs the user in with the
// link's code, then sends them here to choose a new password.
export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
