import type { Expense } from "../types";
import { toCents } from "../utils/helpers";
import { requireSupabase } from "./supabase";

export interface UpsertExpenseInput {
  groupId: string;
  expenseId?: string;
  expense: Omit<Expense, "id">;
}

export const upsertRemoteExpense = async ({
  groupId,
  expenseId,
  expense,
}: UpsertExpenseInput): Promise<string> => {
  const client = requireSupabase();

  const { data, error } = await client.rpc("upsert_expense_with_splits", {
    p_group_id: groupId,
    p_expense_id: expenseId,
    p_paid_by_member_id: expense.paidBy,
    p_description: expense.description.trim(),
    p_amount_cents: toCents(expense.amount),
    p_category: expense.category,
    p_split_type: expense.splitType,
    p_occurred_at: expense.date,
    p_splits: expense.splits.map((s) => ({
      member_id: s.memberId,
      owed_cents: toCents(s.owedAmount),
      share_units: s.shareUnits ?? null,
    })),
  });

  if (error) throw error;
  return data;
};

export const deleteRemoteExpense = async (
  groupId: string,
  expenseId: string,
): Promise<void> => {
  const client = requireSupabase();
  const { error } = await client
    .from("expenses")
    .delete()
    .eq("id", expenseId)
    .eq("group_id", groupId);

  if (error) throw error;
};
