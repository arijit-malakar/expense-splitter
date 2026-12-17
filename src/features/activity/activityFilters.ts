import { hasActiveDateFilter } from "../../store/slices/uiSlice";
import type {
  ActivityFiltersState,
  ActivityTypeFilter,
  DatePreset,
} from "../../store/types";
import type { Expense, Settlement } from "../../types";
import { CATEGORIES } from "../../utils/categories";
import {
  formatDateInputLabel,
  isoDateToLocalDateInput,
  toLocalDateInputValue,
} from "../../utils/formatters";

export type ActivityItem =
  | ({ type: "expense" } & Expense)
  | ({ type: "settlement" } & Settlement);

export type FilterChipKey = "search" | "type" | "member" | "category" | "date";

export interface ActiveFilterChip {
  key: FilterChipKey;
  label: string;
  value: string;
}

export interface FilteredTimelineResult {
  items: ActivityItem[];
  filteredExpenseCount: number;
  filteredSettlementCount: number;
}

export const TYPE_FILTER_OPTIONS: readonly {
  value: ActivityTypeFilter;
  label: string;
}[] = [
  { value: "all", label: "All" },
  { value: "expenses", label: "Expenses" },
  { value: "settlements", label: "Settlements" },
];

export const DATE_PRESET_OPTIONS: readonly {
  value: DatePreset;
  label: string;
}[] = [
  { value: "all", label: "All time" },
  { value: "last-7-days", label: "Last 7 days" },
  { value: "last-30-days", label: "Last 30 days" },
  { value: "this-month", label: "This month" },
  { value: "custom", label: "Custom" },
];

const shiftLocalDays = (date: Date, deltaDays: number): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + deltaDays);

export const getDateRangeForPreset = (
  preset: Exclude<DatePreset, "custom">,
  referenceDate = new Date(),
): Pick<ActivityFiltersState, "dateFrom" | "dateTo"> => {
  if (preset === "all") {
    return { dateFrom: "", dateTo: "" };
  }

  const today = toLocalDateInputValue(referenceDate);

  switch (preset) {
    case "last-7-days":
      return {
        dateFrom: toLocalDateInputValue(shiftLocalDays(referenceDate, -6)),
        dateTo: today,
      };
    case "last-30-days":
      return {
        dateFrom: toLocalDateInputValue(shiftLocalDays(referenceDate, -29)),
        dateTo: today,
      };
    case "this-month":
      return {
        dateFrom: toLocalDateInputValue(
          new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1),
        ),
        dateTo: today,
      };
  }
};

export const applyDatePreset = (
  filters: ActivityFiltersState,
  preset: DatePreset,
  referenceDate = new Date(),
): ActivityFiltersState =>
  preset === "custom"
    ? { ...filters, datePreset: "custom" }
    : {
        ...filters,
        datePreset: preset,
        ...getDateRangeForPreset(preset, referenceDate),
      };

const matchesDateRange = (
  isoDate: string,
  dateFrom: string,
  dateTo: string,
): boolean => {
  if (!dateFrom && !dateTo) return true;
  const localYmd = isoDateToLocalDateInput(isoDate);
  if (!localYmd) return false;
  return (!dateFrom || localYmd >= dateFrom) && (!dateTo || localYmd <= dateTo);
};

const matchesExpense = (
  expense: Expense,
  filters: ActivityFiltersState,
  query: string,
  membersMap: Record<string, string>,
): boolean => {
  if (filters.category && filters.category !== expense.category) {
    return false;
  }

  if (filters.memberId) {
    const involved =
      expense.paidBy === filters.memberId ||
      expense.splits.some((split) => split.memberId === filters.memberId);
    if (!involved) return false;
  }

  if (!matchesDateRange(expense.date, filters.dateFrom, filters.dateTo)) {
    return false;
  }

  if (query) {
    const categoryLabel = CATEGORIES[expense.category].label.toLowerCase();
    const payerName = (membersMap[expense.paidBy] ?? "").toLowerCase();
    const matchesDescription = expense.description
      .toLowerCase()
      .includes(query);
    const matchesCategory = categoryLabel.includes(query);
    const matchesPayer = payerName.includes(query);
    const matchesParticipant = expense.splits.some((split) =>
      (membersMap[split.memberId] ?? "").toLowerCase().includes(query),
    );

    if (
      !matchesDescription &&
      !matchesCategory &&
      !matchesPayer &&
      !matchesParticipant
    ) {
      return false;
    }
  }

  return true;
};

