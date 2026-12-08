import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { linkErrorFrom, type LinkError } from "@/lib/link-errors";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";

// Email links (verify sign-up, reset password) land here with a one-time
// `token_hash`. Unlike the `code` used by /auth/callback, a token hash
// works even when the link is opened in a different browser or on a phone,
// which is common with email. The Supabase email templates must point here;
// see "Supabase Auth setup" in the README.
const ALLOWED_TYPES: EmailOtpType[] = ["signup", "email", "recovery", "email_change", "invite", "magiclink"];

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = safeNext(searchParams.get("next"), type === "recovery" ? "/reset-password" : "/onboarding");

  let reason: LinkError = "link";
  if (tokenHash && type && ALLOWED_TYPES.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    reason = linkErrorFrom(error.code, error.message);
    if (process.env.NODE_ENV !== "production") {
      console.warn("[auth] verifyOtp", { status: error.status, code: error.code, message: error.message });
    }
  }
  return NextResponse.redirect(`${origin}/sign-in?error=${reason}`);
}
