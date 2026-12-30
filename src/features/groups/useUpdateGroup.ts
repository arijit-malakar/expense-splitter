import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Group, Member } from "../../types";
import { useGroupsScope } from "./useGroups";
import {
  updateRemoteGroup,
  type UpdateGroupInput,
} from "../../services/apiGroups";
import { updateLocalGroup } from "../../services/guestStorage";
import { useLedgerStore } from "../../store/useLedgerStore";
import {
  getReferencedFormerMembers,
  getReferencedMemberIds,
} from "../../utils/members";

export const useUpdateGroup = () => {
  const queryClient = useQueryClient();
  const { userId, queryKey } = useGroupsScope();

  return useMutation({
    mutationFn: (input: UpdateGroupInput & { formerMembers?: Member[] }) =>
      userId
        ? updateRemoteGroup(input)
        : updateLocalGroup(input.previousGroup.id, {
            name: input.name,
            description: input.description,
            members: input.members,
            formerMembers: input.formerMembers,
          }),
    onSuccess: (_data, input) => {
      const { activeGroupId, activityFilters } = useLedgerStore.getState();
      const cachedGroups = queryClient.getQueryData<Group[]>(queryKey);
      const effectiveGroupId = activeGroupId ?? cachedGroups?.[0]?.id ?? null;
      const selectedMemberId = activityFilters.memberId;

      if (
        input.previousGroup.id === effectiveGroupId &&
        selectedMemberId !== ""
      ) {
        const nextGroup: Group = {
          ...input.previousGroup,
          members: input.members,
          formerMembers: input.formerMembers,
        };
        const stillValid =
          nextGroup.members.some((m) => m.id === selectedMemberId) ||
          getReferencedFormerMembers(
            nextGroup,
            getReferencedMemberIds(nextGroup),
          ).some((m) => m.id === selectedMemberId);

        if (!stillValid) {
          useLedgerStore.setState((prev) => ({
            activityFilters: { ...prev.activityFilters, memberId: "" },
          }));
        }
      }

      return queryClient.invalidateQueries({ queryKey });
    },
  });
};
