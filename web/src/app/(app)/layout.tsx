import { AppShell } from "@/components/app/AppShell";
import { MeProvider } from "@/components/app/MeProvider";

// Pages for signed-in users who have finished onboarding: Matched Jobs and
// Job Details (Saved and Applied join in PR 5). The "(app)" folder name is a
// route group: it shares this layout without adding "/app" to the URL.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <MeProvider>
      <AppShell>{children}</AppShell>
    </MeProvider>
  );
}
