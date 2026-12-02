import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type SubmitEvent,
} from "react";
import type { Expense, ExpenseCategory, Group, SplitType } from "../../types";
import { useLedgerStore } from "../../store/useLedgerStore";
import { useActiveGroup } from "../../store/selectors";
import { Dropdown, type DropdownOption } from "../../ui/Dropdown";
import { Avatar } from "../../ui/Avatar";
import { Input } from "../../ui/Input";
import { Button } from "../../ui/Button";
import {
  CATEGORIES,
  CATEGORY_LIST,
  inferExpenseCategory,
} from "../../utils/categories";
import { calculateSplits } from "../../utils/calculations";
import {
  formatCurrency,
  getInitialDateValue,
  localDateInputToIso,
} from "../../utils/formatters";
import {
  cx,
  fromBasisPoints,
  fromCents,
  parseCurrencyCents,
  parseDecimalDraft,
  sanitizeDecimalInput,
  toBasisPoints,
} from "../../utils/helpers";
import { Dialog } from "../../ui/Dialog";

const SPLIT_MODES: readonly { value: SplitType; label: string }[] = [
  { value: "equal", label: "Equal" },
  { value: "exact", label: "Exact" },
  { value: "shares", label: "Shares" },
  { value: "percentages", label: "%" },
];

const CATEGORY_OPTIONS: readonly DropdownOption<ExpenseCategory>[] =
  CATEGORY_LIST.map((cat) => ({
    value: cat.id,
    label: cat.label,
    icon: cat.icon,
  }));

const FULL_PERCENT_BPS = toBasisPoints(100);

const SUMMARY_TONES = {
  neutral: "text-slate-500 dark:text-slate-400",
  info: "text-slate-600 dark:text-slate-300",
  success: "font-medium text-emerald-600 dark:text-emerald-400",
  warning: "text-amber-600 dark:text-amber-400",
  danger: "text-rose-600 dark:text-rose-400",
} as const;

const sanitizeIntegerInput = (raw: string): string => raw.replace(/\D/g, "");

const formatEditableDecimal = (value: number): string => {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
};

const buildMemberDrafts = (
  group: Group,
  fallback: string,
  expense: Expense | undefined,
  splitType: SplitType,
  formatSplit: (split?: Expense["splits"][number]) => string,
): Record<string, string> => {
  const splitsByMember =
    expense?.splitType === splitType
      ? new Map(expense.splits.map((s) => [s.memberId, s]))
      : null;

  return Object.fromEntries(
    group.members.map((m) => [
      m.id,
      splitsByMember ? formatSplit(splitsByMember.get(m.id)) : fallback,
    ]),
  );
};

const derivePercentageDrafts = (
  group: Group,
  expense?: Expense,
): Record<string, string> => {
  const drafts: Record<string, string> = Object.fromEntries(
    group.members.map((m) => [m.id, ""]),
  );

  if (!expense || expense.splitType !== "percentages" || expense.amount <= 0) {
    return drafts;
  }

  const splitBpsMap = new Map<string, number>();
  for (const split of expense.splits) {
    const bps = Math.round(
      (split.owedAmount / expense.amount) * FULL_PERCENT_BPS,
    );
    if (bps > 0) splitBpsMap.set(split.memberId, bps);
  }

  const firstIncludedId = expense.splits.find(
    (s) => (splitBpsMap.get(s.memberId) ?? 0) > 0,
  )?.memberId;

  if (firstIncludedId) {
    const sumBps = Array.from(splitBpsMap.values()).reduce(
      (sum, bps) => sum + bps,
      0,
    );
    const delta = FULL_PERCENT_BPS - sumBps;
    if (delta !== 0) {
      splitBpsMap.set(
        firstIncludedId,
        Math.max(0, (splitBpsMap.get(firstIncludedId) ?? 0) + delta),
      );
    }
  }

  for (const [memberId, bps] of splitBpsMap.entries()) {
    drafts[memberId] = formatEditableDecimal(fromBasisPoints(bps));
  }

  return drafts;
};

interface SplitSummaryInput {
  splitType: SplitType;
  amountCents: number;
  includedCount: number;
  exactDiffCents: number;
  totalShares: number;
  pctDiffBps: number;
}

