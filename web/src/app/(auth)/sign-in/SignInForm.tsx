"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { GoogleButton } from "@/components/auth/GoogleButton";
import { Alert, CardFooter, CardHeader, Divider, PrimaryButton, TextField } from "@/components/ui";
import { friendlyAuthError } from "@/lib/auth-errors";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/client";

export function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    params.get("error") === "link"
      ? "We couldn't finish signing you in from that link. If you were verifying your email, it may already be verified: try signing in below. Otherwise, request a new link."
      : null,
  );
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")).trim();
    setLoading(true);
    setError(null);
    setUnverifiedEmail(null);

    const { error } = await createClient().auth.signInWithPassword({
      email,
      password: String(form.get("password")),
    });
    if (error) {
      setError(friendlyAuthError(error));
      if (error.code === "email_not_confirmed") setUnverifiedEmail(email);
      setLoading(false);
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <>
      <CardHeader title="Welcome back">Sign in to check your latest matched roles.</CardHeader>

      <GoogleButton label="Continue with Google" next={next} />
      <Divider label="or with email" />

      <form className="flex flex-col gap-4" onSubmit={onSubmit}>
        {error && (
          <Alert>
            {error}{" "}
            {unverifiedEmail && (
              <Link href={`/verify?email=${encodeURIComponent(unverifiedEmail)}`} className="underline">
                Resend the link
              </Link>
            )}
          </Alert>
        )}
        <TextField label="Email address" name="email" type="email" icon="mail" autoComplete="email" required />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          required
          labelAside={
            <Link href="/forgot-password" className="font-label text-label-md text-primary hover:underline">
              Forgot password?
            </Link>
          }
        />
        <PrimaryButton type="submit" loading={loading}>
          Sign In with Email
        </PrimaryButton>
      </form>

      <CardFooter>
        New to SetuHire?{" "}
        <Link href="/sign-up" className="font-label text-label-lg text-primary hover:underline">
          Create an account
        </Link>
      </CardFooter>
    </>
  );
}
