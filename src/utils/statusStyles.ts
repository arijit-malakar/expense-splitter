export const STATUS_TONES = {
  neutral: "text-slate-500 dark:text-slate-400",
  info: "text-slate-600 dark:text-slate-300",
  success: "font-medium text-emerald-600 dark:text-emerald-400",
  warning: "text-amber-600 dark:text-amber-400",
  danger: "text-rose-600 dark:text-rose-400",
} as const;

export type StatusTone = keyof typeof STATUS_TONES;
