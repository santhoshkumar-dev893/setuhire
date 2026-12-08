import { createBrowserClient } from "@supabase/ssr";

// Supabase client for code that runs in the browser ("use client" files).
// It keeps the signed-in session in cookies so the server can read it too.
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
