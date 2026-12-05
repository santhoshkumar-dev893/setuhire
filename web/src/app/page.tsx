import { Logo } from "@/components/Logo";

// Placeholder home page for the skeleton PR. The sign-in and dashboard
// screens from the mockups replace this in the next PRs.
export default function Home() {
  return (
    <main className="flex-1 flex items-center justify-center p-page-margin">
      <div className="max-w-md text-center space-y-gutter-lg">
        <div className="flex justify-center">
          <Logo />
        </div>
        <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-surface">
          Jobs ranked for you
        </h1>
        <p className="text-body-lg text-on-surface-variant">
          Tech and product roles in Bengaluru, Hyderabad and Pune, scored on your skills,
          expected CTC, notice period and city.
        </p>
        <p className="text-label-md text-outline">Coming soon</p>
      </div>
    </main>
  );
}
