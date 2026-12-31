import { useId, useRef, useState, type SubmitEvent } from "react";
import type { Expense, ExpenseCategory, Group, SplitType } from "../../types";
import type { ReceiptDraft } from "../../utils/receiptScanner";
import { useLedgerStore } from "../../store/useLedgerStore";
import { useActiveGroup } from "../groups/useGroups";
import { useUpsertExpense } from "./useUpsertExpense";
import { Dropdown } from "../../ui/Dropdown";
import { Avatar } from "../../ui/Avatar";
import { Input } from "../../ui/Input";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { SplitAllocation } from "./SplitAllocation";
import { ReceiptScanner } from "./ReceiptScanner";
import {
  CATEGORIES,
  CATEGORY_OPTIONS,
  inferExpenseCategory,
} from "../../utils/categories";
import { calculateSplits } from "../../utils/calculations";
import {
  buildMemberOptions,
  getCurrentUserId,
  getReferencedFormerMembers,
} from "../../utils/members";
import {
  formatCurrency,
  formatEditableDecimal,
  getInitialDateValue,
  isValidDateInput,
  localDateInputToIso,
} from "../../utils/formatters";
import {
  cx,
  fromBasisPoints,
  fromCents,
  getErrorMessage,
  parseCurrencyCents,
  parseDecimalDraft,
  sanitizeDecimalInput,
  toBasisPoints,
} from "../../utils/helpers";

const FULL_PERCENT_BPS = toBasisPoints(100);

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
  const referencedFormer = initialExpense
    ? getReferencedFormerMembers(
        group,
        new Set([
          initialExpense.paidBy,
          ...initialExpense.splits.map((s) => s.memberId),
        ]),
      )
    : [];
  const formerMemberIds = new Set(referencedFormer.map((m) => m.id));
  const effectiveGroup: Group =
    referencedFormer.length > 0
      ? { ...group, members: [...group.members, ...referencedFormer] }
      : group;

  const defaultPayerId =
    initialExpense?.paidBy ??
    (effectiveGroup.members.some((m) => m.id === currentUserId)
      ? currentUserId
      : (effectiveGroup.members[0]?.id ?? ""));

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
      : effectiveGroup.members.map((m) => m.id),
  );

  const [exactDrafts, setExactDrafts] = useState<Record<string, string>>(() =>
    buildMemberDrafts(effectiveGroup, "", initialExpense, "exact", (split) =>
      split ? split.owedAmount.toFixed(2) : "",
    ),
  );

  const [shareDrafts, setShareDrafts] = useState<Record<string, string>>(() =>
    buildMemberDrafts(effectiveGroup, "1", initialExpense, "shares", (split) =>
      String(split?.shareUnits ?? 0),
    ),
  );

  const [percentageDrafts, setPercentageDrafts] = useState<
    Record<string, string>
  >(() => derivePercentageDrafts(effectiveGroup, initialExpense));

  const [errors, setErrors] = useState<FormErrors>({});

  const descriptionRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);

  const payerOptions = buildMemberOptions({
    members: effectiveGroup.members,
    currentUserId,
    formerMemberIds,
    renderIcon: (member) => (
      <Avatar name={member.name} seed={member.id} size="sm" />
    ),
  });

  const amountCents = parseCurrencyCents(amountDraft);
  const totalAmount = fromCents(amountCents);

  const exactAmountsMap: Record<string, number> = Object.fromEntries(
    effectiveGroup.members.map((m) => [
      m.id,
      fromCents(parseCurrencyCents(exactDrafts[m.id])),
    ]),
  );

  const shareUnitsMap: Record<string, number> = Object.fromEntries(
    effectiveGroup.members.map((m) => {
      const parsed = Number.parseInt(shareDrafts[m.id], 10);
      return [m.id, Number.isFinite(parsed) ? parsed : 0];
    }),
  );

  const percentagesMap: Record<string, number> = Object.fromEntries(
    effectiveGroup.members.map((m) => [
      m.id,
      parseDecimalDraft(percentageDrafts[m.id]),
    ]),
  );

  const previewSplits = calculateSplits({
    amount: totalAmount,
    splitType,
    members: effectiveGroup.members,
    includedMemberIds,
    exactAmounts: exactAmountsMap,
    shareUnits: shareUnitsMap,
    percentages: percentagesMap,
  });

  const previewOwedByMember = new Map(
    previewSplits.map((s) => [s.memberId, s.owedAmount]),
  );

  const exactSumCents = effectiveGroup.members.reduce(
    (sum, m) => sum + parseCurrencyCents(exactDrafts[m.id]),
    0,
  );
  const exactDiffCents = amountCents - exactSumCents;

  const totalShares = effectiveGroup.members.reduce(
    (sum, m) => sum + shareUnitsMap[m.id],
    0,
  );

  const totalPctBps = effectiveGroup.members.reduce(
    (sum, m) => sum + toBasisPoints(percentagesMap[m.id]),
    0,
  );
  const pctDiffBps = FULL_PERCENT_BPS - totalPctBps;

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

  const handleReceiptScanSuccess = (draft: ReceiptDraft) => {
    if (draft.description) {
      setDescription(draft.description);
      clearError("description");
    }

    if (draft.amount !== null && draft.amount > 0) {
      setAmountDraft(draft.amount.toFixed(2));
      clearError("amount");
      clearError("splits");
    }

    if (draft.date && isValidDateInput(draft.date)) {
      setDate(draft.date);
      clearError("date");
    }

    if (draft.category) {
      setCategory(draft.category);
      setIsCategoryManual(true);
    } else if (draft.description && !isCategoryManual) {
      setCategory(inferExpenseCategory(draft.description));
    }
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

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const nextErrors: FormErrors = {};

    if (!description.trim()) {
      nextErrors.description = "Enter an expense description";
    }

    if (amountCents <= 0) {
      nextErrors.amount = "Enter an amount greater than $0.00";
    }

    if (!isValidDateInput(date)) {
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
      members: effectiveGroup.members,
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
      {!initialExpense && (
        <ReceiptScanner onScanSuccess={handleReceiptScanSuccess} />
      )}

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

      <SplitAllocation
        members={effectiveGroup.members}
        currentUserId={currentUserId}
        splitType={splitType}
        amountCents={amountCents}
        includedMemberIds={includedMemberIds}
        formerMemberIds={formerMemberIds}
        exactDrafts={exactDrafts}
        shareDrafts={shareDrafts}
        shareUnitsMap={shareUnitsMap}
        percentageDrafts={percentageDrafts}
        previewOwedByMember={previewOwedByMember}
        exactDiffCents={exactDiffCents}
        totalShares={totalShares}
        pctDiffBps={pctDiffBps}
        error={errors.splits}
        onSplitTypeChange={(nextType) => {
          setSplitType(nextType);
          clearError("splits");
        }}
        onToggleEqualMember={toggleEqualMember}
        onExactChange={(memberId, next) => {
          setExactDrafts((prev) => ({ ...prev, [memberId]: next }));
          clearError("splits");
        }}
        onShareChange={(memberId, next) => {
          setShareDrafts((prev) => ({ ...prev, [memberId]: next }));
          clearError("splits");
        }}
        onShareStep={stepMemberShare}
        onShareBlur={(memberId) => {
          if (!(shareDrafts[memberId] ?? "")) {
            setShareDrafts((prev) => ({ ...prev, [memberId]: "0" }));
          }
        }}
        onPercentageChange={(memberId, next) => {
          setPercentageDrafts((prev) => ({ ...prev, [memberId]: next }));
          clearError("splits");
        }}
      />
    </form>
  );
}

