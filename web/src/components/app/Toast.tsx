"use client";

import { useEffect } from "react";

export type ToastMessage = { id: number; text: string; action?: { label: string; onClick: () => void } };

// A short message at the bottom of the screen, e.g. "Job hidden. Undo".
// Disappears after 6 seconds.
export function Toast({ toast, onClose }: { toast: ToastMessage | null; onClose: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onClose, 6000);
    return () => clearTimeout(t);
  }, [toast, onClose]);

  if (!toast) return null;
  return (
    <div
      role="status"
      className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-4 px-4 py-3 rounded bg-inverse-surface text-inverse-on-surface shadow-lg font-body text-body-md max-w-[calc(100vw-2rem)]"
    >
      <span>{toast.text}</span>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action?.onClick();
            onClose();
          }}
          className="font-label text-label-lg text-inverse-on-surface underline underline-offset-2 hover:opacity-80"
        >
          {toast.action.label}
        </button>
      )}
    </div>
  );
}
