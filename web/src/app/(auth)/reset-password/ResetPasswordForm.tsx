"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Alert, CardHeader, PrimaryButton, TextField } from "@/components/ui";
import { friendlyAuthError } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

const MIN_PASSWORD_LENGTH = 8;

export function ResetPasswordForm() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password"));
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== String(form.get("confirm"))) {
      setError("The two passwords don't match.");
      return;
    }
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      const linkExpired = error.code === "session_not_found" || error.status === 401;
      setExpired(linkExpired);
      setError(linkExpired ? "This reset link has expired. Please request a new one." : friendlyAuthError(error));
      setLoading(false);
      return;
    }
    // Sign out other devices that might be using the old password.
    await supabase.auth.signOut({ scope: "others" });
    router.replace("/dashboard");
    router.refresh();
  }

  return (
    <>
      <CardHeader title="Set a new password">You&apos;ll be signed out on all other devices.</CardHeader>
      <form className="flex flex-col gap-4" onSubmit={onSubmit}>
        {error && (
          <Alert>
            {error}{" "}
            {expired && (
              <Link href="/forgot-password" className="underline">
                Get a new link
              </Link>
            )}
          </Alert>
        )}
        <TextField
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
          required
        />
        <TextField label="Confirm new password" name="confirm" type="password" autoComplete="new-password" placeholder="Type it again" required />
        <PrimaryButton type="submit" loading={loading}>
          Save New Password
        </PrimaryButton>
      </form>
    </>
  );
}
