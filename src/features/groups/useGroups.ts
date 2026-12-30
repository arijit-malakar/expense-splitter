import { useQuery } from "@tanstack/react-query";
import type { Group } from "../../types";
import { useAuthStore } from "../../store/useAuthStore";
import { fetchRemoteGroups } from "../../services/apiGroups";
import { fetchLocalGroups } from "../../services/guestStorage";
import { useLedgerStore } from "../../store/useLedgerStore";
import { hasOutstandingBalances } from "../../utils/calculations";

export const groupQueryKey = (userId: string | null) =>
  ["groups", userId ?? "guest"] as const;

export const useGroupsScope = () => {
  const userId = useAuthStore((state) => state.user?.id ?? null);
  return { userId, queryKey: groupQueryKey(userId) };
};

export const useGroupsQuery = () => {
  const { userId, queryKey } = useGroupsScope();
  const isAuthLoading = useAuthStore((state) => state.isLoading);

  return useQuery({
    queryKey,
    queryFn: () => (userId ? fetchRemoteGroups(userId) : fetchLocalGroups()),
    enabled: !isAuthLoading,
  });
};

export const useActiveGroup = (): Group | undefined => {
  const { data: groups = [] } = useGroupsQuery();
  const activeGroupId = useLedgerStore((state) => state.activeGroupId);
  return groups.find((g) => g.id === activeGroupId) ?? groups[0];
};

export const useActiveGroupMeta = () => {
  const group = useActiveGroup();
  if (!group) return null;

  return {
    id: group.id,
    name: group.name,
    description: group.description,
    totalSpent: group.expenses.reduce((sum, e) => sum + e.amount, 0),
    expenseCount: group.expenses.length,
    members: group.members,
    canSettle: hasOutstandingBalances(group),
  };
};

export const useGroupNav = () => {
  const { data: groups = [] } = useGroupsQuery();
  const activeGroup = useActiveGroup();
  const setActiveGroupId = useLedgerStore((state) => state.setActiveGroupId);

  return {
    groups,
    activeGroupId: activeGroup?.id ?? null,
    setActiveGroupId,
  };
};