interface SplitSummary {
  text: string;
  tone: keyof typeof SUMMARY_TONES;
  mono?: boolean;
}

const formatAllocationDelta = (
  diff: number,
  formatAbs: (absDiff: number) => string,
): SplitSummary =>
  diff > 0
    ? { text: `${formatAbs(diff)} remaining`, tone: "warning", mono: true }
    : {
        text: `Over by ${formatAbs(Math.abs(diff))}`,
        tone: "danger",
        mono: true,
      };

const getSplitSummary = ({
  splitType,
  amountCents,
  includedCount,
  exactDiffCents,
  totalShares,
  pctDiffBps,
}: SplitSummaryInput): SplitSummary => {
  if (splitType === "equal") {
    if (includedCount === 0) {
      return { text: "0 participants selected", tone: "danger" };
    }
    if (amountCents <= 0) {
      return { text: `${includedCount} selected`, tone: "neutral" };
    }
    const perPerson = fromCents(amountCents) / includedCount;
    return {
      text: `~${formatCurrency(perPerson)} / person`,
      tone: "info",
      mono: true,
    };
  }

  if (splitType === "exact") {
    if (amountCents <= 0) {
      return { text: "Enter total amount", tone: "neutral" };
    }
    if (exactDiffCents === 0) {
      return { text: "Matches total", tone: "success" };
    }
    return formatAllocationDelta(exactDiffCents, (cents) =>
      formatCurrency(fromCents(cents)),
    );
  }

  if (splitType === "shares") {
    if (totalShares <= 0) {
      return { text: "0 total shares", tone: "danger" };
    }
    const unitLabel = totalShares === 1 ? "share" : "shares";
    const perShare =
      amountCents > 0
        ? ` · ${formatCurrency(fromCents(amountCents) / totalShares)} / share`
        : "";
    return {
      text: `${totalShares} ${unitLabel}${perShare}`,
      tone: "info",
      mono: true,
    };
  }

  // percentages
  if (pctDiffBps === 0) {
    return { text: "100% allocated", tone: "success" };
  }
  return formatAllocationDelta(
    pctDiffBps,
    (bps) => `${formatEditableDecimal(fromBasisPoints(bps))}%`,
  );
};

interface FormErrors {
  description?: string;
  amount?: string;
  date?: string;
  splits?: string;
}

interface ExpenseFormProps {
  formId: string;
  group: Group;
  currentUserId: string;
  initialExpense?: Expense;
  onSave: (payload: Omit<Expense, "id">) => void;
}

