import type {
  DebtTransaction,
  Group,
  Member,
  NetBalances,
  SplitShare,
  SplitType,
} from "../types";
import { fromCents, toBasisPoints, toCents } from "./helpers";

export const getGroupNetBalances = (group: Group) => {
  const balancesInCents: NetBalances = {};

  // Initialize for every member
  for (const member of group.members) {
    balancesInCents[member.id] = 0;
  }

  // Process expenses
  for (const expense of group.expenses) {
    if (expense.paidBy in balancesInCents) {
      balancesInCents[expense.paidBy] += toCents(expense.amount);
    }

    for (const split of expense.splits) {
      if (split.memberId in balancesInCents) {
        balancesInCents[split.memberId] -= toCents(split.owedAmount);
      }
    }
  }

  // Process settlements
  for (const settlement of group.settlements) {
    if (settlement.payerId in balancesInCents) {
      balancesInCents[settlement.payerId] += toCents(settlement.amount);
    }
    if (settlement.receiverId in balancesInCents) {
      balancesInCents[settlement.receiverId] -= toCents(settlement.amount);
    }
  }

  const netBalances: NetBalances = {};
  for (const [memberId, cents] of Object.entries(balancesInCents)) {
    netBalances[memberId] = cents === 0 ? 0 : fromCents(cents);
  }
  return netBalances;
};

export const getMemberNetBalance = (group: Group, memberId: string) =>
  getGroupNetBalances(group)[memberId] ?? 0;

interface UserBalanceSummary {
  netBalance: number;
  totalPaid: number;
  totalShare: number;
}

export const getUserBalanceSummary = (
  group: Group,
  userId: string,
): UserBalanceSummary => {
  let paidCents = 0;
  let shareCents = 0;
  let settlementDeltaCents = 0;

  for (const expense of group.expenses) {
    if (expense.paidBy === userId) {
      paidCents += toCents(expense.amount);
    }

    const userSplit = expense.splits.find((split) => split.memberId === userId);
    if (userSplit) {
      shareCents += toCents(userSplit.owedAmount);
    }
  }

  for (const settlement of group.settlements) {
    if (settlement.payerId === userId) {
      settlementDeltaCents += toCents(settlement.amount);
    }
    if (settlement.receiverId === userId) {
      settlementDeltaCents -= toCents(settlement.amount);
    }
  }

  const netCents = paidCents - shareCents + settlementDeltaCents;
  return {
    netBalance: netCents === 0 ? 0 : fromCents(netCents),
    totalPaid: fromCents(paidCents),
    totalShare: fromCents(shareCents),
  };
};

export const simplifyDebts = (group: Group): DebtTransaction[] => {
  if (
    group.members.length < 2 ||
    (!group.expenses.length && !group.settlements.length)
  )
    return [];

  const netBalances = getGroupNetBalances(group);

  // Initialize debtors and creditors
  interface DebtNode {
    memberId: string;
    name: string;
    cents: number;
  }

  const debtors: DebtNode[] = [];
  const creditors: DebtNode[] = [];

  for (const member of group.members) {
    const balance = netBalances[member.id] ?? 0;
    const cents = toCents(balance);

    if (cents < 0) {
      debtors.push({
        memberId: member.id,
        name: member.name,
        cents: Math.abs(cents),
      });
    } else if (cents > 0) {
      creditors.push({
        memberId: member.id,
        name: member.name,
        cents,
      });
    }
  }

  // Sort them in descending order of balance
  debtors.sort((a, b) => b.cents - a.cents);
  creditors.sort((a, b) => b.cents - a.cents);

  // Generate suggested settlements
  const transactions: DebtTransaction[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];

    const settleCents = Math.min(debtor.cents, creditor.cents);

    if (settleCents > 0) {
      transactions.push({
        payerId: debtor.memberId,
        payerName: debtor.name,
        receiverId: creditor.memberId,
        receiverName: creditor.name,
        amount: fromCents(settleCents),
      });
    }

    debtor.cents -= settleCents;
    creditor.cents -= settleCents;

    if (debtor.cents === 0) i++;
    if (creditor.cents === 0) j++;
  }

  return transactions;
};

interface SplitCalculationInput {
  amount: number;
  splitType: SplitType;
  members: readonly Member[];
  includedMemberIds?: readonly string[];
  exactAmounts?: Record<string, number>;
  shareUnits?: Record<string, number>;
  percentages?: Record<string, number>;
}

interface WeightedAllocationItem {
  memberId: string;
  weight: number;
  shareUnits?: number;
}

const allocateWeightedCents = (
  totalCents: number,
  items: readonly WeightedAllocationItem[],
): SplitShare[] => {
  const active = items.filter(
    (item) => Number.isFinite(item.weight) && item.weight > 0,
  );
  const totalWeight = active.reduce((sum, item) => sum + item.weight, 0);

  if (totalWeight <= 0) return [];

  const allocations = active.map((item, index) => {
    const numerator = totalCents * item.weight;
    return {
      index,
      memberId: item.memberId,
      shareUnits: item.shareUnits,
      owedCents: Math.floor(numerator / totalWeight),
      frac: numerator % totalWeight,
    };
  });

  const allocated = allocations.reduce((sum, item) => sum + item.owedCents, 0);
  const remainder = totalCents - allocated;

  const rankedByRemainder = [...allocations].sort(
    (a, b) => b.frac - a.frac || a.index - b.index,
  );
  for (let i = 0; i < remainder; i++) {
    rankedByRemainder[i].owedCents += 1;
  }

  return allocations.flatMap((item) =>
    item.owedCents > 0
      ? [
          {
            memberId: item.memberId,
            owedAmount: fromCents(item.owedCents),
            ...(item.shareUnits !== undefined
              ? { shareUnits: item.shareUnits }
              : {}),
          },
        ]
      : [],
  );
};

export const calculateSplits = ({
  amount,
  splitType,
  members,
  includedMemberIds,
  exactAmounts,
  shareUnits,
  percentages,
}: SplitCalculationInput): SplitShare[] => {
  const totalCents = toCents(amount);
  if (!Number.isFinite(totalCents) || totalCents <= 0 || members.length === 0)
    return [];

  if (splitType === "equal") {
    const participants = includedMemberIds
      ? members.filter((m) => includedMemberIds.includes(m.id))
      : members;

    return allocateWeightedCents(
      totalCents,
      participants.map((member) => ({ memberId: member.id, weight: 1 })),
    );
  }

  if (splitType === "exact") {
    return members.flatMap((member) => {
      const owedCents = toCents(exactAmounts?.[member.id] ?? 0);
      return Number.isFinite(owedCents) && owedCents > 0
        ? [{ memberId: member.id, owedAmount: fromCents(owedCents) }]
        : [];
    });
  }

  if (splitType === "shares") {
    return allocateWeightedCents(
      totalCents,
      members.map((member) => {
        const units = shareUnits?.[member.id] ?? 0;
        return {
          memberId: member.id,
          weight: units,
          shareUnits: units,
        };
      }),
    );
  }

  // splitType === "percentages"
  return allocateWeightedCents(
    totalCents,
    members.map((member) => ({
      memberId: member.id,
      weight: toBasisPoints(percentages?.[member.id] ?? 0),
    })),
  );
};

export const hasOutstandingBalances = (group: Group): boolean => {
  if (group.members.length < 2) return false;
  const balances = getGroupNetBalances(group);
  return Object.values(balances).some((balance) => toCents(balance) !== 0);
};
