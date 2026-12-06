import Link from "next/link";

import { Logo } from "@/components/Logo";
import { primaryButton, secondaryButton } from "@/components/ui";

// Simple landing page until there's a proper marketing page.
export default function Home() {
  return (
    <main className="flex-1 flex items-center justify-center p-page-margin">
      <div className="max-w-md w-full text-center flex flex-col gap-gutter-lg">
        <div className="flex justify-center">
          <Logo />
        </div>
        <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-surface">Jobs ranked for you</h1>
        <p className="text-body-lg text-on-surface-variant">
          Tech and product roles in Bengaluru, Hyderabad and Pune, scored on your skills, expected CTC, notice period
          and city.
        </p>
        <div className="flex flex-col gap-3">
          <Link href="/sign-up" className={primaryButton}>
            Create an account
          </Link>
          <Link href="/sign-in" className={secondaryButton}>
            Sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
