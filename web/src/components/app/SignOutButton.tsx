"use client";

import { useRouter } from "next/navigation";

import { createClient } from "@/lib/supabase/client";

export function SignOutButton() {
  const router = useRouter();
  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/sign-in");
    router.refresh();
  }
  return (
    <button type="button" onClick={signOut} className="font-label text-label-lg text-primary hover:underline">
      Sign out
    </button>
  );
}
