import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { ActivityFiltersState, DatePreset } from "../../store/types";
import type { ExpenseCategory } from "../../types";
import { Button } from "../../ui/Button";
import { Input } from "../../ui/Input";
import { CATEGORY_LIST } from "../../utils/categories";
import { DATE_PRESET_OPTIONS, getDateRangeForPreset } from "./activityFilters";
import { cx } from "../../utils/helpers";

export interface MenuOption<T extends string = string> {
  value: T;
  label: string;
  icon?: ReactNode;
  badge?: string;
}

export function OptionList<T extends string = string>({
  options,
  value,
  onSelect,
}: {
  options: readonly MenuOption<T>[];
  value: T | null;
  onSelect: (value: T) => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);

  const handleKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (options.length === 0) return;

    let nextIndex: number | null = null;
    if (e.key === "ArrowDown") {
      nextIndex = (index + 1) % options.length;
    } else if (e.key === "ArrowUp") {
      nextIndex = (index - 1 + options.length) % options.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = options.length - 1;
    }

    if (nextIndex === null) return;
    e.preventDefault();

    const nextButton = listRef.current
      ?.querySelectorAll("button")
      .item(nextIndex);
    if (nextButton instanceof HTMLButtonElement) {
      nextButton.focus();
    }
  };

  return (
    <ul ref={listRef} className="space-y-0.5">
      {options.map((option, index) => {
        const isSelected = value !== null && option.value === value;
        return (
          <li key={option.value}>
            <button
              type="button"
              onClick={() => onSelect(option.value)}
              onKeyDown={(e) => handleKeyDown(e, index)}
              className={cx(
                "flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-800/80",
                isSelected && "font-medium text-blue-600 dark:text-blue-400",
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                {option.icon && (
                  <span
                    className="grid shrink-0 place-items-center [&_svg]:size-4"
                    aria-hidden="true"
                  >
                    {option.icon}
                  </span>
                )}
                <span className="truncate">{option.label}</span>
                {option.badge && (
                  <span className="shrink-0 text-xs font-normal text-slate-500 dark:text-slate-400">
                    {option.badge}
                  </span>
                )}
              </span>
              {isSelected && (
                <svg
                  className="size-4 shrink-0"
                  viewBox="0 0 20 20"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="m5 10.5 3.2 3.2L15 7"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function DateRangeFields({
  from,
  to,
  onFromChange,
  onToChange,
  isInvalid,
}: {
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  isInvalid: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-2">
      <Input
        size="sm"
        type="date"
        label="From"
        value={from}
        max={to || undefined}
        onChange={(e) => onFromChange(e.target.value)}
      />
      <Input
        size="sm"
        type="date"
        label="To"
        value={to}
        min={from || undefined}
        onChange={(e) => onToChange(e.target.value)}
        error={isInvalid ? "End date must be on or after start" : undefined}
      />
    </div>
  );
}

export function DesktopDateMenuBody({
  filters,
  onSelectPreset,
  onApplyCustomRange,
  onClear,
  onClose,
}: {
  filters: ActivityFiltersState;
  onSelectPreset: (preset: Exclude<DatePreset, "custom">) => void;
  onApplyCustomRange: (dateFrom: string, dateTo: string) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const [draftFrom, setDraftFrom] = useState(filters.dateFrom);
  const [draftTo, setDraftTo] = useState(filters.dateTo);

  const isInvalid = draftFrom !== "" && draftTo !== "" && draftFrom > draftTo;
  const isUnchanged =
    draftFrom === filters.dateFrom && draftTo === filters.dateTo;
  const canApply =
    (draftFrom !== "" || draftTo !== "") && !isInvalid && !isUnchanged;
  const presets = DATE_PRESET_OPTIONS.filter(
    (opt): opt is { value: Exclude<DatePreset, "custom">; label: string } =>
      opt.value !== "custom",
  );

  return (
    <div className="space-y-2.5 p-1">
      <OptionList
        options={presets}
        value={filters.datePreset === "custom" ? null : filters.datePreset}
        onSelect={(preset) => {
          onSelectPreset(preset);
          onClose();
        }}
      />

      <div className="border-t border-slate-200/80 pt-2.5 space-y-2 dark:border-slate-800">
        <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
          Custom range
        </p>
        <DateRangeFields
          from={draftFrom}
          to={draftTo}
          onFromChange={setDraftFrom}
          onToChange={setDraftTo}
          isInvalid={isInvalid}
        />
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              onClear();
              onClose();
            }}
          >
            Clear
          </Button>
          <Button
            variant="primary"
            size="xs"
            disabled={!canApply}
            onClick={() => {
              onApplyCustomRange(draftFrom, draftTo);
              onClose();
            }}
          >
            Apply
          </Button>
        </div>
      </div>
    </div>
  );
}

export function MoreFiltersMenuBody({
  filters,
  isSettlementsOnly,
  onApplyMore,
  onClose,
}: {
  filters: ActivityFiltersState;
  isSettlementsOnly: boolean;
  onApplyMore: (updates: {
    category: ExpenseCategory | "";
    datePreset: DatePreset;
    dateFrom: string;
    dateTo: string;
  }) => void;
  onClose: () => void;
}) {
  const [draftCategory, setDraftCategory] = useState<ExpenseCategory | "">(
    isSettlementsOnly ? "" : filters.category,
  );
  const [draftPreset, setDraftPreset] = useState<DatePreset>(
    filters.datePreset,
  );
  const [draftFrom, setDraftFrom] = useState(filters.dateFrom);
  const [draftTo, setDraftTo] = useState(filters.dateTo);

  const isInvalid = draftFrom !== "" && draftTo !== "" && draftFrom > draftTo;
  const hasDraftDate =
    (draftPreset !== "all" && draftPreset !== "custom") ||
    draftFrom !== "" ||
    draftTo !== "";
  const hasAnyDraft = draftCategory !== "" || hasDraftDate;

  const handlePresetClick = (preset: DatePreset) => {
    setDraftPreset(preset);
    if (preset !== "custom") {
      const range = getDateRangeForPreset(preset);
      setDraftFrom(range.dateFrom);
      setDraftTo(range.dateTo);
    }
  };

  return (
    <div className="space-y-5">
      <fieldset className="space-y-2" disabled={isSettlementsOnly}>
        <div className="flex items-center justify-between gap-2">
          <legend className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Category
          </legend>
          {isSettlementsOnly && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Expenses only
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "" as const, label: "All", icon: null },
            ...CATEGORY_LIST,
          ].map((cat) => {
            const isSelected = draftCategory === cat.id;
            return (
              <button
                key={cat.id || "all"}
                type="button"
                aria-pressed={isSelected}
                onClick={() =>
                  setDraftCategory(isSelected && cat.id !== "" ? "" : cat.id)
                }
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
                  isSelected
                    ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900"
                    : "border-slate-300/80 bg-white text-slate-700 dark:border-slate-700/80 dark:bg-slate-950/60 dark:text-slate-300",
                )}
              >
                {cat.icon && <span aria-hidden="true">{cat.icon}</span>}
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="space-y-2.5">
        <legend className="text-xs font-medium text-slate-700 dark:text-slate-300">
          Date range
        </legend>
        <div className="flex flex-wrap gap-1.5">
          {DATE_PRESET_OPTIONS.map((preset) => {
            const isSelected = draftPreset === preset.value;
            return (
              <button
                key={preset.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handlePresetClick(preset.value)}
                className={cx(
                  "rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  isSelected
                    ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900"
                    : "border-slate-300/80 bg-white text-slate-700 dark:border-slate-700/80 dark:bg-slate-950/60 dark:text-slate-300",
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {draftPreset === "custom" && (
          <DateRangeFields
            from={draftFrom}
            to={draftTo}
            onFromChange={setDraftFrom}
            onToChange={setDraftTo}
            isInvalid={isInvalid}
          />
        )}
      </fieldset>

      <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
        <Button
          variant="ghost"
          size="sm"
          disabled={!hasAnyDraft}
          onClick={() => {
            setDraftCategory("");
            setDraftPreset("all");
            setDraftFrom("");
            setDraftTo("");
          }}
        >
          Reset
        </Button>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={isInvalid}
            onClick={() => {
              const resolvedPreset: DatePreset =
                draftPreset === "custom" && draftFrom === "" && draftTo === ""
                  ? "all"
                  : draftPreset;
              onApplyMore({
                category: isSettlementsOnly ? "" : draftCategory,
                datePreset: resolvedPreset,
                dateFrom: draftFrom,
                dateTo: draftTo,
              });
              onClose();
            }}
          >
            Apply
          </Button>
        </div>
      </div>
    </div>
  );
}
