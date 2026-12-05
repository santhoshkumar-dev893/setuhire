// Google Material Symbols icon, as used in the mockups.
// Usage: <Icon name="mail" className="text-outline" />
export function Icon({ name, className = "" }: { name: string; className?: string }) {
  return (
    <span className={`material-symbols-outlined ${className}`} aria-hidden="true">
      {name}
    </span>
  );
}
