import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createGroupInvite,
  listPendingGroupInvites,
  revokeGroupInvite,
} from "../../services/invites";

export const GROUP_INVITES_QUERY_KEY = ["group-invites"] as const;

export const groupInvitesQueryKey = (groupId: string) =>
  [...GROUP_INVITES_QUERY_KEY, groupId] as const;

export const usePendingGroupInvites = (groupId: string, enabled: boolean) =>
  useQuery({
    queryKey: groupInvitesQueryKey(groupId),
    queryFn: () => listPendingGroupInvites(groupId),
    enabled,
  });

export const useCreateGroupInvite = (groupId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (memberId?: string) => createGroupInvite(groupId, memberId),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: groupInvitesQueryKey(groupId),
      }),
  });
};

export const useRevokeGroupInvite = (groupId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (inviteId: string) => revokeGroupInvite(inviteId),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: groupInvitesQueryKey(groupId),
      }),
  });
};
