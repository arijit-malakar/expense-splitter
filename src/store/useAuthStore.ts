import type { Session, User } from "@supabase/supabase-js";
import { create } from "zustand";
import { useLedgerStore } from "./useLedgerStore";
import { isSupabaseConfigured, supabase } from "../services/supabase";
import { signOutAccount } from "../services/auth";
import { queryClient } from "../services/queryClient";
import { INITIAL_ACTIVITY_FILTER_UI } from "./slices/uiSlice";
import { GROUP_INVITES_QUERY_KEY } from "../features/groups/useGroupInvites";

interface AuthStore {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
  isConfigured: boolean;
  setSession: (session: Session | null) => void;
  signOut: () => Promise<void>;
}

export const useAuthStore = create<AuthStore>((set, get) => ({
  session: null,
  user: null,
  isLoading: isSupabaseConfigured,
  isConfigured: isSupabaseConfigured,

  setSession: (session) => {
    const prevUserId = get().user?.id ?? null;
    const nextUserId = session?.user.id ?? null;
    const didUserChange = prevUserId !== nextUserId;

    set({
      session,
      user: session?.user ?? null,
      isLoading: false,
    });

    if (didUserChange) {
      useLedgerStore.setState({
        activeGroupId: null,
        ...INITIAL_ACTIVITY_FILTER_UI,
      });
    }

    if (prevUserId && didUserChange) {
      queryClient.removeQueries({ queryKey: ["profile", prevUserId] });
      queryClient.removeQueries({ queryKey: ["groups", prevUserId] });
      queryClient.removeQueries({ queryKey: GROUP_INVITES_QUERY_KEY });
    }
  },

  signOut: async () => {
    await signOutAccount();
  },
}));

let unsubscribeAuth: (() => void) | null = null;

export const initAuth = () => {
  if (!supabase || unsubscribeAuth) return;

  const { setSession } = useAuthStore.getState();

  supabase.auth
    .getSession()
    .then(({ data }) => setSession(data.session))
    .catch(() => setSession(null));

  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, nextSession) =>
    setSession(nextSession),
  );

  unsubscribeAuth = () => {
    subscription.unsubscribe();
    unsubscribeAuth = null;
  };

  if (import.meta.hot) {
    import.meta.hot.dispose(() => unsubscribeAuth?.());
  }
};
