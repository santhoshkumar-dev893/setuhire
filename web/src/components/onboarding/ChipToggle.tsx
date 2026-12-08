// A pill that turns on and off, like the city and work-mode pickers in the mockup.
export function ChipToggle({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={
        on
          ? "px-3.5 py-1.5 rounded-full bg-primary text-on-primary font-label text-label-md"
          : "px-3.5 py-1.5 rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface font-label text-label-md hover:border-primary"
      }
    >
      {label}
    </button>
  );
}