const matchesSettlement = (
  settlement: Settlement,
  filters: ActivityFiltersState,
  query: string,
  membersMap: Record<string, string>,
): boolean => {
  if (filters.memberId) {
    const involved =
      settlement.payerId === filters.memberId ||
      settlement.receiverId === filters.memberId;
    if (!involved) return false;
  }

  if (!matchesDateRange(settlement.date, filters.dateFrom, filters.dateTo)) {
    return false;
  }

  if (query) {
    const payerName = (membersMap[settlement.payerId] ?? "").toLowerCase();
    const receiverName = (
      membersMap[settlement.receiverId] ?? ""
    ).toLowerCase();
    if (!payerName.includes(query) && !receiverName.includes(query)) {
      return false;
    }
  }

  return true;
};

export const filterActivityTimeline = (
  expenses: readonly Expense[],
  settlements: readonly Settlement[],
  filters: ActivityFiltersState,
  membersMap: Record<string, string>,
): FilteredTimelineResult => {
  const query = filters.search.trim().toLowerCase();

  const matchingExpenses =
    filters.type === "settlements"
      ? []
      : expenses
          .filter((expense) =>
            matchesExpense(expense, filters, query, membersMap),
          )
          .map((expense) => ({ ...expense, type: "expense" as const }));

  const matchingSettlements =
    filters.type === "expenses" || filters.category !== ""
      ? []
      : settlements
          .filter((settlement) =>
            matchesSettlement(settlement, filters, query, membersMap),
          )
          .map((settlement) => ({
            ...settlement,
            type: "settlement" as const,
          }));

  const items = [...matchingExpenses, ...matchingSettlements].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );

  return {
    items,
    filteredExpenseCount: matchingExpenses.length,
    filteredSettlementCount: matchingSettlements.length,
  };
};

const formatDateChipValue = (filters: ActivityFiltersState): string | null => {
  if (!hasActiveDateFilter(filters)) {
    return null;
  }
  if (filters.datePreset !== "all" && filters.datePreset !== "custom") {
    return (
      DATE_PRESET_OPTIONS.find((option) => option.value === filters.datePreset)
        ?.label ?? null
    );
  }
  if (filters.dateFrom && filters.dateTo) {
    return `${formatDateInputLabel(filters.dateFrom)} - ${formatDateInputLabel(filters.dateTo)}`;
  }
  if (filters.dateFrom) {
    return `From ${formatDateInputLabel(filters.dateFrom)}`;
  }
  return `Until ${formatDateInputLabel(filters.dateTo)}`;
};

export const getActiveFilterChips = (
  filters: ActivityFiltersState,
  membersMap: Record<string, string>,
): ActiveFilterChip[] => {
  const chips: ActiveFilterChip[] = [];
  const trimmedSearch = filters.search.trim();

  if (trimmedSearch) {
    chips.push({
      key: "search",
      label: "Search",
      value: `"${trimmedSearch}"`,
    });
  }

  if (filters.type !== "all") {
    chips.push({
      key: "type",
      label: "Type",
      value: filters.type === "expenses" ? "Expenses" : "Settlements",
    });
  }

  if (filters.memberId) {
    chips.push({
      key: "member",
      label: "Member",
      value: membersMap[filters.memberId] ?? "Unknown",
    });
  }

  if (filters.category && filters.type !== "settlements") {
    chips.push({
      key: "category",
      label: "Category",
      value: CATEGORIES[filters.category].label,
    });
  }

  const dateValue = formatDateChipValue(filters);
  if (dateValue) {
    chips.push({
      key: "date",
      label: "Date",
      value: dateValue,
    });
  }

  return chips;
};

export const removeFilterChip = (
  filters: ActivityFiltersState,
  key: FilterChipKey,
): ActivityFiltersState => {
  switch (key) {
    case "search":
      return { ...filters, search: "" };
    case "type":
      return { ...filters, type: "all" };
    case "member":
      return { ...filters, memberId: "" };
    case "category":
      return { ...filters, category: "" };
    case "date":
      return { ...filters, datePreset: "all", dateFrom: "", dateTo: "" };
  }
};
