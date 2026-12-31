import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { groupQueryKey } from "./useGroups";
import {
  acceptGroupInvite,
  getInviteErrorMessage,
  previewGroupInvite,
  type GroupInvitePreview,
} from "../../services/invites";
import { useAuthState, useModalActions } from "../../store/selectors";
import { useLedgerStore } from "../../store/useLedgerStore";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { formatDate } from "../../utils/formatters";
import { cx } from "../../utils/helpers";
import { STATUS_TONES } from "../../utils/statusStyles";

const readInviteTokenFromUrl = (): string | null => {
  if (typeof window === "undefined") return null;
  const token = new URLSearchParams(window.location.search)
    .get("invite")
    ?.trim();
  return token ? token : null;
};

const clearInviteTokenFromUrl = () => {
  const url = new URL(window.location.href);
  url.searchParams.delete("invite");
  window.history.replaceState({}, "", url.toString());
};

export function AcceptInviteModal() {
  const queryClient = useQueryClient();
  const { user, isLoading: isAuthLoading, isConfigured } = useAuthState();
  const { openModal } = useModalActions();
  const isAuthModalOpen = useLedgerStore(
    (state) => state.activeModal?.type === "auth",
  );

  const [inviteToken, setInviteToken] = useState<string | null>(
    readInviteTokenFromUrl,
  );
  const [previewState, setPreviewState] = useState<{
    key: string;
    preview: GroupInvitePreview | null;
    error: string | null;
  } | null>(null);
  const [isAccepting, setIsAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [joinedGroupName, setJoinedGroupName] = useState<string | null>(null);

  const userId = user?.id ?? null;
  const requestKey = inviteToken && userId ? `${inviteToken}:${userId}` : null;

  useEffect(() => {
    if (!inviteToken || !userId || !requestKey || !isConfigured) return;

    let active = true;

    previewGroupInvite(inviteToken)
      .then((preview) => {
        if (!active) return;
        setPreviewState({ key: requestKey, preview, error: null });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setPreviewState({
          key: requestKey,
          preview: null,
          error: getInviteErrorMessage(error),
        });
      });

    return () => {
      active = false;
    };
  }, [inviteToken, userId, requestKey, isConfigured]);

  if (!inviteToken || isAuthModalOpen) return null;

  const dismiss = () => {
    clearInviteTokenFromUrl();
    setInviteToken(null);
    setAcceptError(null);
    setJoinedGroupName(null);
  };

  if (joinedGroupName) {
    return (
      <Dialog
        isOpen
        onClose={dismiss}
        title="Joined group"
        description={`You are now a member of ${joinedGroupName}.`}
        footer={
          <div className="flex w-full justify-end">
            <Button variant="primary" size="md" onClick={dismiss}>
              Done
            </Button>
          </div>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          You&apos;re all set! Your membership has been saved.
        </p>
      </Dialog>
    );
  }

  if (isAuthLoading) {
    return null;
  }

  if (!user) {
    return (
      <Dialog
        isOpen
        onClose={dismiss}
        title="Group invitation"
        description="Sign in to view invite details and join this group."
        footer={
          <div className="flex w-full items-center justify-end gap-2">
            <Button variant="ghost" size="md" onClick={dismiss}>
              Dismiss
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={!isConfigured}
              onClick={() => openModal({ type: "auth" })}
            >
              Sign in to join
            </Button>
          </div>
        }
      >
        {!isConfigured ? (
          <p className={cx("text-xs", STATUS_TONES.warning)}>
            Joining groups is currently unavailable. Please try again later.
          </p>
        ) : (
          <p className="text-sm text-slate-600 dark:text-slate-300">
            For privacy, invite details are only shown after you sign in. Your
            invite link will stay ready right after signing in.
          </p>
        )}
      </Dialog>
    );
  }

  const currentPreview =
    previewState && previewState.key === requestKey ? previewState : null;
  const isLoadingPreview = currentPreview === null;
  const preview = currentPreview?.preview ?? null;
  const previewError = currentPreview?.error ?? null;

  const handleAccept = async () => {
    if (!preview || isAccepting) return;

    setAcceptError(null);
    setIsAccepting(true);

    try {
      const joinedGroupId = await acceptGroupInvite(inviteToken);
      await queryClient.invalidateQueries({ queryKey: groupQueryKey(user.id) });
      useLedgerStore.getState().setActiveGroupId(joinedGroupId);
      clearInviteTokenFromUrl();
      setJoinedGroupName(preview.groupName);
    } catch (error) {
      setAcceptError(getInviteErrorMessage(error));
    } finally {
      setIsAccepting(false);
    }
  };

  return (
    <Dialog
      isOpen
      onClose={dismiss}
      title="Group invitation"
      description={
        preview ? `You're invited to join ${preview.groupName}.` : undefined
      }
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <Button
            variant="ghost"
            size="md"
            onClick={dismiss}
            disabled={isAccepting}
          >
            {previewError ? "Close" : "Cancel"}
          </Button>
          {preview && (
            <Button
              variant="primary"
              size="md"
              isLoading={isAccepting}
              onClick={handleAccept}
            >
              Join group
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-3">
        {isLoadingPreview && (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Loading invite details…
          </p>
        )}

        {previewError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
          >
            {previewError}
          </div>
        )}

        {preview && (
          <div className="space-y-1.5 rounded-lg border border-slate-200/80 bg-slate-50/80 p-3 text-sm dark:border-slate-800 dark:bg-slate-900/50">
            <p className="font-medium text-slate-900 dark:text-slate-100">
              {preview.groupName}
            </p>
            {preview.memberName && (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                You will claim the existing member{" "}
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {preview.memberName}
                </span>
                .
              </p>
            )}
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Expires {formatDate(preview.expiresAt)}
            </p>
          </div>
        )}

        {acceptError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
          >
            {acceptError}
          </div>
        )}
      </div>
    </Dialog>
  );
}
