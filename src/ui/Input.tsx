import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import { cx } from "../utils/helpers";

const SIZES = {
  sm: {
    box: "min-h-8.5 text-base md:text-xs",
    padY: "py-1.5",
    padLeft: "pl-2.5",
    padLeftWithLeading: "pl-2",
    padRight: "pr-2.5",
    padRightWithTrailing: "pr-1.5",
  },
  md: {
    box: "min-h-10 text-base md:text-sm",
    padY: "py-2",
    padLeft: "pl-3",
    padLeftWithLeading: "pl-2.5",
    padRight: "pr-3",
    padRightWithTrailing: "pr-2",
  },
} as const;

export interface InputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "size"
> {
  label?: string;
  error?: string;
  hint?: string;
  size?: keyof typeof SIZES;
  leading?: ReactNode;
  trailing?: ReactNode;
  containerClassName?: string;
  inputClassName?: string;
  ref?: Ref<HTMLInputElement>;
}

export function Input({
  id,
  label,
  error,
  hint,
  size = "md",
  leading,
  trailing,
  type = "text",
  disabled,
  className,
  containerClassName,
  inputClassName,
  ref,
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  const sizeTokens = SIZES[size];

  const describedBy =
    [
      props["aria-describedby"],
      error ? errorId : undefined,
      !error && hint ? hintId : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className={cx("space-y-1.5", className)}>
      {label && (
        <label
          htmlFor={inputId}
          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
        >
          {label}
        </label>
      )}

      <div
        className={cx(
          "flex items-stretch border bg-white text-slate-900 rounded-lg transition-colors dark:bg-slate-950/60 dark:text-slate-100",
          sizeTokens.box,
          error
            ? "border-rose-500 focus-within:border-rose-500 focus-within:ring-2 focus-within:ring-rose-500/20 dark:border-rose-500/80"
            : "border-slate-300/90 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 dark:border-slate-700/80 dark:focus-within:border-blue-400",
          disabled && "cursor-not-allowed opacity-55",
          containerClassName,
        )}
      >
        {leading && <div className="flex shrink-0 items-center">{leading}</div>}

        <input
          {...props}
          ref={ref}
          id={inputId}
          type={type}
          disabled={disabled}
          aria-invalid={error ? true : props["aria-invalid"]}
          aria-describedby={describedBy}
          className={cx(
            "min-w-0 flex-1 bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed dark:text-slate-100 dark:placeholder:text-slate-500",
            type === "date" && "scheme-light dark:scheme-dark",
            sizeTokens.padY,
            leading ? sizeTokens.padLeftWithLeading : sizeTokens.padLeft,
            trailing ? sizeTokens.padRightWithTrailing : sizeTokens.padRight,
            inputClassName,
          )}
        />

        {trailing && (
          <div className="flex shrink-0 items-center">{trailing}</div>
        )}
      </div>

      {error ? (
        <p
          id={errorId}
          role="alert"
          className="text-xs text-rose-600 dark:text-rose-400"
        >
          {error}
        </p>
      ) : (
        hint && (
          <p id={hintId} className="text-xs text-slate-500 dark:text-slate-400">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
