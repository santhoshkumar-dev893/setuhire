import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";

// Shared two-column shell for sign-in, sign-up, verify and password pages:
// green brand panel on the left, the form card on the right.
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12">
      <aside className="lg:col-span-5 bg-primary text-on-primary px-6 py-5 lg:p-12 flex flex-col justify-between gap-8">
        <Logo variant="inverse" />
        {/* The pitch is hidden on phones so the form is visible without scrolling. */}
        <div className="hidden lg:flex flex-col gap-6 max-w-md">
          <span className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-primary-container text-on-primary-container font-label text-label-md">
            <Icon name="verified" className="text-body-md" />
            Built for Indian Professionals
          </span>
          <h1 className="font-headline text-display-lg-mobile lg:text-display-lg text-on-primary text-balance">
            Company job boards, one honest match score.
          </h1>
          <p className="font-body text-body-lg text-on-primary-container text-pretty">
            We collect tech and product roles straight from company career pages every morning, then rank them by your
            skills, ₹ LPA expectations and notice period.
          </p>
          <div className="grid grid-cols-2 gap-4 pt-4 border-t border-on-primary/20">
            <div className="flex flex-col gap-1">
              <span className="font-mono text-mono-lg text-on-primary tabular-nums">Daily</span>
              <span className="font-body text-body-sm text-on-primary-container">Refreshed every morning</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-mono text-mono-lg text-on-primary tabular-nums">₹ LPA + NP</span>
              <span className="font-body text-body-sm text-on-primary-container">Transparent fit scoring</span>
            </div>
          </div>
        </div>
        <span className="hidden lg:block font-body text-body-sm text-on-primary-container">Bengaluru • Hyderabad • Pune</span>
      </aside>
      <main className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10 lg:p-12">
        <div className="w-full max-w-md bg-surface-container-lowest border border-outline-variant rounded-md p-6 sm:p-8 flex flex-col gap-6">
          {children}
        </div>
      </main>
    </div>
  );
}