function ExpenseForm({
  formId,
  group,
  currentUserId,
  initialExpense,
  onSave,
}: ExpenseFormProps) {
  const defaultPayerId =
    initialExpense?.paidBy ??
    (group.members.some((m) => m.id === currentUserId)
      ? currentUserId
      : (group.members[0]?.id ?? ""));

  const [description, setDescription] = useState(
    initialExpense?.description ?? "",
  );
  const [category, setCategory] = useState<ExpenseCategory>(
    initialExpense?.category ?? "other",
  );
  const [isCategoryManual, setIsCategoryManual] = useState(
    Boolean(initialExpense),
  );
  const [amountDraft, setAmountDraft] = useState(
    initialExpense ? initialExpense.amount.toFixed(2) : "",
  );
  const [date, setDate] = useState(() =>
    getInitialDateValue(initialExpense?.date),
  );
  const [paidBy, setPaidBy] = useState(defaultPayerId);
  const [splitType, setSplitType] = useState<SplitType>(
    initialExpense?.splitType ?? "equal",
  );

  const [includedMemberIds, setIncludedMemberIds] = useState<string[]>(() =>
    initialExpense && initialExpense.splitType === "equal"
      ? initialExpense.splits.map((s) => s.memberId)
      : group.members.map((m) => m.id),
  );

  const [exactDrafts, setExactDrafts] = useState<Record<string, string>>(() =>
    buildMemberDrafts(group, "", initialExpense, "exact", (split) =>
      split ? split.owedAmount.toFixed(2) : "",
    ),
  );

  const [shareDrafts, setShareDrafts] = useState<Record<string, string>>(() =>
    buildMemberDrafts(group, "1", initialExpense, "shares", (split) =>
      String(split?.shareUnits ?? 0),
    ),
  );

  const [percentageDrafts, setPercentageDrafts] = useState<
    Record<string, string>
  >(() => derivePercentageDrafts(group, initialExpense));

  const [errors, setErrors] = useState<FormErrors>({});

  const descriptionRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const splitGroupRef = useRef<HTMLDivElement>(null);

  const payerOptions: DropdownOption[] = group.members.map((member) => ({
    value: member.id,
    label: member.name,
    badge: member.id === currentUserId ? "(You)" : undefined,
    icon: <Avatar name={member.name} seed={member.id} size="sm" />,
  }));

  const amountCents = parseCurrencyCents(amountDraft);
  const totalAmount = fromCents(amountCents);

  const exactAmountsMap: Record<string, number> = Object.fromEntries(
    group.members.map((m) => [
      m.id,
      fromCents(parseCurrencyCents(exactDrafts[m.id])),
    ]),
  );

  const shareUnitsMap: Record<string, number> = Object.fromEntries(
    group.members.map((m) => {
      const parsed = Number.parseInt(shareDrafts[m.id], 10);
      return [m.id, Number.isFinite(parsed) ? parsed : 0];
    }),
  );

  const percentagesMap: Record<string, number> = Object.fromEntries(
    group.members.map((m) => [m.id, parseDecimalDraft(percentageDrafts[m.id])]),
  );

  const previewSplits = calculateSplits({
    amount: totalAmount,
    splitType,
    members: group.members,
    includedMemberIds,
    exactAmounts: exactAmountsMap,
    shareUnits: shareUnitsMap,
    percentages: percentagesMap,
  });

  const previewOwedByMember = new Map(
    previewSplits.map((s) => [s.memberId, s.owedAmount]),
  );

  const exactSumCents = group.members.reduce(
    (sum, m) => sum + parseCurrencyCents(exactDrafts[m.id]),
    0,
  );
  const exactDiffCents = amountCents - exactSumCents;

  const totalShares = group.members.reduce(
    (sum, m) => sum + shareUnitsMap[m.id],
    0,
  );

  const totalPctBps = group.members.reduce(
    (sum, m) => sum + toBasisPoints(percentagesMap[m.id]),
    0,
  );
  const pctDiffBps = FULL_PERCENT_BPS - totalPctBps;

  const splitSummary = getSplitSummary({
    splitType,
    amountCents,
    includedCount: includedMemberIds.length,
    exactDiffCents,
    totalShares,
    pctDiffBps,
  });

  const clearError = (field: keyof FormErrors) => {
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const handleDescriptionChange = (nextValue: string) => {
    setDescription(nextValue);
    clearError("description");
    if (!isCategoryManual) {
      setCategory(inferExpenseCategory(nextValue));
    }
  };

  const handleManualCategoryChange = (nextCategory: ExpenseCategory) => {
    setCategory(nextCategory);
    setIsCategoryManual(true);
  };

  const toggleEqualMember = (memberId: string) => {
    clearError("splits");
    setIncludedMemberIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId],
    );
  };

  const stepMemberShare = (memberId: string, delta: number) => {
    clearError("splits");
    const current = shareUnitsMap[memberId];
    const next = Math.max(0, current + delta);
    setShareDrafts((prev) => ({ ...prev, [memberId]: String(next) }));
  };

  const handleSplitTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const offset = e.key === "ArrowRight" ? 1 : -1;
    const nextIndex =
      (index + offset + SPLIT_MODES.length) % SPLIT_MODES.length;
    setSplitType(SPLIT_MODES[nextIndex].value);
    clearError("splits");

    const nextButton = splitGroupRef.current?.children.item(nextIndex);
    if (nextButton instanceof HTMLButtonElement) {
      nextButton.focus();
    }
  };

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const nextErrors: FormErrors = {};

    if (!description.trim()) {
      nextErrors.description = "Enter an expense description";
    }

    if (amountCents <= 0) {
      nextErrors.amount = "Enter an amount greater than $0.00";
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      nextErrors.date = "Choose a valid date";
    }

    if (splitType === "equal" && includedMemberIds.length === 0) {
      nextErrors.splits = "Select at least one person to split with";
    } else if (
      splitType === "exact" &&
      amountCents > 0 &&
      exactDiffCents !== 0
    ) {
      nextErrors.splits =
        exactDiffCents > 0
          ? `Assign the remaining ${formatCurrency(fromCents(exactDiffCents))}`
          : `Reduce split amounts by ${formatCurrency(fromCents(Math.abs(exactDiffCents)))}`;
    } else if (splitType === "shares" && totalShares <= 0) {
      nextErrors.splits = "Assign at least one share";
    } else if (splitType === "percentages" && pctDiffBps !== 0) {
      nextErrors.splits =
        pctDiffBps > 0
          ? `Assign the remaining ${formatEditableDecimal(fromBasisPoints(pctDiffBps))}%`
          : `Reduce percentages by ${formatEditableDecimal(fromBasisPoints(Math.abs(pctDiffBps)))}%`;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      if (nextErrors.description) {
        descriptionRef.current?.focus();
      } else if (nextErrors.amount) {
        amountRef.current?.focus();
      } else if (nextErrors.date) {
        dateRef.current?.focus();
      }
      return;
    }

    const splits = calculateSplits({
      amount: totalAmount,
      splitType,
      members: group.members,
      includedMemberIds,
      exactAmounts: exactAmountsMap,
      shareUnits: shareUnitsMap,
      percentages: percentagesMap,
    });

    onSave({
      description: description.trim(),
      amount: totalAmount,
      paidBy,
      date: localDateInputToIso(date, initialExpense?.date),
      category,
      splitType,
      splits,
    });
  };

  return (
    <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
      <Input
        ref={descriptionRef}
        label="Description"
        placeholder="e.g., Izakaya dinner in Dotonbori"
        value={description}
        onChange={(e) => handleDescriptionChange(e.target.value)}
        error={errors.description}
        autoFocus
        leading={
          <Dropdown
            options={CATEGORY_OPTIONS}
            value={category}
            onChange={handleManualCategoryChange}
            ariaLabel={`Category: ${CATEGORIES[category].label}`}
            menuMinWidth={210}
            className="flex self-stretch"
            triggerClassName="flex items-center gap-1 rounded-l-lg border-r border-slate-200 px-2.5 text-slate-700 hover:bg-slate-100 focus-visible:bg-slate-100 dark:border-slate-700/80 dark:text-slate-200 dark:hover:bg-slate-800/70 dark:focus-visible:bg-slate-800/70"
            renderTriggerContent={(selected, isOpen) => (
              <>
                <span
                  className="grid place-items-center [&_svg]:size-4"
                  aria-hidden="true"
                >
                  {selected?.icon ?? CATEGORIES.other.icon}
                </span>
                <svg
                  className={cx(
                    "size-3.5 text-slate-400 transition-transform duration-150",
                    isOpen && "rotate-180",
                  )}
                  viewBox="0 0 20 20"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="m6 8 4 4 4-4"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </>
            )}
          />
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input
          ref={amountRef}
          label="Amount"
          type="text"
          inputMode="decimal"
          placeholder="0.00"
          value={amountDraft}
          onChange={(e) => {
            setAmountDraft(sanitizeDecimalInput(e.target.value));
            clearError("amount");
            clearError("splits");
          }}
          error={errors.amount}
          inputClassName="font-mono font-medium"
          leading={
            <span className="select-none pl-3 font-mono text-sm text-slate-400 dark:text-slate-500">
              $
            </span>
          }
        />

        <Input
          ref={dateRef}
          label="Date"
          type="date"
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            clearError("date");
          }}
          error={errors.date}
          inputClassName="font-mono"
        />
      </div>

      <Dropdown
        label="Paid by"
        options={payerOptions}
        value={paidBy}
        onChange={setPaidBy}
      />

      {/* Split allocation */}
      <fieldset className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <legend className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Split
          </legend>
          <span
            className={cx(
              "text-xs",
              splitSummary.mono && "font-mono",
              SUMMARY_TONES[splitSummary.tone],
            )}
          >
            {splitSummary.text}
          </span>
        </div>

        <div
          ref={splitGroupRef}
          role="radiogroup"
          aria-label="Split method"
          className="p-1 grid grid-cols-4 gap-1 rounded-xl border border-slate-200 bg-slate-100/80 dark:border-slate-800 dark:bg-slate-950/60"
        >
          {SPLIT_MODES.map((mode, index) => {
            const isSelected = splitType === mode.value;
            return (
              <button
                key={mode.value}
                type="button"
                role="radio"
                aria-checked={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => {
                  setSplitType(mode.value);
                  clearError("splits");
                }}
                onKeyDown={(e) => handleSplitTabKeyDown(e, index)}
                className={cx(
                  "rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  isSelected
                    ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100 dark:shadow-none"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200",
                )}
              >
                {mode.label}
              </button>
            );
          })}
        </div>

        <ul className="divide-y divide-slate-200/80 overflow-hidden rounded-xl border border-slate-200 bg-white/80 dark:divide-slate-800/80 dark:border-slate-800 dark:bg-slate-950/40">
          {group.members.map((member) => {
            const isYou = member.id === currentUserId;
            const previewOwed = previewOwedByMember.get(member.id) ?? 0;

            if (splitType === "equal") {
              const isChecked = includedMemberIds.includes(member.id);
              return (
                <li key={member.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isChecked}
                    onClick={() => toggleEqualMember(member.id)}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-slate-100/80 dark:hover:bg-slate-800/40 cursor-pointer"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={cx(
                          "grid size-4.5 shrink-0 place-items-center rounded border transition-colors",
                          isChecked
                            ? "border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500"
                            : "border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900",
                        )}
                        aria-hidden="true"
                      >
                        {isChecked && (
                          <svg
                            className="size-3"
                            viewBox="0 0 16 16"
                            fill="none"
                          >
                            <path
                              d="m3.5 8.5 3 3 6-6"
                              stroke="currentColor"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        )}
                      </span>
                      <Avatar name={member.name} seed={member.id} size="sm" />
                      <span className="truncate text-sm text-slate-800 dark:text-slate-200">
                        {member.name}
                        {isYou && (
                          <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">
                            (You)
                          </span>
                        )}
                      </span>
                    </span>

                    <span
                      className={cx(
                        "shrink-0 font-mono text-xs font-medium",
                        isChecked
                          ? "text-slate-700 dark:text-slate-200"
                          : "text-slate-400 dark:text-slate-600",
                      )}
                    >
                      {formatCurrency(previewOwed)}
                    </span>
                  </button>
                </li>
              );
            }

            if (splitType === "exact") {
              return (
                <li
                  key={member.id}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={member.name} seed={member.id} size="sm" />
                    <span className="truncate text-sm text-slate-800 dark:text-slate-200">
                      {member.name}
                      {isYou && (
                        <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">
                          (You)
                        </span>
                      )}
                    </span>
                  </div>

                  <Input
                    size="sm"
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    aria-label={`Exact amount for ${member.name}`}
                    value={exactDrafts[member.id] ?? ""}
                    onChange={(e) => {
                      const next = sanitizeDecimalInput(e.target.value);
                      setExactDrafts((prev) => ({
                        ...prev,
                        [member.id]: next,
                      }));
                      clearError("splits");
                    }}
                    className="w-28 shrink-0"
                    inputClassName="text-right font-mono"
                    leading={
                      <span className="select-none pl-2.5 font-mono text-xs text-slate-400 dark:text-slate-500">
                        $
                      </span>
                    }
                  />
                </li>
              );
            }

            if (splitType === "shares") {
              const currentShares = shareUnitsMap[member.id] ?? 0;
              return (
                <li
                  key={member.id}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={member.name} seed={member.id} size="sm" />

                    <div className="min-w-0">
                      <p className="truncate text-sm text-slate-800 dark:text-slate-200">
                        {member.name}
                        {isYou && (
                          <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">
                            (You)
                          </span>
                        )}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {formatCurrency(previewOwed)}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="outline"
                      size="icon-sm"
                      disabled={currentShares <= 0}
                      aria-label={`Decrease shares for ${member.name}`}
                      onClick={() => stepMemberShare(member.id, -1)}
                    >
                      -
                    </Button>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      aria-label={`Shares for ${member.name}`}
                      value={shareDrafts[member.id] ?? "0"}
                      onChange={(e) => {
                        const next = sanitizeIntegerInput(e.target.value);
                        setShareDrafts((prev) => ({
                          ...prev,
                          [member.id]: next,
                        }));
                        clearError("splits");
                      }}
                      onBlur={() => {
                        if (!(shareDrafts[member.id] ?? "")) {
                          setShareDrafts((prev) => ({
                            ...prev,
                            [member.id]: "0",
                          }));
                        }
                      }}
                      className="min-h-8.5 w-11 rounded-lg border border-slate-300/90 bg-white py-1.5 text-center font-mono text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700/80 dark:bg-slate-950/60 dark:text-slate-100 dark:focus:border-blue-400"
                    />
                    <Button
                      variant="outline"
                      size="icon-sm"
                      aria-label={`Increase shares for ${member.name}`}
                      onClick={() => stepMemberShare(member.id, 1)}
                    >
                      +
                    </Button>
                  </div>
                </li>
              );
            }

            // percentages
            return (
              <li
                key={member.id}
                className="flex items-center justify-between gap-3 px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar name={member.name} seed={member.id} size="sm" />

                  <div className="min-w-0">
                    <p className="truncate text-sm text-slate-800 dark:text-slate-200">
                      {member.name}
                      {isYou && (
                        <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">
                          (You)
                        </span>
                      )}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {formatCurrency(previewOwed)}
                    </p>
                  </div>
                </div>

                <Input
                  size="sm"
                  type="text"
                  inputMode="decimal"
                  placeholder="0"
                  aria-label={`Percentage for ${member.name}`}
                  value={percentageDrafts[member.id] ?? ""}
                  onChange={(e) => {
                    const next = sanitizeDecimalInput(e.target.value);
                    setPercentageDrafts((prev) => ({
                      ...prev,
                      [member.id]: next,
                    }));
                    clearError("splits");
                  }}
                  className="w-24 shrink-0"
                  inputClassName="text-right font-mono"
                  trailing={
                    <span className="select-none pr-2.5 font-mono text-xs text-slate-400 dark:text-slate-500">
                      %
                    </span>
                  }
                />
              </li>
            );
          })}
        </ul>

        {errors.splits && (
          <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
            {errors.splits}
          </p>
        )}
      </fieldset>
    </form>
  );
}

