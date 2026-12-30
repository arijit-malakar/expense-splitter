import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useGroupsScope } from "../groups/useGroups";
import { deleteRemoteSettlement } from "../../services/apiSettlements";
import { deleteLocalSettlement } from "../../services/guestStorage";

export const useDeleteSettlement = () => {
  const queryClient = useQueryClient();
  const { userId, queryKey } = useGroupsScope();

  return useMutation({
    mutationFn: ({
      groupId,
      settlementId,
    }: {
      groupId: string;
      settlementId: string;
    }) =>
      userId
        ? deleteRemoteSettlement(groupId, settlementId)
        : deleteLocalSettlement(groupId, settlementId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });
};
