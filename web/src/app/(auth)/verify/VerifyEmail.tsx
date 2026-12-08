"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { Icon } from "@/components/Icon";
import { Alert, CardFooter, CardHeader, secondaryButton } from "@/components/ui";
import { friendlyAuthError } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

// Shown after email sign-up. The account becomes active when the user
// clicks the link in the email, which lands on /auth/callback.
export function VerifyEmail() {
  const email = useSearchParams().get("email") ?? "";
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function resend() {
    setStatus("sending");
    setError(null);
    const { error } = await createClient().auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding` },
    });
    if (error) {
      setError(friendlyAuthError(error));
      setStatus("idle");
    } else {
      setStatus("sent");
    }
  }

  return (
    <>
      <div className="w-12 h-12 rounded bg-primary-soft text-on-primary-soft flex items-center justify-center">
        <Icon name="mark_email_unread" className="text-headline-md" />
      </div>
      <CardHeader title="Check your inbox">
        We sent a verification link to <strong className="text-on-surface">{email || "your email"}</strong>. Open it
        to activate your account.
      </CardHeader>
      <Alert kind="info">Can&apos;t find it? Check Spam or Promotions.</Alert>
      {error && <Alert>{error}</Alert>}
      {email && (
        <button type="button" onClick={resend} disabled={status !== "idle"} className={secondaryButton}>
          {status === "sent" ? "Link sent again" : status === "sending" ? "Sending…" : "Resend Link"}
        </button>
      )}
      <CardFooter>
        Wrong email?{" "}
        <Link href="/sign-up" className="font-label text-label-lg text-primary hover:underline">
          Go back
        </Link>
      </CardFooter>
    </>
  );
}
