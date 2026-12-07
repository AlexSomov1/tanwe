import { useEffect } from "react";
import type { ReactNode } from "react";
import { X } from "lucide-react";

/**
 * Shared modal-from-the-bottom shell for creation forms (matches the design
 * canvas's CreateTask/CreateEvent/CreateGift mockups) — a dimmed backdrop,
 * a drag-handle bar, a title with a close button, then caller-supplied
 * fields.
 */
export function BottomSheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div className="absolute inset-0 bg-black/55" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 flex w-full max-w-[480px] flex-col gap-[18px] rounded-t-[24px] border border-b-0 border-border bg-surface px-5 pb-7 pt-3.5 shadow-[0_-20px_40px_rgba(0,0,0,0.25)]">
        <div className="mx-auto h-1 w-9 rounded-full bg-border" />
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-ink">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Закрыть"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-hover"
          >
            <X size={14} className="text-ink-muted" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
