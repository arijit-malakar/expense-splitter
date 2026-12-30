import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useGroupsScope } from "../groups/useGroups";
import { deleteRemoteExpense } from "../../services/apiExpenses";
import { deleteLocalExpense } from "../../services/guestStorage";

export const useDeleteExpense = () => {
  const queryClient = useQueryClient();
  const { userId, queryKey } = useGroupsScope();

  return useMutation({
    mutationFn: ({
      groupId,
      expenseId,
    }: {
      groupId: string;
      expenseId: string;
    }) =>
      userId
        ? deleteRemoteExpense(groupId, expenseId)
        : deleteLocalExpense(groupId, expenseId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });
};