export function AddExpenseModal() {
  const activeGroup = useActiveGroup();
  const activeModal = useLedgerStore((state) => state.activeModal);
  const closeModal = useLedgerStore((state) => state.closeModal);
  const { mutateAsync: saveExpense, isPending: isSaving } = useUpsertExpense();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const formId = useId();
  const isOpen = activeModal?.type === "add-expense";
  const expenseId = isOpen ? activeModal.expenseId : undefined;

  const editingExpense =
    expenseId && activeGroup
      ? activeGroup.expenses.find((e) => e.id === expenseId)
      : undefined;

  const handleClose = () => {
    if (isSaving) return;
    setSubmitError(null);
    closeModal();
  };

  const handleSave = async (payload: Omit<Expense, "id">) => {
    if (!activeGroup || isSaving) return;
    setSubmitError(null);

    try {
      await saveExpense({
        groupId: activeGroup.id,
        expenseId: editingExpense?.id,
        expense: payload,
      });
      handleClose();
    } catch (error) {
      setSubmitError(getErrorMessage(error, "Could not save expense."));
    }
  };

  return (
    <Dialog
      isOpen={Boolean(isOpen && activeGroup)}
      onClose={handleClose}
      title={editingExpense ? "Edit expense" : "Add expense"}
      description={activeGroup?.name}
      size="md"
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            disabled={isSaving}
            onClick={handleClose}
          >
            Cancel
          </Button>
          <Button type="submit" form={formId} size="sm" isLoading={isSaving}>
            {editingExpense ? "Save changes" : "Add expense"}
          </Button>
        </>
      }
    >
      {submitError && (
        <p
          role="alert"
          className="mb-3 rounded-lg border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {submitError}
        </p>
      )}
      {activeGroup && (
        <ExpenseForm
          key={editingExpense?.id ?? "new"}
          formId={formId}
          group={activeGroup}
          currentUserId={getCurrentUserId(activeGroup)}
          initialExpense={editingExpense}
          onSave={handleSave}
        />
      )}
    </Dialog>
  );
}
