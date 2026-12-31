import { useId, useRef, useState, type SubmitEvent } from "react";
import type { DebtTransaction, Group, Settlement } from "../../types";
import { useLedgerStore } from "../../store/useLedgerStore";
import { useActiveGroup } from "../groups/useGroups";
import { useUpsertSettlement } from "./useUpsertSettlement";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Dropdown } from "../../ui/Dropdown";
import { Input } from "../../ui/Input";
import { getGroupNetBalances, simplifyDebts } from "../../utils/calculations";
import {
  buildMemberOptions,
  getCurrentUserId,
  getReferencedFormerMembers,
} from "../../utils/members";
import { STATUS_TONES, type StatusTone } from "../../utils/statusStyles";
import {
  formatCurrency,
  getInitialDateValue,
  isValidDateInput,
  localDateInputToIso,
} from "../../utils/formatters";
import {
  cx,
  fromCents,
  getErrorMessage,
  parseCurrencyCents,
  sanitizeDecimalInput,
  toCents,
} from "../../utils/helpers";

interface PrefillSettlement {
  payerId: string;
  receiverId: string;
  amount: number;
}

interface FormErrors {
  members?: string;
  amount?: string;
  date?: string;
}

interface StatusMessage {
  text: string;
  tone: Exclude<StatusTone, "danger">;
}

const prioritizeDebts = (
  debts: readonly DebtTransaction[],
  currentUserId: string,
): DebtTransaction[] => {
  const rank = (tx: DebtTransaction) => {
    if (tx.payerId === currentUserId) return 0;
    if (tx.receiverId === currentUserId) return 1;
    return 2;
  };
  return [...debts].sort((a, b) => rank(a) - rank(b));
};

const formatMemberBalanceDescription = (balanceCents: number): string => {
  if (balanceCents < 0) {
    return `owes ${formatCurrency(fromCents(balanceCents))}`;
  }
  if (balanceCents > 0) {
    return `is owed ${formatCurrency(fromCents(balanceCents))}`;
  }
  return "settled";
};

const getSettlementStatus = ({
  payerName,
  receiverName,
  payerNetCents,
  receiverNetCents,
  amountCents,
}: {
  payerName: string;
  receiverName: string;
  payerNetCents: number;
  receiverNetCents: number;
  amountCents: number;
}): StatusMessage | null => {
  if (!payerName || !receiverName) return null;

  let directionIssue = "";
  if (payerNetCents >= 0 && receiverNetCents <= 0) {
    directionIssue = "Neither member owes in this direction";
  } else if (payerNetCents >= 0) {
    directionIssue = `${payerName} doesn't owe in this group`;
  } else if (receiverNetCents <= 0) {
    directionIssue = `${receiverName} isn't owed in this group`;
  }

  if (directionIssue) {
    if (amountCents > 0) directionIssue += " — recording will shift balances";
    return {
      text: `${directionIssue}.`,
      tone: "warning",
    };
  }

  if (amountCents <= 0) {
    return {
      text: `${payerName} owes ${formatCurrency(fromCents(payerNetCents))} · ${receiverName} is owed ${formatCurrency(fromCents(receiverNetCents))}`,
      tone: "neutral",
    };
  }

  const projectedPayerCents = payerNetCents + amountCents;
  const projectedReceiverCents = receiverNetCents - amountCents;
  const exceedsPayer = projectedPayerCents > 0;
  const exceedsReceiver = projectedReceiverCents < 0;

  if (exceedsPayer || exceedsReceiver) {
    let text: string;
    if (exceedsPayer && exceedsReceiver) {
      text = `Exceeds ${payerName}'s debt by ${formatCurrency(fromCents(projectedPayerCents))} and ${receiverName}'s credit by ${formatCurrency(fromCents(projectedReceiverCents))}.`;
    } else if (exceedsPayer) {
      text = `Exceeds ${payerName}'s ${formatCurrency(fromCents(payerNetCents))} balance by ${formatCurrency(fromCents(projectedPayerCents))} — will shift balances.`;
    } else {
      text = `Exceeds what ${receiverName} is owed (${formatCurrency(fromCents(receiverNetCents))}) by ${formatCurrency(fromCents(projectedReceiverCents))}.`;
    }
    return { text, tone: "warning" };
  }

  if (projectedPayerCents === 0 || projectedReceiverCents === 0) {
    let text: string;
    if (projectedPayerCents === 0 && projectedReceiverCents === 0) {
      text = `Settles both ${payerName} and ${receiverName} in full.`;
    } else if (projectedPayerCents === 0) {
      text = `Settles ${payerName}'s balance in full (${receiverName} still owed ${formatCurrency(fromCents(projectedReceiverCents))}).`;
    } else {
      text = `Settles what ${receiverName} is owed in full (${payerName} will still owe ${formatCurrency(fromCents(projectedPayerCents))}).`;
    }
    return { text, tone: "success" };
  }

  return {
    text: `${payerName} will still owe ${formatCurrency(fromCents(projectedPayerCents))} after this payment.`,
    tone: "info",
  };
};

