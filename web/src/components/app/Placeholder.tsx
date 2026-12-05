import type { ReactNode } from "react";

import { SignOutButton } from "@/components/app/SignOutButton";
import { WhoAmI } from "@/components/app/WhoAmI";
import { Logo } from "@/components/Logo";

// Stand-in for app pages that later PRs build out.
export function Placeholder({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex-1 flex items-center justify-center p-page-margin">
      <div className="w-full max-w-lg bg-surface-container-lowest border border-outline-variant rounded-md p-8 flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <Logo />
          <SignOutButton />
        </div>
        <h1 className="font-headline text-headline-lg">{title}</h1>
        <p className="text-body-md text-on-surface-variant">{children}</p>
        <WhoAmI />
      </div>
    </main>
  );
}
