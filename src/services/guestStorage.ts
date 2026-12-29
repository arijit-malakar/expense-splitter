import mockData from "../data/mockData.json";
import type { Expense, Group, Member, Settlement } from "../types";
import { createId } from "../utils/helpers";
import { GUEST_USER_ID, resolveCurrentUserName } from "../utils/members";

const GUEST_STORAGE_KEY = "expense-splitter-guest-groups";

const writeGuestGroups = (groups: Group[]) =>
  localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(groups));

const resetToSeedGroups = (): Group[] => {
  const seed = mockData as Group[];
  writeGuestGroups(seed);
  return seed;
};

const readSeedGroups = (): Group[] => {
  const saved = localStorage.getItem(GUEST_STORAGE_KEY);
  if (!saved) {
    return resetToSeedGroups();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(saved);
  } catch {
    return resetToSeedGroups();
  }

  if (!Array.isArray(parsed)) {
    return resetToSeedGroups();
  }

  return parsed as Group[];
};

const updateGuestGroups = (updater: (groups: Group[]) => Group[]) =>
  writeGuestGroups(updater(readSeedGroups()));

export const fetchLocalGroups = async (): Promise<Group[]> => readSeedGroups();

export const createLocalGroup = async ({
  name,
  description,
  otherMembers,
}: {
  name: string;
  description?: string;
  otherMembers: Member[];
}): Promise<Group> => {
  const groups = readSeedGroups();
  const currentUserName = resolveCurrentUserName(groups, GUEST_USER_ID);

  const newGroup: Group = {
    id: createId("group"),
    name: name.trim(),
    description: description?.trim() || undefined,
    members: [{ id: GUEST_USER_ID, name: currentUserName }, ...otherMembers],
    expenses: [],
    settlements: [],
  };

  writeGuestGroups([newGroup, ...groups]);
  return newGroup;
};

export const updateLocalGroup = async (
  groupId: string,
  updates: {
    name: string;
    description?: string;
    members: Member[];
    formerMembers?: Member[];
  },
): Promise<void> => {
  updateGuestGroups((groups) =>
    groups.map((g) => (g.id === groupId ? { ...g, ...updates } : g)),
  );
};

export const deleteLocalGroup = async (groupId: string): Promise<void> => {
  updateGuestGroups((groups) => groups.filter((g) => g.id !== groupId));
};

export const upsertLocalExpense = async (
  groupId: string,
  expense: Omit<Expense, "id">,
  expenseId?: string,
): Promise<string> => {
  const id = expenseId ?? createId("exp");

  updateGuestGroups((groups) =>
    groups.map((g) => {
      if (g.id !== groupId) return g;
      if (expenseId) {
        return {
          ...g,
          expenses: g.expenses.map((e) =>
            e.id === expenseId ? { ...e, ...expense } : e,
          ),
        };
      }
      return { ...g, expenses: [{ ...expense, id }, ...g.expenses] };
    }),
  );

  return id;
};

export const deleteLocalExpense = async (
  groupId: string,
  expenseId: string,
): Promise<void> => {
  updateGuestGroups((groups) =>
    groups.map((g) =>
      g.id === groupId
        ? { ...g, expenses: g.expenses.filter((e) => e.id !== expenseId) }
        : g,
    ),
  );
};

export const upsertLocalSettlement = async (
  groupId: string,
  settlement: Omit<Settlement, "id">,
  settlementId?: string,
): Promise<string> => {
  const id = settlementId ?? createId("set");

  updateGuestGroups((groups) =>
    groups.map((g) => {
      if (g.id !== groupId) return g;
      if (settlementId) {
        return {
          ...g,
          settlements: g.settlements.map((s) =>
            s.id === settlementId ? { ...s, ...settlement } : s,
          ),
        };
      }
      return { ...g, settlements: [{ ...settlement, id }, ...g.settlements] };
    }),
  );

  return id;
};

export const deleteLocalSettlement = async (
  groupId: string,
  settlementId: string,
): Promise<void> => {
  updateGuestGroups((groups) =>
    groups.map((g) =>
      g.id === groupId
        ? {
            ...g,
            settlements: g.settlements.filter((s) => s.id !== settlementId),
          }
        : g,
    ),
  );
};
