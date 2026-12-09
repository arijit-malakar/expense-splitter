import { useRef, type KeyboardEvent, type ReactNode } from "react";
import type { Member, SplitType } from "../../types";
import { Avatar } from "../../ui/Avatar";
import { Input } from "../../ui/Input";
import { Button } from "../../ui/Button";
import { formatCurrency, formatEditableDecimal } from "../../utils/formatters";
import {
  cx,
  fromBasisPoints,
  fromCents,
  sanitizeDecimalInput,
} from "../../utils/helpers";

const SPLIT_ROW_BASE = "flex items-center justify-between gap-3 px-3";

const SPLIT_MODES: readonly { value: SplitType; label: string }[] = [
  { value: "equal", label: "Equal" },
  { value: "exact", label: "Exact" },
  { value: "shares", label: "Shares" },
  { value: "percentages", label: "%" },
];

const SUMMARY_TONES = {
  neutral: "text-slate-500 dark:text-slate-400",
  info: "text-slate-600 dark:text-slate-300",
  success: "font-medium text-emerald-600 dark:text-emerald-400",
  warning: "text-amber-600 dark:text-amber-400",
  danger: "text-rose-600 dark:text-rose-400",
} as const;

const sanitizeIntegerInput = (raw: string): string => raw.replace(/\D/g, "");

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

interface MemberRowIdentityProps {
  member: Member;
  isYou: boolean;
  isFormer?: boolean;
  leading?: ReactNode;
  subtitle?: string;
}

