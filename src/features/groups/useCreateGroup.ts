import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Member } from "../../types";
import { useGroupsScope } from "./useGroups";
import {
  createRemoteGroup,
  type CreateGroupInput,
} from "../../services/apiGroups";
import { createLocalGroup } from "../../services/guestStorage";
import { useLedgerStore } from "../../store/useLedgerStore";

export const useCreateGroup = () => {
  const queryClient = useQueryClient();
  const { userId, queryKey } = useGroupsScope();

  return useMutation({
    mutationFn: (
      input: Omit<CreateGroupInput, "otherMembers"> & {
        otherMembers: Member[];
      },
    ) =>
      userId
        ? createRemoteGroup({
            name: input.name,
            description: input.description,
            creatorDisplayName: input.creatorDisplayName,
            otherMembers: input.otherMembers.map((m) => ({
              name: m.name,
              avatarSeed: m.avatarSeed ?? m.id,
            })),
          })
        : createLocalGroup(input).then((group) => group.id),
    onSuccess: async (newGroupId) => {
      await queryClient.invalidateQueries({ queryKey });
      useLedgerStore.getState().setActiveGroupId(newGroupId);
    },
  });
};
