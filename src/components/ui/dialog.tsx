"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/primitives";

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  maxWidth = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  const panelRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = panelRef.current;
    if (!open || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={panelRef}
      aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      className={cn("m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto overscroll-contain rounded-[22px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-float)] backdrop:bg-black/50 acc-animate-scale-in", maxWidth)}
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-lg font-bold tracking-tight">
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </dialog>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary",
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  busy?: boolean;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={title} description={description} maxWidth="max-w-md">
      <div className="flex flex-wrap justify-end gap-2.5 pt-2">
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          className={cn("rounded-xl px-4 py-2 text-xs font-semibold transition", buttonVariants.secondary)}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className={cn(
            "rounded-xl px-4 py-2 text-xs font-semibold transition disabled:opacity-50",
            tone === "danger" ? buttonVariants.danger : buttonVariants.primary
          )}
        >
          {busy ? "Processing…" : confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}

export function PromptDialog({
  open,
  onClose,
  onSubmit,
  title,
  description,
  label,
  placeholder,
  defaultValue = "",
  minLength = 5,
  confirmLabel = "Submit",
  tone = "primary",
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (value: string) => void;
  title: string;
  description?: string;
  label: string;
  placeholder?: string;
  defaultValue?: string;
  minLength?: number;
  confirmLabel?: string;
  tone?: "primary" | "danger";
  busy?: boolean;
}) {
  const [value, setValue] = useState(defaultValue);
  useEffect(() => {
    if (open) setValue(defaultValue);
  }, [open, defaultValue]);

  const valid = value.trim().length >= minLength;

  return (
    <Dialog open={open} onClose={onClose} title={title} description={description} maxWidth="max-w-md">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) onSubmit(value.trim());
        }}
        className="space-y-4"
      >
        <label className="acc-form-field">
          <span>{label}</span>
          <textarea
            rows={3}
            required
            minLength={minLength}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={placeholder}
            className="resize-y"
          />
          {minLength > 0 && (
            <span className="text-[11px] font-normal text-[var(--text-muted)]">
              Minimum {minLength} characters ({value.trim().length}/{minLength})
            </span>
          )}
        </label>
        <div className="flex flex-wrap justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className={cn("rounded-xl px-4 py-2 text-xs font-semibold transition", buttonVariants.secondary)}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !valid}
            className={cn(
              "rounded-xl px-4 py-2 text-xs font-semibold transition disabled:opacity-50",
              tone === "danger" ? buttonVariants.danger : buttonVariants.primary
            )}
          >
            {busy ? "Saving…" : confirmLabel}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
