"use client";

import { useEffect, useState } from "react";

import { apiFetch } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";

type Me = { id: string; email: string | null };

// Temporary check that sign-in works end to end: the browser sends its
// Supabase token to our Python API, which verifies it and answers.
export function WhoAmI() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await createClient().auth.getSession();
      const token = data.session?.access_token;
      if (!token) return setError("No session");
      try {
        setMe(await apiFetch<Me>("/me/whoami", { token }));
      } catch (e) {
        setError(e instanceof Error ? e.message : "API error");
      }
    })();
  }, []);

  if (error) return <p className="text-body-md text-error">API check failed: {error}</p>;
  if (!me) return <p className="text-body-md text-on-surface-variant">Checking with the API…</p>;
  return (
    <p className="text-body-md text-on-surface">
      The API confirmed you are <strong>{me.email}</strong> <span className="font-mono text-body-sm text-outline">({me.id})</span>
    </p>
  );
}
