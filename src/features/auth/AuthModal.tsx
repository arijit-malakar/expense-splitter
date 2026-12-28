import { useId, useState, type SubmitEvent } from "react";
import {
  getAuthErrorMessage,
  signInWithEmail,
  signUpWithEmail,
} from "../../services/auth";
import { useModalActions } from "../../store/selectors";
import { useLedgerStore } from "../../store/useLedgerStore";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Input } from "../../ui/Input";
import { cx } from "../../utils/helpers";
import { STATUS_TONES } from "../../utils/statusStyles";
import { isSupabaseConfigured } from "../../services/supabase";

type AuthMode = "signin" | "signup";

interface AuthModalFormProps {
  onClose: () => void;
}

function AuthModalForm({ onClose }: AuthModalFormProps) {
  const formId = useId();
  const isConfigured = isSupabaseConfigured;
  const [mode, setMode] = useState<AuthMode>("signin");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const switchMode = (nextMode: AuthMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setFieldErrors({});
    setSubmitError(null);
    setConfirmationMessage(null);
  };

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isConfigured || isSubmitting) return;

    const trimmedEmail = email.trim();
    const nextErrors: { email?: string; password?: string } = {};

    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      nextErrors.email = "Enter a valid email address.";
    }

    if (!password) {
      nextErrors.password = "Enter your password.";
    } else if (mode === "signup" && password.length < 6) {
      nextErrors.password = "Password must be at least 6 characters.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setSubmitError(null);
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setConfirmationMessage(null);
    setIsSubmitting(true);

    try {
      if (mode === "signin") {
        await signInWithEmail(trimmedEmail, password);
        onClose();
      } else {
        const result = await signUpWithEmail(
          trimmedEmail,
          password,
          displayName,
        );
        if (result.needsEmailConfirmation) {
          setConfirmationMessage(
            "Account created. Check your email to confirm your address, then sign in.",
          );
          setMode("signin");
          setPassword("");
        } else {
          onClose();
        }
      }
    } catch (error) {
      setSubmitError(getAuthErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title={mode === "signin" ? "Sign in" : "Create account"}
      description="Sign in to access your account. Guest data stays saved on this device."
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <Button
            variant="ghost"
            size="md"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            size="md"
            disabled={!isConfigured}
            isLoading={isSubmitting}
          >
            {mode === "signin" ? "Sign in" : "Create account"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="Authentication mode"
          className="grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800/80"
        >
          {(
            [
              { id: "signin", label: "Sign in" },
              { id: "signup", label: "Create account" },
            ] as const
          ).map((tab) => {
            const isSelected = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                disabled={isSubmitting}
                onClick={() => switchMode(tab.id)}
                className={cx(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed",
                  isSelected
                    ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {!isConfigured && (
          <p className={cx("text-xs", STATUS_TONES.warning)}>
            Sign-in is currently unavailable. You can keep using Guest mode on
            this device.
          </p>
        )}

        {confirmationMessage && (
          <div
            role="status"
            className="rounded-lg border border-emerald-500/30 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300"
          >
            {confirmationMessage}
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
          >
            {submitError}
          </div>
        )}

        <form
          id={formId}
          noValidate
          onSubmit={handleSubmit}
          className="space-y-3.5"
        >
          {mode === "signup" && (
            <Input
              label="Display name"
              type="text"
              autoComplete="name"
              placeholder="Alex Chen"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              disabled={isSubmitting}
              hint="Optional — defaults to your email username."
            />
          )}

          <Input
            label="Email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (fieldErrors.email) {
                setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }
            }}
            error={fieldErrors.email}
            disabled={isSubmitting}
            required
          />

          <Input
            label="Password"
            type="password"
            autoComplete={
              mode === "signin" ? "current-password" : "new-password"
            }
            placeholder={
              mode === "signin"
                ? "Enter your password"
                : "At least 6 characters"
            }
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (fieldErrors.password) {
                setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }
            }}
            error={fieldErrors.password}
            disabled={isSubmitting}
            required
          />
        </form>
      </div>
    </Dialog>
  );
}

export function AuthModal() {
  const isOpen = useLedgerStore((state) => state.activeModal?.type === "auth");
  const { closeModal } = useModalActions();

  if (!isOpen) return null;

  return <AuthModalForm onClose={closeModal} />;
}
