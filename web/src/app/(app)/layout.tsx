import { AppShell } from "@/components/app/AppShell";
import { MeProvider } from "@/components/app/MeProvider";
import { TrackingProvider } from "@/components/app/TrackingProvider";

// Pages for signed-in users who have finished onboarding: Matched Jobs,
// Job Details, Saved and Applied. The "(app)" folder name is a route group:
// it shares this layout without adding "/app" to the URL.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <MeProvider>
      <TrackingProvider>
        <AppShell>{children}</AppShell>
      </TrackingProvider>
    </MeProvider>
  );
}
