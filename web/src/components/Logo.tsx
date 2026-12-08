// The SetuHire bridge mark from the mockups.
// "inverse" is the light version for the dark green panel.
export function Logo({ withName = true, variant = "default" }: { withName?: boolean; variant?: "default" | "inverse" }) {
  const inverse = variant === "inverse";
  return (
    <span className="flex items-center gap-2.5">
      <span
        className={`w-9 h-9 rounded flex items-center justify-center shrink-0 ${
          inverse ? "bg-primary-soft text-on-primary-soft" : "bg-primary text-on-primary"
        }`}
      >
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4 18V12C4 7.58172 7.58172 4 12 4C16.4183 4 20 7.58172 20 12V18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M8 18V13C8 10.7909 9.79086 9 12 9C14.2091 9 16 10.7909 16 13V18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M2 18H22" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      </span>
      {withName && (
        <span className={`font-headline text-headline-md ${inverse ? "text-on-primary" : "text-primary"}`}>SetuHire</span>
      )}
    </span>
  );
}
