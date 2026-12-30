import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "../../services/supabase";
import { useAuthStore } from "../../store/useAuthStore";
import { groupQueryKey } from "./useGroups";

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

    let timerId: number | null = null;
    const scheduleInvalidate = () => {
      if (timerId !== null) return;
      timerId = window.setTimeout(() => {
        timerId = null;
        queryClient.invalidateQueries({ queryKey: groupQueryKey(userId) });
      }, INVALIDATE_DEBOUNCE_MS);
    };

    const channel = client.channel(`groups-sync:${userId}`);
    for (const table of REALTIME_TABLES) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        scheduleInvalidate,
      );
    }
    channel.subscribe();

    return () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      client.removeChannel(channel);
    };
  }, [userId, queryClient]);
};
