import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useGroupsScope } from "../groups/useGroups";
import {
  upsertRemoteExpense,
  type UpsertExpenseInput,
} from "../../services/apiExpenses";
import { upsertLocalExpense } from "../../services/guestStorage";

export const useUpsertExpense = () => {
  const queryClient = useQueryClient();
  const { userId, queryKey } = useGroupsScope();

  return useMutation({
    mutationFn: (input: UpsertExpenseInput) =>
      userId
        ? upsertRemoteExpense(input)
        : upsertLocalExpense(input.groupId, input.expense, input.expenseId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });
};
