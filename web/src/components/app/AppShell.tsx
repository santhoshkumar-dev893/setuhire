"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { useMe } from "@/components/app/MeProvider";
import { useTracking } from "@/components/app/TrackingProvider";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { createClient } from "@/lib/supabase/client";

const NAV = [
  { href: "/dashboard", label: "Matched Jobs", icon: "work", match: (p: string) => p === "/dashboard" || p.startsWith("/jobs/") },
  { href: "/saved", label: "Saved", icon: "bookmark", count: "saved", match: (p: string) => p === "/saved" },
  { href: "/applied", label: "Applied", icon: "task_alt", count: "applied", match: (p: string) => p === "/applied" },
  { href: "/onboarding", label: "Profile", icon: "person", match: (p: string) => p === "/onboarding" },
] as const;

function initials(name: string | null, email: string | null): string {
  const source = name?.trim() || email?.split("@")[0] || "?";
  const parts = source.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

// The left rail from the mockups, around every signed-in app page.
export function AppShell({ children }: { children: ReactNode }) {
  const { me, error } = useMe();
  const router = useRouter();
  const p = me?.profile;
  const name = p?.full_name || me?.email || "";
  const summary = [p?.notice_days != null && `${p.notice_days}d Notice`, p?.expected_ctc_lpa != null && `₹${p.expected_ctc_lpa}+ LPA`]
    .filter(Boolean)
    .join(" • ");

  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/sign-in");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      <aside className="w-full lg:w-56 bg-surface-container-lowest border-b lg:border-b-0 lg:border-r border-outline-variant p-4 lg:p-5 flex lg:flex-col justify-between gap-6 shrink-0 lg:min-h-screen lg:sticky lg:top-0 lg:h-screen">
        <div className="flex lg:flex-col gap-6 items-center lg:items-stretch w-full min-w-0">
          <Link href="/dashboard" className="px-2 shrink-0" aria-label="SetuHire home">
            <span className="sm:hidden">
              <Logo withName={false} />
            </span>
            <span className="hidden sm:inline">
              <Logo />
            </span>
          </Link>
          {/* The current URL is only known at request time, so the links render
              without a highlight first and then stream in (Suspense). */}
          <Suspense fallback={<NavLinks path={null} />}>
            <CurrentNavLinks />
          </Suspense>
          <button
            type="button"
            onClick={signOut}
            className="lg:hidden ml-auto flex items-center gap-2 px-3 py-2 rounded text-on-surface-variant hover:bg-surface-container-low font-label text-label-md"
          >
            <Icon name="logout" className="text-title-md" />
            <span className="sr-only sm:not-sr-only">Sign out</span>
          </button>
        </div>

        <div className="hidden lg:flex flex-col gap-3 pt-4 border-t border-outline-variant">
          <div className="p-3 rounded bg-surface-container-low border border-outline-variant flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-primary text-on-primary flex items-center justify-center font-label text-label-md shrink-0">
              {me ? initials(p?.full_name ?? null, me.email) : ""}
            </div>
            <div className="min-w-0">
              <p className="font-label text-label-md text-on-surface truncate">{name || "\u00a0"}</p>
              {summary && <p className="font-body text-body-sm text-on-surface-variant truncate">{summary}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="flex items-center gap-3 px-3 py-2 rounded text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface font-label text-label-md"
          >
            <Icon name="logout" className="text-title-md" />
            Sign out
          </button>
        </div>
      </aside>
      <div className="flex-1 flex flex-col min-w-0">
        {error && (
          <p role="alert" className="m-4 sm:m-6 mb-0 sm:mb-0 p-3.5 rounded bg-error-container text-on-error-container font-body text-body-sm">
            Couldn&apos;t reach the SetuHire API. Check that it&apos;s running on port 8000, then refresh.
          </p>
        )}
        {children}
      </div>
    </div>
  );
}

function CurrentNavLinks() {
  return <NavLinks path={usePathname()} />;
}

function NavLinks({ path }: { path: string | null }) {
  const { summary } = useTracking();
  return (
    <nav aria-label="Primary navigation" className="flex lg:flex-col gap-1 overflow-x-auto min-w-0">
      {NAV.map((item) => {
        const active = path != null && item.match(path);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 px-3 py-2.5 rounded font-label text-label-lg whitespace-nowrap ${
              active
                ? "bg-primary-soft text-on-primary-soft"
                : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
            }`}
          >
            <span
              className="material-symbols-outlined text-title-md"
              style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}
              aria-hidden="true"
            >
              {item.icon}
            </span>
            {/* Icons only on phones, so the top bar fits. */}
            <span className="sr-only sm:not-sr-only">{item.label}</span>
            {"count" in item && summary && summary[item.count] > 0 && (
              <span
                className="ml-auto hidden lg:inline-flex min-w-6 justify-center px-1.5 py-0.5 rounded-full bg-surface-container font-label text-label-md text-on-surface-variant tabular-nums"
                aria-label={`${summary[item.count]} ${item.label.toLowerCase()}`}
              >
                {summary[item.count]}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
