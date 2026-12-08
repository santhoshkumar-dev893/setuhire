import type { AuthError } from "@supabase/supabase-js";

// Turns Supabase Auth errors into short, friendly messages.
export function friendlyAuthError(error: AuthError): string {
  // In development, print Supabase's exact error to the browser console so
  // problems are easy to diagnose. Production users only see the friendly text.
  if (process.env.NODE_ENV !== "production") {
    console.warn("[auth]", { status: error.status, code: error.code, message: error.message });
  }
  if (error.status === 429 || error.code === "over_request_rate_limit" || error.code === "over_email_send_rate_limit") {
    return "Too many attempts. Please wait a few minutes and try again.";
  }
  switch (error.code) {
    case "invalid_credentials":
      return "Email or password is incorrect.";
    case "email_not_confirmed":
      return "Please verify your email first. Check your inbox for the link.";
    case "user_already_exists":
    case "email_exists":
      return "An account with this email already exists. Try signing in.";
    case "weak_password":
      return "Choose a stronger password: at least 8 characters.";
    case "same_password":
      return "Your new password must be different from the old one.";
    default:
      return "Something went wrong. Please try again.";
  }
}
