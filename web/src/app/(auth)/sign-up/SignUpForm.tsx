"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { GoogleButton } from "@/components/auth/GoogleButton";
import { Alert, CardFooter, CardHeader, Divider, PrimaryButton, TextField } from "@/components/ui";
import { friendlyAuthError } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

const MIN_PASSWORD_LENGTH = 8;

export function SignUpForm() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existingEmail, setExistingEmail] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    setLoading(true);
    setError(null);
    setExistingEmail(null);

    const { data, error } = await createClient().auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
        // Stored on the Supabase user. Onboarding copies these into the
        // profile. The digest box starts unticked (opt-in, per DPDP).
        data: { full_name: String(form.get("full_name")).trim(), digest_opt_in: form.get("digest") === "on" },
      },
    });
    if (error) {
      setError(friendlyAuthError(error));
      setLoading(false);
      return;
    }
    // When the email is already registered, Supabase doesn't return an
    // error (so attackers can't probe emails); it returns a stand-in user
    // with no identities and sends no email. We choose to tell the user,
    // since a silent "check your inbox" with no email is confusing.
    if (data.user && data.user.identities?.length === 0) {
      setExistingEmail(email);
      setLoading(false);
      return;
    }
    // If email confirmation is turned off in Supabase, the user is signed
    // in straight away. Otherwise they need to click the link first.
    if (data.session) {
      router.replace("/onboarding");
    } else {
      router.replace(`/verify?email=${encodeURIComponent(email)}`);
    }
  }

  return (
    <>
      <CardHeader title="Create your account">Start with Google or your email.</CardHeader>

      <GoogleButton label="Sign Up with Google" next="/onboarding" />
      <Divider label="or with email" />

      <form className="flex flex-col gap-4" onSubmit={onSubmit}>
        {error && <Alert>{error}</Alert>}
        {existingEmail && (
          <Alert>
            You already have an account with {existingEmail}.{" "}
            <Link href="/sign-in" className="underline">
              Sign in
            </Link>{" "}
            or{" "}
            <Link href="/forgot-password" className="underline">
              reset your password
            </Link>
            .
          </Alert>
        )}
        <TextField label="Full name" name="full_name" autoComplete="name" placeholder="e.g. Ananya Deshmukh" required />
        <TextField label="Email address" name="email" type="email" icon="mail" autoComplete="email" required />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
          required
        />
        <div className="flex flex-col gap-2.5 pt-1">
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input type="checkbox" name="terms" required className="mt-0.5 accent-primary" />
            <span className="font-body text-body-sm text-on-surface-variant">
              I agree to the Terms and Privacy Policy.
            </span>
          </label>
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input type="checkbox" name="digest" className="mt-0.5 accent-primary" />
            <span className="font-body text-body-sm text-on-surface-variant">
              Email me a daily digest of new jobs scoring 80%+ match. Optional, and you can turn it off anytime.
            </span>
          </label>
        </div>
        <PrimaryButton type="submit" loading={loading}>
          Create Account
        </PrimaryButton>
      </form>

      <CardFooter>
        Already have an account?{" "}
        <Link href="/sign-in" className="font-label text-label-lg text-primary hover:underline">
          Sign in
        </Link>
      </CardFooter>
    </>
  );
}
