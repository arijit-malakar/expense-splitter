import { useState, type ReactNode } from "react";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { getErrorMessage } from "../utils/helpers";

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  message: ReactNode;
  note?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "primary";
  onConfirm: () => void | Promise<unknown>;
}

const CALLOUT_TONES = {
  warning:
    "border-amber-300/70 bg-amber-100/50 text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300",
  error:
    "border-rose-300/70 bg-rose-100/50 text-rose-900 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300",
} as const;

export function ConfirmDialog({
  isOpen,
  onClose,
  title,
  message,
  note,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "danger",
  onConfirm,
}: ConfirmDialogProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClose = () => {
    if (isSubmitting) return;
    setError(null);
    onClose();
  };

  const handleConfirm = async () => {
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);

    try {
      await onConfirm();
      setIsSubmitting(false);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, "Action failed. Please try again."));
      setIsSubmitting(false);
    }
  };

  const callout = error
    ? { tone: "error" as const, text: error }
    : note
      ? { tone: "warning" as const, text: note }
      : null;

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleClose}
            disabled={isSubmitting}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={variant}
            size="sm"
            isLoading={isSubmitting}
            onClick={handleConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {message}
        </div>

        {callout && (
          <div
            role={error ? "alert" : undefined}
            className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-xs ${CALLOUT_TONES[callout.tone]}`}
          >
            {callout.tone === "error" ? (
              <svg
                className="mt-0.5 size-4 shrink-0 text-rose-600 dark:text-rose-400"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M12 8v4m0 4h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <svg
                className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
            <p className="leading-relaxed">{callout.text}</p>
          </div>
        )}
      </div>
    </Dialog>
  );
}
