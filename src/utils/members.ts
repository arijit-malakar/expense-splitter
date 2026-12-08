import type { Group, Member } from "../types";
import { AVATAR_PALETTE, getAvatarColor } from "./avatar";

const createRawMemberId = () =>
  `m-${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;

const pickUncollidingId = (
  baseId: string,
  blockedColors: ReadonlySet<string>,
): string | null => {
  if (blockedColors.size >= AVATAR_PALETTE.length) return null;
  if (!blockedColors.has(getAvatarColor(baseId))) return baseId;

  for (let i = 0; i < AVATAR_PALETTE.length * 4; i++) {
    const candidate = `${baseId}-${i}`;
    if (!blockedColors.has(getAvatarColor(candidate))) {
      return candidate;
    }
  }
  return null;
};

export const createUniqueMemberId = (
  rosterUsedColors: ReadonlySet<string>,
  preferredExcludedColors: ReadonlySet<string>,
): string => {
  const baseId = createRawMemberId();
  return (
    pickUncollidingId(baseId, preferredExcludedColors) ??
    pickUncollidingId(baseId, rosterUsedColors) ??
    baseId
  );
};

export const resolveCurrentUserName = (
  groups: Group[],
  currentUserId: string,
) => {
  for (const group of groups) {
    const match = group.members.find((m) => m.id === currentUserId);
    if (match?.name.trim()) return match.name.trim();
  }
  return "You";
};

export const getKnownContacts = (
  groups: Group[],
  currentUserId: string,
): Member[] => {
  const seenIds = new Set<string>([currentUserId]);
  const seenNames = new Set<string>();
  const contacts: Member[] = [];

  for (const group of groups) {
    for (const member of group.members) {
      const normalizedName = member.name.trim().toLowerCase();
      if (
        !normalizedName ||
        seenIds.has(member.id) ||
        seenNames.has(normalizedName)
      ) {
        continue;
      }
      seenIds.add(member.id);
      seenNames.add(normalizedName);
      contacts.push({ id: member.id, name: member.name.trim() });
    }
  }

  return contacts;
};

export const getReferencedMemberIds = (group: Group): Set<string> => {
  const referenced = new Set<string>();

  for (const expense of group.expenses) {
    referenced.add(expense.paidBy);
    for (const split of expense.splits) {
      referenced.add(split.memberId);
    }
  }

  for (const settlement of group.settlements) {
    referenced.add(settlement.payerId);
    referenced.add(settlement.receiverId);
  }

  return referenced;
};

export const getGroupMemberLookup = (group: Group): Record<string, string> => {
  const lookup: Record<string, string> = {};

  for (const former of group.formerMembers ?? []) {
    lookup[former.id] = former.name;
  }

  for (const member of group.members) {
    lookup[member.id] = member.name;
  }

  return lookup;
};

export const getReferencedFormerMembers = (
  group: Group,
  referencedIds: ReadonlySet<string>,
): Member[] => {
  const activeIds = new Set<string>(group.members.map((m) => m.id));
  return (group.formerMembers ?? []).filter(
    (former) => referencedIds.has(former.id) && !activeIds.has(former.id),
  );
};