export function AddExpenseModal() {
  const activeGroup = useActiveGroup();
  const currentUserId = useLedgerStore((state) => state.currentUserId);
  const activeModal = useLedgerStore((state) => state.activeModal);
  const closeModal = useLedgerStore((state) => state.closeModal);
  const addExpense = useLedgerStore((state) => state.addExpense);
  const updateExpense = useLedgerStore((state) => state.updateExpense);

  const formId = useId();
  const isOpen = activeModal?.type === "add-expense";
  const expenseId = isOpen ? activeModal.expenseId : undefined;

  const editingExpense =
    expenseId && activeGroup
      ? activeGroup.expenses.find((e) => e.id === expenseId)
      : undefined;

  const handleSave = (payload: Omit<Expense, "id">) => {
    if (!activeGroup) return;

    if (editingExpense) {
      updateExpense(activeGroup.id, editingExpense.id, payload);
    } else {
      addExpense(activeGroup.id, payload);
    }
    closeModal();
  };

  return (
    <Dialog
      isOpen={Boolean(isOpen && activeGroup)}
      onClose={closeModal}
      title={editingExpense ? "Edit expense" : "Add expense"}
      description={activeGroup?.name}
      size="md"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={closeModal}>
            Cancel
          </Button>
          <Button type="submit" form={formId} size="sm">
            {editingExpense ? "Save changes" : "Add expense"}
          </Button>
        </>
      }
    >
      {activeGroup && (
        <ExpenseForm
          key={editingExpense?.id ?? "new"}
          formId={formId}
          group={activeGroup}
          currentUserId={currentUserId}
          initialExpense={editingExpense}
          onSave={handleSave}
        />
      )}
    </Dialog>
  );
}
