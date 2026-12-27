import type { AuthError, Session, User } from "@supabase/supabase-js";
import type { Database } from "../types/database";
import { requireSupabase, supabase } from "./supabase";

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];

export interface SignUpResult {
  user: User | null;
  session: Session | null;
  needsEmailConfirmation: boolean;
}

export const signInWithEmail = async (email: string, password: string) => {
  const client = requireSupabase();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) throw error;
  return data;
};

export const signUpWithEmail = async (
  email: string,
  password: string,
  displayName?: string,
): Promise<SignUpResult> => {
  const client = requireSupabase();
  const trimmedName = displayName?.trim();

  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: trimmedName
      ? {
          data: {
            display_name: trimmedName,
          },
        }
      : undefined,
  });

  if (error) throw error;

  return {
    user: data.user,
    session: data.session,
    needsEmailConfirmation: Boolean(data.user && !data.session),
  };
};

export const signOutAccount = async () => {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
};

export const fetchOwnProfile = async (
  userId: string,
): Promise<Profile | null> => {
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  return data;
};

export const getAuthErrorMessage = (error: unknown): string => {
  if (error && typeof error === "object" && "message" in error) {
    const authError = error as Partial<AuthError>;
    const message =
      typeof authError.message === "string" ? authError.message : "";

    if (/invalid login credentials/i.test(message)) {
      return "Incorrect email or password.";
    }
    if (/email not confirmed/i.test(message)) {
      return "Please confirm your email address before signing in.";
    }
    if (/user already registered/i.test(message)) {
      return "An account with this email already exists. Try signing in instead.";
    }
    if (/password should be at least/i.test(message)) {
      return message;
    }
    if (message) return message;
  }

  return "Something went wrong. Please try again.";
};