interface SettleUpFormProps {
  formId: string;
  group: Group;
  currentUserId: string;
  initialSettlement?: Settlement;
  prefill?: PrefillSettlement;
  onSave: (payload: Omit<Settlement, "id">) => void;
}

function SettleUpForm({
  formId,
  group,
  currentUserId,
  initialSettlement,
  prefill,
  onSave,
}: SettleUpFormProps) {
  const referencedFormer = initialSettlement
    ? getReferencedFormerMembers(
        group,
        new Set([initialSettlement.payerId, initialSettlement.receiverId]),
      )
    : [];
  const formerMemberIds = new Set(referencedFormer.map((m) => m.id));

  const effectiveGroup: Group = initialSettlement
    ? {
        ...group,
        members:
          referencedFormer.length > 0
            ? [...group.members, ...referencedFormer]
            : group.members,
        settlements: group.settlements.filter(
          (s) => s.id !== initialSettlement.id,
        ),
      }
    : group;

  const netBalances = getGroupNetBalances(effectiveGroup);
  const prioritizedDebts = prioritizeDebts(
    simplifyDebts(effectiveGroup),
    currentUserId,
  );
  const defaultDebt =
    !initialSettlement && !prefill ? prioritizedDebts[0] : undefined;

  const fallbackPayerId = group.members.some((m) => m.id === currentUserId)
    ? currentUserId
    : (effectiveGroup.members[0]?.id ?? "");
  const fallbackReceiverId =
    effectiveGroup.members.find((m) => m.id !== fallbackPayerId)?.id ??
    fallbackPayerId;

  const [payerId, setPayerId] = useState(
    initialSettlement?.payerId ??
      prefill?.payerId ??
      defaultDebt?.payerId ??
      fallbackPayerId,
  );
  const [receiverId, setReceiverId] = useState(
    initialSettlement?.receiverId ??
      prefill?.receiverId ??
      defaultDebt?.receiverId ??
      fallbackReceiverId,
  );

  const initialAmountValue =
    initialSettlement?.amount ?? prefill?.amount ?? defaultDebt?.amount;
  const [amountDraft, setAmountDraft] = useState(
    initialAmountValue && initialAmountValue > 0
      ? initialAmountValue.toFixed(2)
      : "",
  );
  const [isAmountManual, setIsAmountManual] = useState(
    Boolean(initialSettlement),
  );
  const [date, setDate] = useState(() =>
    getInitialDateValue(initialSettlement?.date),
  );
  const [errors, setErrors] = useState<FormErrors>({});

  const amountRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);

  const membersById = new Map(
    effectiveGroup.members.map((m) => [m.id, m.name]),
  );

  const memberOptions = buildMemberOptions({
    members: effectiveGroup.members,
    currentUserId,
    formerMemberIds,
    renderIcon: (member) => (
      <Avatar name={member.name} seed={member.id} size="sm" />
    ),
    getDescription: (member) =>
      formatMemberBalanceDescription(toCents(netBalances[member.id] ?? 0)),
  });

  const amountCents = parseCurrencyCents(amountDraft);
  const pairSuggestedDebt = prioritizedDebts.find(
    (tx) => tx.payerId === payerId && tx.receiverId === receiverId,
  );
  const showUseSuggested =
    Boolean(pairSuggestedDebt) &&
    amountCents !== toCents(pairSuggestedDebt?.amount ?? 0);
  const showQuickPickStrip =
    !initialSettlement && !prefill && prioritizedDebts.length > 0;

  const clearError = (field: keyof FormErrors) => {
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const syncAmountForPair = (nextPayerId: string, nextReceiverId: string) => {
    if (isAmountManual) return;
    const match = prioritizedDebts.find(
      (tx) => tx.payerId === nextPayerId && tx.receiverId === nextReceiverId,
    );
    setAmountDraft(match ? match.amount.toFixed(2) : "");
    clearError("amount");
  };

  const handlePayerChange = (nextPayerId: string) => {
    if (nextPayerId === payerId) return;
    const nextReceiverId = nextPayerId === receiverId ? payerId : receiverId;
    setPayerId(nextPayerId);
    setReceiverId(nextReceiverId);
    clearError("members");
    syncAmountForPair(nextPayerId, nextReceiverId);
  };

  const handleReceiverChange = (nextReceiverId: string) => {
    if (nextReceiverId === receiverId) return;
    const nextPayerId = nextReceiverId === payerId ? receiverId : payerId;
    setPayerId(nextPayerId);
    setReceiverId(nextReceiverId);
    clearError("members");
    syncAmountForPair(nextPayerId, nextReceiverId);
  };

  const handleSwap = () => {
    if (effectiveGroup.members.length < 2) return;
    const nextPayerId = receiverId;
    const nextReceiverId = payerId;
    setPayerId(nextPayerId);
    setReceiverId(nextReceiverId);
    clearError("members");
    syncAmountForPair(nextPayerId, nextReceiverId);
  };

  const handleQuickPick = (tx: DebtTransaction) => {
    setPayerId(tx.payerId);
    setReceiverId(tx.receiverId);
    setAmountDraft(tx.amount.toFixed(2));
    setIsAmountManual(false);
    setErrors({});
  };

  const handleUseSuggested = () => {
    if (!pairSuggestedDebt) return;
    setAmountDraft(pairSuggestedDebt.amount.toFixed(2));
    setIsAmountManual(false);
    clearError("amount");
  };

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const nextErrors: FormErrors = {};

    if (!payerId || !receiverId || payerId === receiverId) {
      nextErrors.members = "Choose two different group members";
    }

    if (amountCents <= 0) {
      nextErrors.amount = "Enter an amount greater than $0.00";
    }

    if (!isValidDateInput(date)) {
      nextErrors.date = "Choose a valid date";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      if (nextErrors.amount) {
        amountRef.current?.focus();
      } else if (nextErrors.date) {
        dateRef.current?.focus();
      }
      return;
    }

    onSave({
      payerId,
      receiverId,
      amount: fromCents(amountCents),
      date: localDateInputToIso(date, initialSettlement?.date),
    });
  };

  const statusMessage = getSettlementStatus({
    payerName: membersById.get(payerId) ?? "",
    receiverName: membersById.get(receiverId) ?? "",
    payerNetCents: toCents(netBalances[payerId] ?? 0),
    receiverNetCents: toCents(netBalances[receiverId] ?? 0),
    amountCents,
  });

  return (
    <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
      {showQuickPickStrip && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Suggested payments
          </p>
          <div
            role="group"
            aria-label="Suggested payments"
            className="flex flex-wrap gap-2"
          >
            {prioritizedDebts.map((tx) => {
              const isSelected =
                tx.payerId === payerId &&
                tx.receiverId === receiverId &&
                amountCents === toCents(tx.amount);

              return (
                <button
                  key={`${tx.payerId}-${tx.receiverId}`}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleQuickPick(tx)}
                  className={cx(
                    "inline-flex max-w-full items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs transition-colors cursor-pointer",
                    isSelected
                      ? "border-blue-500 bg-blue-50/80 text-blue-700 dark:border-blue-400/70 dark:bg-blue-500/15 dark:text-blue-300"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-100/70 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800/60",
                  )}
                >
                  <Avatar name={tx.payerName} seed={tx.payerId} size="sm" />
                  <span className="truncate font-medium">{tx.payerName}</span>
                  <span className="text-slate-400" aria-hidden="true">
                    →
                  </span>
                  <Avatar
                    name={tx.receiverName}
                    seed={tx.receiverId}
                    size="sm"
                  />
                  <span className="truncate font-medium">
                    {tx.receiverName}
                  </span>
                  <span className="ml-0.5 font-mono font-semibold">
                    {formatCurrency(tx.amount)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-end">
          <Dropdown
            label="Paid by"
            options={memberOptions}
            value={payerId}
            onChange={handlePayerChange}
            disabled={effectiveGroup.members.length < 2}
          />

          <Button
            variant="secondary"
            size="icon-lg"
            onClick={handleSwap}
            disabled={effectiveGroup.members.length < 2}
            aria-label="Swap payer and receiver"
            className="justify-self-center"
          >
            <svg
              className="size-4 rotate-90 sm:rotate-0"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M7 7h11m0 0-3.5-3.5M18 7l-3.5 3.5M17 17H6m0 0 3.5-3.5M6 17l3.5 3.5"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </Button>

          <Dropdown
            label="Paid to"
            options={memberOptions}
            value={receiverId}
            onChange={handleReceiverChange}
            disabled={effectiveGroup.members.length < 2}
          />
        </div>

        {errors.members && (
          <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
            {errors.members}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Input
            ref={amountRef}
            label="Amount"
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            value={amountDraft}
            onChange={(e) => {
              setAmountDraft(sanitizeDecimalInput(e.target.value));
              setIsAmountManual(true);
              clearError("amount");
            }}
            error={errors.amount}
            inputClassName="font-mono font-medium"
            leading={
              <span className="select-none pl-3 font-mono text-sm text-slate-400 dark:text-slate-500">
                $
              </span>
            }
          />

          {showUseSuggested && pairSuggestedDebt && (
            <button
              type="button"
              onClick={handleUseSuggested}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 cursor-pointer"
            >
              Use suggested ({formatCurrency(pairSuggestedDebt.amount)})
            </button>
          )}
        </div>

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

      {statusMessage && (
        <p className={cx("text-xs", STATUS_TONES[statusMessage.tone])}>
          {statusMessage.text}
        </p>
      )}
    </form>
  );
}

export function SettleUpModal() {
  const activeGroup = useActiveGroup();
  const activeModal = useLedgerStore((state) => state.activeModal);
  const closeModal = useLedgerStore((state) => state.closeModal);
  const { mutateAsync: saveSettlement, isPending: isSaving } =
    useUpsertSettlement();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const formId = useId();
  const isOpen = activeModal?.type === "settle-up";
  const settlementId = isOpen ? activeModal.settlementId : undefined;
  const prefill = isOpen ? activeModal.prefill : undefined;

  const editingSettlement =
    settlementId && activeGroup
      ? activeGroup.settlements.find((s) => s.id === settlementId)
      : undefined;

  const handleClose = () => {
    if (isSaving) return;
    setSubmitError(null);
    closeModal();
  };

  const handleSave = async (payload: Omit<Settlement, "id">) => {
    if (!activeGroup || isSaving) return;
    setSubmitError(null);

    try {
      await saveSettlement({
        groupId: activeGroup.id,
        settlementId: editingSettlement?.id,
        settlement: payload,
      });
      handleClose();
    } catch (error) {
      setSubmitError(getErrorMessage(error, "Could not save settlement."));
    }
  };

  const formKey = editingSettlement
    ? editingSettlement.id
    : prefill
      ? `prefill-${prefill.payerId}-${prefill.receiverId}-${prefill.amount}`
      : "new";

  return (
    <Dialog
      isOpen={Boolean(isOpen && activeGroup)}
      onClose={handleClose}
      title={editingSettlement ? "Edit settlement" : "Settle up"}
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
            {editingSettlement ? "Save changes" : "Record payment"}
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
        <SettleUpForm
          key={formKey}
          formId={formId}
          group={activeGroup}
          currentUserId={getCurrentUserId(activeGroup)}
          initialSettlement={editingSettlement}
          prefill={prefill}
          onSave={handleSave}
        />
      )}
    </Dialog>
  );
}
