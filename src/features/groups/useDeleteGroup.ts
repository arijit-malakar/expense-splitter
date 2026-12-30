import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Group } from "../../types";
import { useGroupsScope } from "./useGroups";
import { deleteRemoteGroup } from "../../services/apiGroups";
import { deleteLocalGroup } from "../../services/guestStorage";
import { useLedgerStore } from "../../store/useLedgerStore";
import { INITIAL_ACTIVITY_FILTER_UI } from "../../store/slices/uiSlice";

export const useDeleteGroup = () => {
  const queryClient = useQueryClient();
  const { userId, queryKey } = useGroupsScope();

  return useMutation({
    mutationFn: (groupId: string) =>
      userId ? deleteRemoteGroup(groupId) : deleteLocalGroup(groupId),
    onSuccess: async (_data, deletedGroupId) => {
      const cachedGroups = queryClient.getQueryData<Group[]>(queryKey) ?? [];
      const nextGroups = cachedGroups.filter((g) => g.id !== deletedGroupId);

      await queryClient.invalidateQueries({ queryKey });

      const { activeGroupId } = useLedgerStore.getState();
      if (activeGroupId === deletedGroupId) {
        useLedgerStore.setState({
          activeGroupId: nextGroups[0]?.id ?? null,
          ...INITIAL_ACTIVITY_FILTER_UI,
        });
      }
    },
  });
};
