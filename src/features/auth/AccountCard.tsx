import { useState } from "react";
import { getAuthErrorMessage } from "../../services/auth";
import { useAuthState, useModalActions } from "../../store/selectors";
import { useProfileQuery } from "./useProfileQuery";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { cx } from "../../utils/helpers";
import { STATUS_TONES } from "../../utils/statusStyles";

interface AccountCardProps {
  onNavigate?: () => void;
}

export function AccountCard({ onNavigate }: AccountCardProps) {
  const { user, isLoading, isConfigured, signOut } = useAuthState();
  const { data: profile } = useProfileQuery(user?.id);
  const { openModal } = useModalActions();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="px-2 py-1.5 text-xs text-slate-500 dark:text-slate-400">
        Checking session…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white/60 px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
            Guest mode
          </p>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            Saved on this device
          </p>
        </div>
        <Button
          variant="secondary"
          size="xs"
          disabled={!isConfigured}
          title={
            isConfigured
              ? "Sign in to your account"
              : "Sign-in is currently unavailable"
          }
          onClick={() => {
            onNavigate?.();
            openModal({ type: "auth" });
          }}
        >
          Sign in
        </Button>
      </div>
    );
  }

  const displayName =
    profile?.display_name ??
    (typeof user.user_metadata?.display_name === "string"
      ? user.user_metadata.display_name
      : undefined) ??
    user.email?.split("@")[0] ??
    "Account";

  const handleSignOut = async () => {
    setSignOutError(null);
    setIsSigningOut(true);
    try {
      await signOut();
    } catch (error) {
      setSignOutError(getAuthErrorMessage(error));
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <div className="space-y-1.5 rounded-lg border border-slate-200/80 bg-white/60 px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900/50">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Avatar
            name={displayName}
            seed={profile?.avatar_seed ?? user.id}
            size="sm"
          />
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
              {displayName}
            </p>
            {user.email && (
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {user.email}
              </p>
            )}
          </div>
        </div>
        <Button
          variant="ghost"
          size="xs"
          isLoading={isSigningOut}
          onClick={handleSignOut}
        >
          Sign out
        </Button>
      </div>

      {signOutError && (
        <p role="alert" className={cx("text-[11px]", STATUS_TONES.danger)}>
          {signOutError}
        </p>
      )}
    </div>
  );
}
