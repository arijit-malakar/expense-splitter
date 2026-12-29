import type { Settlement } from "../types";
import { toCents } from "../utils/helpers";
import { requireSupabase } from "./supabase";

export interface UpsertSettlementInput {
  groupId: string;
  settlementId?: string;
  settlement: Omit<Settlement, "id">;
}

export const upsertRemoteSettlement = async ({
  groupId,
  settlementId,
  settlement,
}: UpsertSettlementInput): Promise<string> => {
  const client = requireSupabase();

  const payload = {
    payer_member_id: settlement.payerId,
    receiver_member_id: settlement.receiverId,
    amount_cents: toCents(settlement.amount),
    occurred_at: settlement.date,
  };

  if (settlementId) {
    const { data, error } = await client
      .from("settlements")
      .update(payload)
      .eq("id", settlementId)
      .eq("group_id", groupId)
      .select("id")
      .single();

    if (error) throw error;
    return data.id;
  }

  const { data, error } = await client
    .from("settlements")
    .insert({ ...payload, group_id: groupId })
    .select("id")
    .single();

  if (error) throw error;
  return data.id;
};

export const deleteRemoteSettlement = async (
  groupId: string,
  settlementId: string,
): Promise<void> => {
  const client = requireSupabase();
  const { error } = await client
    .from("settlements")
    .delete()
    .eq("id", settlementId)
    .eq("group_id", groupId);

  if (error) throw error;
};
