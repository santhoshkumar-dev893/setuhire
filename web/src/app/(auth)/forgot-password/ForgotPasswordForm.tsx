"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Icon } from "@/components/Icon";
import { Alert, CardFooter, CardHeader, PrimaryButton, TextField } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";

export function ForgotPasswordForm() {
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setLoading(true);
    setError(null);
    const { error } = await createClient().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    setLoading(false);
    if (error && process.env.NODE_ENV !== "production") {
      console.warn("[auth] resetPasswordForEmail", { status: error.status, code: error.code, message: error.message });
    }
    // Show the same message whether or not the account exists, so nobody
    // can use this form to find out who has an account. Only rate limits
    // are worth telling the user about.
    if (error && error.status === 429) {
      setError("Too many requests. Please wait a few minutes and try again.");
      return;
    }
    setSentTo(email);
  }

  if (sentTo) {
    return (
      <>
        <div className="w-12 h-12 rounded bg-primary-soft text-on-primary-soft flex items-center justify-center">
          <Icon name="forward_to_inbox" className="text-headline-md" />
        </div>
        <CardHeader title="Check your email">
          If an account exists for <strong className="text-on-surface">{sentTo}</strong>, a reset link is on its way.
        </CardHeader>
        <CardFooter>
          <Link href="/sign-in" className="font-label text-label-lg text-primary hover:underline">
            Back to sign in
          </Link>
        </CardFooter>
      </>
    );
  }

  return (
    <>
      <header className="flex flex-col gap-1.5">
        <Link href="/sign-in" className="inline-flex items-center gap-1 self-start font-label text-label-md text-primary hover:underline">
          <Icon name="arrow_back" className="text-body-md" /> Back to sign in
        </Link>
      </header>
      <CardHeader title="Reset your password">
        Enter the email you signed up with. We&apos;ll send a link to set a new password.
      </CardHeader>
      <form className="flex flex-col gap-4" onSubmit={onSubmit}>
        {error && <Alert>{error}</Alert>}
        <TextField label="Email address" name="email" type="email" icon="mail" autoComplete="email" required />
        <PrimaryButton type="submit" loading={loading}>
          Send Reset Link
        </PrimaryButton>
      </form>
    </>
  );
}
