import type { ReactNode } from "react";
import type { Group, Member } from "../types";
import { AVATAR_PALETTE, getAvatarColor } from "./avatar";
import type { DropdownOption } from "../ui/Dropdown";

export const MIN_GROUP_MEMBERS = 2;
export const GUEST_USER_ID = "m-alex";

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

export const getCurrentUserId = (group: Group): string =>
  group.currentMemberId ?? GUEST_USER_ID;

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

export const getQuickAddContacts = ({
  groups,
  currentUserId,
  draftMembers,
  group,
}: {
  groups: readonly Group[];
  currentUserId: string;
  draftMembers: readonly Member[];
  group?: Group;
}): Member[] => {
  const seenIds = new Set<string>([
    currentUserId,
    ...draftMembers.map((m) => m.id),
  ]);
  const seenNamesLower = new Set<string>(
    draftMembers.map((m) => m.name.trim().toLowerCase()),
  );
  const candidates: Member[] = [];

  const pushIfNew = (member: Member) => {
    const trimmedName = member.name.trim();
    const normalized = trimmedName.toLowerCase();
    if (
      !normalized ||
      seenIds.has(member.id) ||
      seenNamesLower.has(normalized)
    ) {
      return;
    }
    seenIds.add(member.id);
    seenNamesLower.add(normalized);
    candidates.push({ id: member.id, name: trimmedName });
  };

  if (group) {
    for (const former of group.formerMembers ?? []) {
      pushIfNew(former);
    }
    for (const existing of group.members) {
      pushIfNew(existing);
    }
  }

  for (const candidateGroup of groups) {
    for (const member of candidateGroup.members) {
      pushIfNew(member);
    }
  }

  return candidates;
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

interface BuildMemberOptionsInput {
  members: readonly Member[];
  currentUserId: string;
  formerMemberIds?: ReadonlySet<string>;
  renderIcon?: (member: Member) => ReactNode;
  getDescription?: (member: Member) => string | undefined;
}

export const buildMemberOptions = ({
  members,
  currentUserId,
  formerMemberIds,
  renderIcon,
  getDescription,
}: BuildMemberOptionsInput): DropdownOption[] =>
  members.map((member) => ({
    value: member.id,
    label: member.name,
    badge:
      member.id === currentUserId
        ? "(You)"
        : formerMemberIds?.has(member.id)
          ? "(Former)"
          : undefined,
    description: getDescription?.(member),
    icon: renderIcon?.(member),
  }));
