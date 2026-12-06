import { DashboardGate } from "@/components/app/DashboardGate";
import { SignOutButton } from "@/components/app/SignOutButton";
import { Logo } from "@/components/Logo";

export default function DashboardPage() {
  return (
    <main className="flex-1 flex items-center justify-center p-page-margin">
      <div className="w-full max-w-lg bg-surface-container-lowest border border-outline-variant rounded-md p-8 flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <Logo />
          <SignOutButton />
        </div>
        <h1 className="font-headline text-headline-lg">You&apos;re all set</h1>
        <p className="text-body-md text-on-surface-variant">The ranked job list arrives in PR 4.</p>
        <DashboardGate />
      </div>
    </main>
  );
}
