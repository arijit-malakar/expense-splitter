export const cx = (
  ...classes: Array<string | false | null | undefined>
): string => classes.filter(Boolean).join(" ");

export const toCents = (amount: number): number => Math.round(amount * 100);
export const fromCents = (cents: number): number => cents / 100;
export const toBasisPoints = (percentage: number): number =>
  Math.round(percentage * 100);
export const fromBasisPoints = (bps: number): number => bps / 100;

export const sanitizeDecimalInput = (raw: string): string => {
  const normalized = raw.replace(/,/g, ".").replace(/[^0-9.]/g, "");
  const dotIndex = normalized.indexOf(".");
  if (dotIndex === -1) return normalized;

  const integerPart = normalized.slice(0, dotIndex);
  const decimalPart = normalized
    .slice(dotIndex + 1)
    .replace(/\./g, "")
    .slice(0, 2);
  return `${integerPart}.${decimalPart}`;
};

export const parseDecimalDraft = (draft: string): number => {
  if (!draft || draft === ".") return 0;
  const parsed = Number.parseFloat(draft);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const parseCurrencyCents = (draft: string): number =>
  toCents(parseDecimalDraft(draft));

export const createId = (prefix: string): string =>
  `${prefix}-${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;

export const getErrorMessage = (error: unknown, fallback: string): string => {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim().length > 0) {
      return message;
    }
  }
  return fallback;
};
