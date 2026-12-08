import { NextResponse, type NextRequest } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { linkErrorFrom } from "@/lib/link-errors";
import { safeNext } from "@/lib/safe-next";

// Supabase sends users here after Google sign-in with a one-time `code`.
// We swap the code for a session cookie, then go to `next`.
// The swap only works in the same browser that started sign-in (it needs a
// cookie set then), so email links use /auth/confirm instead.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));

  // Supabase sends ?error_code=otp_expired (etc.) instead of a code when
  // the link was already used or is too old.
  let reason = linkErrorFrom(searchParams.get("error_code"));
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    reason = linkErrorFrom(error.code, error.message);
    if (process.env.NODE_ENV !== "production") {
      console.warn("[auth] exchangeCodeForSession", { status: error.status, code: error.code, message: error.message });
    }
  } else if (process.env.NODE_ENV !== "production") {
    console.warn("[auth] callback without code", Object.fromEntries(searchParams));
  }
  return NextResponse.redirect(`${origin}/sign-in?error=${reason}`);
}
