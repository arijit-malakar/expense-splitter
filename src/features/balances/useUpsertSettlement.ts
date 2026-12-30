import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useGroupsScope } from "../groups/useGroups";
import {
  upsertRemoteSettlement,
  type UpsertSettlementInput,
} from "../../services/apiSettlements";
import { upsertLocalSettlement } from "../../services/guestStorage";

export const useUpsertSettlement = () => {
  const queryClient = useQueryClient();
  const { userId, queryKey } = useGroupsScope();

  return useMutation({
    mutationFn: (input: UpsertSettlementInput) =>
      userId
        ? upsertRemoteSettlement(input)
        : upsertLocalSettlement(
            input.groupId,
            input.settlement,
            input.settlementId,
          ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });
};
