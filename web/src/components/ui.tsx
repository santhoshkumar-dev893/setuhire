// Small building blocks copied from the mockups' components
// (button-primary, button-secondary, input-field-text, alerts).
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

import { Icon } from "@/components/Icon";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

export const primaryButton = `w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container disabled:opacity-60 disabled:cursor-not-allowed transition-colors duration-150 ${focusRing}`;

export const secondaryButton = `w-full inline-flex items-center justify-center gap-2.5 px-5 py-2.5 rounded bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-lg hover:bg-surface-container-low disabled:opacity-60 transition-colors duration-150 ${focusRing}`;

export function PrimaryButton({ loading, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return (
    <button className={primaryButton} disabled={loading || props.disabled} {...props}>
      {loading ? "Please wait…" : children}
    </button>
  );
}

const inputBase =
  "w-full py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-body text-body-md placeholder:text-outline focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-colors duration-150";

export function TextField({
  label,
  icon,
  hint,
  labelAside,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; icon?: string; hint?: string; labelAside?: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 w-full">
      <span className="flex items-center justify-between">
        <span className="font-label text-label-md text-on-surface">{label}</span>
        {labelAside}
      </span>
      <span className="relative flex items-center">
        {icon && <Icon name={icon} className="text-outline text-title-md absolute left-3.5 pointer-events-none" />}
        <input className={`${inputBase} ${icon ? "pl-10" : "pl-3.5"} pr-3.5`} {...props} />
      </span>
      {hint && <span className="font-body text-body-sm text-on-surface-variant">{hint}</span>}
    </label>
  );
}

export function Alert({ kind = "error", children }: { kind?: "error" | "info"; children: ReactNode }) {
  const styles =
    kind === "error"
      ? "bg-error-container text-on-error-container border-error/30"
      : "bg-surface-container-low text-on-surface-variant border-outline-variant";
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`p-3.5 rounded border flex items-start gap-2.5 ${styles}`}>
      <Icon name={kind === "error" ? "error" : "info"} className={`text-title-md shrink-0 ${kind === "error" ? "text-error" : ""}`} />
      <p className="font-body text-body-sm">{children}</p>
    </div>
  );
}

export function Divider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="h-px flex-1 bg-outline-variant" />
      <span className="font-label text-label-md text-on-surface-variant">{label}</span>
      <div className="h-px flex-1 bg-outline-variant" />
    </div>
  );
}

export function CardHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="flex flex-col gap-1.5">
      <h2 className="font-headline text-headline-lg text-on-surface">{title}</h2>
      {children && <p className="font-body text-body-md text-on-surface-variant">{children}</p>}
    </header>
  );
}

export function CardFooter({ children }: { children: ReactNode }) {
  return (
    <footer className="text-center pt-2 border-t border-outline-variant">
      <p className="font-body text-body-md text-on-surface-variant">{children}</p>
    </footer>
  );
}
