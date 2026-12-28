import { useQuery } from "@tanstack/react-query";
import { fetchOwnProfile } from "../../services/auth";
import { isSupabaseConfigured } from "../../services/supabase";

export const useProfileQuery = (userId: string | null | undefined) =>
  useQuery({
    queryKey: ["profile", userId],
    queryFn: () => fetchOwnProfile(userId!),
    enabled: Boolean(isSupabaseConfigured && userId),
  });
