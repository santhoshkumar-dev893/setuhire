// Only allow redirects to our own pages, so a crafted link like
// /sign-in?next=https://evil.example can't send users to another site.
export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return fallback;
  }
  return next;
}
