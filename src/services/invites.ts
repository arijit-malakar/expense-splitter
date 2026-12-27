import type { Database } from "../types/database";
import { requireSupabase } from "./supabase";

export type GroupInviteRow =
  Database["public"]["Tables"]["group_invites"]["Row"];

export interface CreatedGroupInvite {
  id: string;
  token: string;
  expiresAt: string;
  url: string;
}

export interface GroupInvitePreview {
  groupName: string;
  memberName: string | null;
  expiresAt: string;
}

export const buildInviteUrl = (token: string): string => {
  const url = new URL(window.location.href);
  url.searchParams.set("invite", token);
  return url.toString();
}

export const createGroupInvite = async (
  groupId: string,
  memberId?: string,
): Promise<CreatedGroupInvite> => {
  const client = requireSupabase();
  const { data, error } = await client.rpc("create_group_invite", {
    p_group_id: groupId,
    p_member_id: memberId,
  });

  if (error) throw error;

  const row = data?.[0];
  if (!row) {
    throw new Error("Could not create invite link.");
  }

  return {
    id: row.id,
    token: row.token,
    expiresAt: row.expires_at,
    url: buildInviteUrl(row.token),
  };
}

export const listPendingGroupInvites = async (
  groupId: string,
): Promise<GroupInviteRow[]> => {
  const client = requireSupabase();
  const { data, error } = await client
    .from("group_invites")
    .select("*")
    .eq("group_id", groupId)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data;
}

export const revokeGroupInvite = async (inviteId: string): Promise<void> => {
  const client = requireSupabase();
  const { error } = await client
    .from("group_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", inviteId);

  if (error) throw error;
}

export const previewGroupInvite = async (
  token: string,
): Promise<GroupInvitePreview> => {
  const client = requireSupabase();
  const { data, error } = await client.rpc("preview_group_invite", {
    p_token: token,
  });

  if (error) throw error;

  const row = data?.[0];
  if (!row) {
    throw new Error("Invite link is invalid, expired, or already used.");
  }

  return {
    groupName: row.group_name,
    // Postgres LEFT JOIN returns null when the invite isn't tied to a placeholder member
    memberName: (row.member_name as string | null) ?? null,
    expiresAt: row.expires_at,
  };
}

export const acceptGroupInvite = async (token: string): Promise<string> => {
  const client = requireSupabase();
  const { data, error } = await client.rpc("accept_group_invite", {
    p_token: token,
  });

  if (error) throw error;
  return data;
}

export const getInviteErrorMessage = (error: unknown): string => {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim().length > 0) {
      return message;
    }
  }
  return "Something went wrong with this invite link. Please try again.";
}
