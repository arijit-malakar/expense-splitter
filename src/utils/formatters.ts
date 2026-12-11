export type BalanceTone = "positive" | "negative" | "neutral";

const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export const formatCurrency = (amount: number): string =>
  usdFormatter.format(Math.abs(amount));

export const formatSignedBalance = (amount: number): string =>
  amount > 0
    ? `+${formatCurrency(amount)}`
    : amount < 0
      ? `-${formatCurrency(amount)}`
      : formatCurrency(amount);

export const getBalanceTone = (amount: number): BalanceTone =>
  amount > 0 ? "positive" : amount < 0 ? "negative" : "neutral";

export const formatDate = (isoDate: string): string => {
  const date = new Date(isoDate);
  if (isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const toLocalDateInputValue = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const getInitialDateValue = (isoDate?: string): string => {
  if (!isoDate) return toLocalDateInputValue(new Date());
  const parsed = new Date(isoDate);
  return Number.isNaN(parsed.getTime())
    ? toLocalDateInputValue(new Date())
    : toLocalDateInputValue(parsed);
};

export const localDateInputToIso = (dateStr: string, referenceIso?: string) => {
  const [year, month, day] = dateStr.split("-").map(Number);
  const refDate = referenceIso ? new Date(referenceIso) : new Date();
  const timeSource = Number.isNaN(refDate.getTime()) ? new Date() : refDate;

  return new Date(
    year,
    month - 1,
    day,
    timeSource.getHours(),
    timeSource.getMinutes(),
    timeSource.getSeconds(),
    timeSource.getMilliseconds(),
  ).toISOString();
};

export const formatEditableDecimal = (value: number): string => {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
};

export const formatCountLabel = (
  count: number,
  singular: string,
  plural = `${singular}s`,
): string => `${count} ${count === 1 ? singular : plural}`;
