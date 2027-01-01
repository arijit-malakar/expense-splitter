import { useEffect } from "react";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { supabase } from "../../services/supabase";
import { useAuthStore } from "../../store/useAuthStore";
import { groupQueryKey } from "./useGroups";
import { GROUP_INVITES_QUERY_KEY } from "./useGroupInvites";

const REALTIME_TABLES = [
  "groups",
  "group_members",
  "expenses",
  "expense_splits",
  "settlements",
] as const;
const INVALIDATE_DEBOUNCE_MS = 150;

export const useGroupsSync = () => {
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id ?? null);

  useEffect(() => {
    const client = supabase;
    if (!client || !userId) return;

    const createDebouncedInvalidator = (queryKey: QueryKey) => {
      let timerId: number | null = null;
      return {
        schedule: () => {
          if (timerId !== null) return;
          timerId = window.setTimeout(() => {
            timerId = null;
            queryClient.invalidateQueries({ queryKey });
          }, INVALIDATE_DEBOUNCE_MS);
        },
        cancel: () => {
          if (timerId !== null) {
            window.clearTimeout(timerId);
            timerId = null;
          }
        },
      };
    };

    const groupInvalidator = createDebouncedInvalidator(groupQueryKey(userId));
    const invitesInvalidator = createDebouncedInvalidator(
      GROUP_INVITES_QUERY_KEY,
    );

    const channel = client.channel(`groups-sync:${userId}`);
    for (const table of REALTIME_TABLES) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        groupInvalidator.schedule,
      );
    }
    channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "group_invites" },
      invitesInvalidator.schedule,
    );
    channel.subscribe();

    return () => {
      groupInvalidator.cancel();
      invitesInvalidator.cancel();
      client.removeChannel(channel);
    };
  }, [userId, queryClient]);
};
