// Why an email or Google link failed, passed to /sign-in as ?error=<reason>.
export type LinkError = "expired" | "browser" | "link";

// Supabase error codes -> our reason. See https://supabase.com/docs/guides/auth/debugging/error-codes
export function linkErrorFrom(code: string | null | undefined, message?: string | null): LinkError {
  if (code === "otp_expired" || code === "flow_state_expired" || code === "flow_state_not_found") return "expired";
  // The link is a "code" that only works in the browser that asked for it.
  if (code === "bad_code_verifier" || code === "pkce_code_verifier_not_found" || /code verifier/i.test(message ?? "")) return "browser";
  return "link";
}

export const LINK_ERROR_MESSAGES: Record<LinkError, string> = {
  expired:
    "That link has expired or was already used. Links work once, for 1 hour, and only the newest one works. Request a new link below.",
  browser:
    "That link has to be opened in the same browser where you asked for it. Open it there, or request a new link from this browser.",
  link: "We couldn't finish signing you in from that link. If you were verifying your email, it may already be verified: try signing in below. Otherwise, request a new link.",
};