function MemberRowIdentity({
  member,
  isYou,
  isFormer = false,
  leading,
  subtitle,
}: MemberRowIdentityProps) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {leading}
      <Avatar name={member.name} seed={member.id} size="sm" />
      <span className="min-w-0">
        <span className="block truncate text-sm text-slate-800 dark:text-slate-200">
          {member.name}
          {isYou && (
            <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">
              (You)
            </span>
          )}
          {isFormer && (
            <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">
              (Former)
            </span>
          )}
        </span>
        {subtitle && (
          <span className="block font-mono text-[11px] text-slate-500 dark:text-slate-400">
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
}

interface SplitMemberRowProps extends MemberRowIdentityProps {
  checked?: boolean;
  onToggle?: () => void;
  children: ReactNode;
}

function SplitMemberRow({
  member,
  isYou,
  isFormer,
  leading,
  subtitle,
  checked,
  onToggle,
  children,
}: SplitMemberRowProps) {
  const rowContent = (
    <>
      <MemberRowIdentity
        member={member}
        isYou={isYou}
        isFormer={isFormer}
        leading={leading}
        subtitle={subtitle}
      />
      {children}
    </>
  );

  if (onToggle) {
    return (
      <li>
        <button
          type="button"
          role="checkbox"
          aria-checked={checked}
          onClick={onToggle}
          className={cx(
            SPLIT_ROW_BASE,
            "w-full py-2.5 text-left transition-colors hover:bg-slate-100/80 dark:hover:bg-slate-800/40 cursor-pointer",
          )}
        >
          {rowContent}
        </button>
      </li>
    );
  }

  return <li className={cx(SPLIT_ROW_BASE, "py-2")}>{rowContent}</li>;
}

interface SplitAllocationProps {
  members: readonly Member[];
  currentUserId: string;
  splitType: SplitType;
  amountCents: number;
  includedMemberIds: readonly string[];
  formerMemberIds?: ReadonlySet<string>;
  exactDrafts: Record<string, string>;
  shareDrafts: Record<string, string>;
  shareUnitsMap: Record<string, number>;
  percentageDrafts: Record<string, string>;
  previewOwedByMember: ReadonlyMap<string, number>;
  exactDiffCents: number;
  totalShares: number;
  pctDiffBps: number;
  error?: string;
  onSplitTypeChange: (splitType: SplitType) => void;
  onToggleEqualMember: (memberId: string) => void;
  onExactChange: (memberId: string, value: string) => void;
  onShareChange: (memberId: string, value: string) => void;
  onShareStep: (memberId: string, delta: number) => void;
  onShareBlur: (memberId: string) => void;
  onPercentageChange: (memberId: string, value: string) => void;
}

export function SplitAllocation({
  members,
  currentUserId,
  splitType,
  amountCents,
  includedMemberIds,
  formerMemberIds,
  exactDrafts,
  shareDrafts,
  shareUnitsMap,
  percentageDrafts,
  previewOwedByMember,
  exactDiffCents,
  totalShares,
  pctDiffBps,
  error,
  onSplitTypeChange,
  onToggleEqualMember,
  onExactChange,
  onShareChange,
  onShareStep,
  onShareBlur,
  onPercentageChange,
}: SplitAllocationProps) {
  const splitGroupRef = useRef<HTMLDivElement>(null);

  const splitSummary = getSplitSummary({
    splitType,
    amountCents,
    includedCount: includedMemberIds.length,
    exactDiffCents,
    totalShares,
    pctDiffBps,
  });

  const handleSplitTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const offset = e.key === "ArrowRight" ? 1 : -1;
    const nextIndex =
      (index + offset + SPLIT_MODES.length) % SPLIT_MODES.length;
    onSplitTypeChange(SPLIT_MODES[nextIndex].value);

    const nextButton = splitGroupRef.current?.children.item(nextIndex);
    if (nextButton instanceof HTMLButtonElement) {
      nextButton.focus();
    }
  };

  return (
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
              onClick={() => onSplitTypeChange(mode.value)}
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
        {members.map((member) => {
          const isYou = member.id === currentUserId;
          const isFormer = Boolean(formerMemberIds?.has(member.id));
          const previewOwed = previewOwedByMember.get(member.id) ?? 0;

          if (splitType === "equal") {
            const isChecked = includedMemberIds.includes(member.id);
            return (
              <SplitMemberRow
                key={member.id}
                member={member}
                isYou={isYou}
                isFormer={isFormer}
                leading={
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
                      <svg className="size-3" viewBox="0 0 16 16" fill="none">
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
                }
                checked={isChecked}
                onToggle={() => onToggleEqualMember(member.id)}
              >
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
              </SplitMemberRow>
            );
          }

          if (splitType === "exact") {
            return (
              <SplitMemberRow
                key={member.id}
                member={member}
                isYou={isYou}
                isFormer={isFormer}
              >
                <Input
                  size="sm"
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00"
                  aria-label={`Exact amount for ${member.name}`}
                  value={exactDrafts[member.id] ?? ""}
                  onChange={(e) =>
                    onExactChange(
                      member.id,
                      sanitizeDecimalInput(e.target.value),
                    )
                  }
                  className="w-28 shrink-0"
                  inputClassName="text-right font-mono"
                  leading={
                    <span className="select-none pl-2.5 font-mono text-xs text-slate-400 dark:text-slate-500">
                      $
                    </span>
                  }
                />
              </SplitMemberRow>
            );
          }

          if (splitType === "shares") {
            const currentShares = shareUnitsMap[member.id] ?? 0;
            return (
              <SplitMemberRow
                key={member.id}
                member={member}
                isYou={isYou}
                isFormer={isFormer}
                subtitle={formatCurrency(previewOwed)}
              >
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="outline"
                    size="icon-sm"
                    disabled={currentShares <= 0}
                    aria-label={`Decrease shares for ${member.name}`}
                    onClick={() => onShareStep(member.id, -1)}
                  >
                    -
                  </Button>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    aria-label={`Shares for ${member.name}`}
                    value={shareDrafts[member.id] ?? "0"}
                    onChange={(e) =>
                      onShareChange(
                        member.id,
                        sanitizeIntegerInput(e.target.value),
                      )
                    }
                    onBlur={() => onShareBlur(member.id)}
                    className="min-h-8.5 w-11 rounded-lg border border-slate-300/90 bg-white py-1.5 text-center font-mono text-base md:text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700/80 dark:bg-slate-950/60 dark:text-slate-100 dark:focus:border-blue-400"
                  />
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={`Increase shares for ${member.name}`}
                    onClick={() => onShareStep(member.id, 1)}
                  >
                    +
                  </Button>
                </div>
              </SplitMemberRow>
            );
          }

          // percentages
          return (
            <SplitMemberRow
              key={member.id}
              member={member}
              isYou={isYou}
              isFormer={isFormer}
              subtitle={formatCurrency(previewOwed)}
            >
              <Input
                size="sm"
                type="text"
                inputMode="decimal"
                placeholder="0"
                aria-label={`Percentage for ${member.name}`}
                value={percentageDrafts[member.id] ?? ""}
                onChange={(e) =>
                  onPercentageChange(
                    member.id,
                    sanitizeDecimalInput(e.target.value),
                  )
                }
                className="w-24 shrink-0"
                inputClassName="text-right font-mono"
                trailing={
                  <span className="select-none pr-2.5 font-mono text-xs text-slate-400 dark:text-slate-500">
                    %
                  </span>
                }
              />
            </SplitMemberRow>
          );
        })}
      </ul>

      {error && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
    </fieldset>
  );
}
