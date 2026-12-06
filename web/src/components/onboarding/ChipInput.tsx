"use client";

import { useEffect, useId, useState, type KeyboardEvent } from "react";

import { Icon } from "@/components/Icon";

// A text box that turns entries into removable chips (skills, job titles).
// Press Enter or comma to add. If `suggest` is given, matching suggestions
// appear as you type.
export function ChipInput({
  label,
  hint,
  values,
  onChange,
  max,
  placeholder,
  suggest,
}: {
  label: string;
  hint?: string;
  values: string[];
  onChange: (values: string[]) => void;
  max: number;
  placeholder: string;
  suggest?: (query: string) => Promise<string[]>;
}) {
  const [draft, setDraft] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const listId = useId();
  const full = values.length >= max;
  // Only show suggestions while something is typed.
  const visibleSuggestions = draft.trim() ? suggestions : [];

  // Ask for suggestions 250 ms after the user stops typing, not on every key.
  useEffect(() => {
    const q = draft.trim();
    if (!suggest || q.length < 1) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const found = await suggest(q);
        if (!cancelled) setSuggestions(found.filter((s) => !values.some((v) => v.toLowerCase() === s.toLowerCase())));
      } catch {
        if (!cancelled) setSuggestions([]);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draft, suggest, values]);

  function add(raw: string) {
    const value = raw.replace(/,/g, " ").replace(/\s+/g, " ").trim();
    if (!value || full) return;
    if (!values.some((v) => v.toLowerCase() === value.toLowerCase())) onChange([...values, value.slice(0, 60)]);
    setDraft("");
    setSuggestions([]);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(draft);
    } else if (e.key === "Backspace" && !draft && values.length) {
      onChange(values.slice(0, -1));
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={listId} className="font-label text-label-md text-on-surface">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-2 p-2 rounded bg-surface-container-lowest border border-outline-variant focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
        {values.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 pl-3 pr-1.5 py-1 rounded-full bg-primary-soft text-on-primary-soft font-label text-label-md">
            {v}
            <button
              type="button"
              aria-label={`Remove ${v}`}
              onClick={() => onChange(values.filter((x) => x !== v))}
              className="rounded-full hover:bg-primary/10 p-0.5"
            >
              <Icon name="close" className="text-body-md" />
            </button>
          </span>
        ))}
        <input
          id={listId}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => add(draft)}
          disabled={full}
          placeholder={full ? `Up to ${max}` : placeholder}
          className="flex-1 min-w-32 px-1.5 py-1 bg-transparent font-body text-body-md text-on-surface placeholder:text-outline focus:outline-none"
        />
      </div>
      {visibleSuggestions.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label="Suggestions">
          {visibleSuggestions.map((s) => (
            <button
              key={s}
              type="button"
              // onMouseDown runs before the input's onBlur, so the click isn't lost.
              onMouseDown={(e) => {
                e.preventDefault();
                add(s);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-outline-variant text-on-surface-variant font-label text-label-md hover:border-primary hover:text-primary"
            >
              <Icon name="add" className="text-body-md" />
              {s}
            </button>
          ))}
        </div>
      )}
      {hint && <span className="font-body text-body-sm text-on-surface-variant">{hint}</span>}
    </div>
  );
}
