import { useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  fetchOwnProfile,
  signOutAccount,
  type Profile,
} from "../../services/auth";
import { isSupabaseConfigured, supabase } from "../../services/supabase";
import { AuthContext } from "./authContext";

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [session, setSession] = useState<Session | null>(null);
  const [loadedProfile, setLoadedProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(isSupabaseConfigured);

  useEffect(() => {
    if (!supabase) return;

    let active = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data.session);
        setIsLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setSession(null);
        setIsLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setIsLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const user = session?.user ?? null;
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId || !supabase) return;

    let active = true;

    fetchOwnProfile(userId)
      .then((nextProfile) => {
        if (!active) return;
        setLoadedProfile(nextProfile);
      })
      .catch(() => {
        if (!active) return;
        setLoadedProfile(null);
      });

    return () => {
      active = false;
    };
  }, [userId]);

  const profile = userId && loadedProfile?.id === userId ? loadedProfile : null;

  const signOut = async () => {
    await signOutAccount();
  };

  return (
    <AuthContext
      value={{
        session,
        user,
        profile,
        isLoading,
        isConfigured: isSupabaseConfigured,
        signOut,
      }}
    >
      {children}
    </AuthContext>
  );
}
