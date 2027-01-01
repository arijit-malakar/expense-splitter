import type {
  Expense,
  ExpenseCategory,
  Group,
  Member,
  Settlement,
  SplitShare,
  SplitType,
} from "../types";
import type { Database } from "../types/database";
import { fromCents } from "../utils/helpers";
import { requireSupabase } from "./supabase";

type GroupRow = Database["public"]["Tables"]["groups"]["Row"];
type MemberRow = Database["public"]["Tables"]["group_members"]["Row"];
type ExpenseRow = Database["public"]["Tables"]["expenses"]["Row"];
type SplitRow = Database["public"]["Tables"]["expense_splits"]["Row"];
type SettlementRow = Database["public"]["Tables"]["settlements"]["Row"];

export interface CreateGroupInput {
  name: string;
  description?: string;
  creatorDisplayName?: string;
  otherMembers: Array<{ name: string; avatarSeed?: string }>;
}

export interface UpdateGroupInput {
  previousGroup: Group;
  name: string;
  description?: string;
  members: Member[];
}

const mapMember = (row: MemberRow): Member => ({
  id: row.id,
  name: row.display_name,
  userId: row.user_id,
  avatarSeed: row.avatar_seed ?? undefined,
});

const mapExpense = (row: ExpenseRow, splitRows: SplitRow[]): Expense => ({
  id: row.id,
  description: row.description,
  amount: fromCents(row.amount_cents),
  paidBy: row.paid_by_member_id,
  date: row.occurred_at,
  category: row.category as ExpenseCategory,
  splitType: row.split_type as SplitType,
  splits: splitRows.map(
    (s): SplitShare => ({
      memberId: s.member_id,
      owedAmount: fromCents(s.owed_cents),
      ...(s.share_units !== null ? { shareUnits: s.share_units } : {}),
    }),
  ),
});

const mapSettlement = (row: SettlementRow): Settlement => ({
  id: row.id,
  payerId: row.payer_member_id,
  receiverId: row.receiver_member_id,
  amount: fromCents(row.amount_cents),
  date: row.occurred_at,
});

const groupBy = <T>(
  items: T[],
  getKey: (item: T) => string,
): Map<string, T[]> => {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = getKey(item);
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  return map;
};

const putCurrentUserFirst = (members: Member[], userId: string): Member[] => {
  const currentIndex = members.findIndex((m) => m.userId === userId);
  if (currentIndex <= 0) return members;
  return [
    members[currentIndex],
    ...members.slice(0, currentIndex),
    ...members.slice(currentIndex + 1),
  ];
};

const assembleGroups = (
  userId: string,
  groupRows: GroupRow[],
  memberRows: MemberRow[],
  expenseRows: ExpenseRow[],
  splitRows: SplitRow[],
  settlementRows: SettlementRow[],
): Group[] => {
  const splitsByExpense = groupBy(splitRows, (s) => s.expense_id);
  const membersByGroup = groupBy(memberRows, (m) => m.group_id);
  const expensesByGroup = groupBy(expenseRows, (e) => e.group_id);
  const settlementsByGroup = groupBy(settlementRows, (s) => s.group_id);

  return groupRows.map((groupRow) => {
    const groupMembers = membersByGroup.get(groupRow.id) ?? [];
    const activeMembers = putCurrentUserFirst(
      groupMembers.filter((m) => m.left_at === null).map(mapMember),
      userId,
    );
    const formerMembers = groupMembers
      .filter((m) => m.left_at !== null)
      .map(mapMember);

    const currentMember = groupMembers.find(
      (m) => m.left_at === null && m.user_id === userId,
    );

    const expenses = (expensesByGroup.get(groupRow.id) ?? []).map((e) =>
      mapExpense(e, splitsByExpense.get(e.id) ?? []),
    );

    const settlements = (settlementsByGroup.get(groupRow.id) ?? []).map(
      mapSettlement,
    );

    return {
      id: groupRow.id,
      name: groupRow.name,
      description: groupRow.description ?? undefined,
      currentMemberId: currentMember?.id,
      members: activeMembers,
      formerMembers: formerMembers.length > 0 ? formerMembers : undefined,
      expenses,
      settlements,
    };
  });
};

export const fetchRemoteGroups = async (userId: string): Promise<Group[]> => {
  const client = requireSupabase();

  const { data: groupRows, error: groupsError } = await client
    .from("groups")
    .select("*")
    .order("created_at", { ascending: false });

  if (groupsError) throw groupsError;
  if (!groupRows || groupRows.length === 0) return [];

  const groupIds = groupRows.map((g) => g.id);

  const [membersRes, expensesRes, splitsRes, settlementsRes] =
    await Promise.all([
      client
        .from("group_members")
        .select("*")
        .in("group_id", groupIds)
        .order("joined_at", { ascending: true }),
      client
        .from("expenses")
        .select("*")
        .in("group_id", groupIds)
        .order("occurred_at", { ascending: false }),
      client.from("expense_splits").select("*").in("group_id", groupIds),
      client
        .from("settlements")
        .select("*")
        .in("group_id", groupIds)
        .order("occurred_at", { ascending: false }),
    ]);

  if (membersRes.error) throw membersRes.error;
  if (expensesRes.error) throw expensesRes.error;
  if (splitsRes.error) throw splitsRes.error;
  if (settlementsRes.error) throw settlementsRes.error;

  return assembleGroups(
    userId,
    groupRows,
    membersRes.data ?? [],
    expensesRes.data ?? [],
    splitsRes.data ?? [],
    settlementsRes.data ?? [],
  );
};

export const createRemoteGroup = async (
  input: CreateGroupInput,
): Promise<string> => {
  const client = requireSupabase();

  const { data, error } = await client.rpc("create_group_with_members", {
    p_name: input.name.trim(),
    p_description: input.description?.trim() || undefined,
    p_creator_display_name: input.creatorDisplayName?.trim() || undefined,
    p_other_members: input.otherMembers.map((m) => ({
      display_name: m.name.trim(),
      avatar_seed: m.avatarSeed ?? null,
    })),
  });

  if (error) throw error;
  return data;
};

export const updateRemoteGroup = async ({
  previousGroup,
  name,
  description,
  members,
}: UpdateGroupInput): Promise<void> => {
  const client = requireSupabase();

  const prevActiveIds = new Set(previousGroup.members.map((m) => m.id));
  const prevFormerIds = new Set(
    (previousGroup.formerMembers ?? []).map((m) => m.id),
  );
  const nextActiveIds = new Set(members.map((m) => m.id));

  const { error } = await client.rpc("update_group_settings", {
    p_group_id: previousGroup.id,
    p_name: name.trim(),
    p_description: description?.trim() || undefined,
    p_restore_member_ids: members
      .filter((m) => prevFormerIds.has(m.id))
      .map((m) => m.id),
    p_new_members: members
      .filter((m) => !prevActiveIds.has(m.id) && !prevFormerIds.has(m.id))
      .map((m) => ({
        display_name: m.name.trim(),
        avatar_seed: m.avatarSeed ?? m.id,
      })),
    p_remove_member_ids: previousGroup.members
      .filter((m) => !nextActiveIds.has(m.id))
      .map((m) => m.id),
  });

  if (error) throw error;
};

export const deleteRemoteGroup = async (groupId: string): Promise<void> => {
  const client = requireSupabase();
  const { error } = await client.from("groups").delete().eq("id", groupId);
  if (error) throw error;
};
