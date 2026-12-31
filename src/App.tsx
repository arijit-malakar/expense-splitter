import { useLedgerStore } from "./store/useLedgerStore";
import { useModalActions } from "./store/selectors";
import { AppShell } from "./ui/AppShell";
import { GroupHeader } from "./features/groups/GroupHeader";
import { SidebarNav } from "./features/groups/SidebarNav";
import { MobileTopBar } from "./features/groups/MobileTopBar";
import { ActivityFeed } from "./features/activity/ActivityFeed";
import { BalancesPanel } from "./features/balances/BalancesPanel";
import { MobileGroupSwitcher } from "./features/groups/MobileGroupSwitcher";
import { AddExpenseModal } from "./features/expenses/AddExpenseModal";
import { SettleUpModal } from "./features/balances/SettleUpModal";
import { NewGroupModal } from "./features/groups/NewGroupModal";
import { GroupSettingsModal } from "./features/groups/GroupSettingsModal";
import { AcceptInviteModal } from "./features/groups/AcceptInviteModal";
import { AuthModal } from "./features/auth/AuthModal";
import { ConfirmDialog } from "./ui/ConfirmDialog";
import { Button } from "./ui/Button";
import { useGroupsSync } from "./features/groups/useGroupsSync";
import { useGroupsQuery } from "./features/groups/useGroups";

export default function App() {
  useGroupsSync();
  const { data: groups = [], isPending, isError, refetch } = useGroupsQuery();
  const hasGroups = groups.length > 0;
  const confirmDialog = useLedgerStore((state) => state.confirmDialog);
  const closeConfirm = useLedgerStore((state) => state.closeConfirm);
  const { openModal } = useModalActions();

  return (
    <>
      <AppShell mobileTopBar={<MobileTopBar />} sidebar={<SidebarNav />}>
        {isPending ? (
          <div className="flex flex-1 items-center justify-center py-12">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Loading groups…
            </p>
          </div>
        ) : isError ? (
          <div className="flex flex-1 items-center justify-center py-12">
            <div className="max-w-sm w-full rounded-2xl border border-rose-500/30 bg-rose-50/70 p-6 text-center space-y-4 dark:bg-rose-500/10">
              <div className="space-y-1">
                <h1 className="text-lg font-semibold text-rose-700 dark:text-rose-300">
                  Could not load groups
                </h1>
                <p className="text-sm text-rose-700/80 dark:text-rose-300/80">
                  Something went wrong while loading your data.
                </p>
              </div>
              <Button variant="secondary" size="md" onClick={() => refetch()}>
                Try again
              </Button>
            </div>
          </div>
        ) : hasGroups ? (
          <>
            <GroupHeader />
            <div className="grid grid-cols-1 lg:grid-cols-12 items-start gap-6 md:gap-4">
              <ActivityFeed />
              <BalancesPanel />
            </div>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center py-12">
            <div className="max-w-sm w-full rounded-2xl border border-slate-200 bg-slate-100/75 p-6 text-center space-y-4 dark:border-slate-800/80 dark:bg-slate-900/50">
              <div className="space-y-1">
                <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  No groups yet
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Create a group to start tracking shared expenses and balances.
                </p>
              </div>
              <Button
                variant="primary"
                size="md"
                onClick={() => openModal({ type: "new-group" })}
              >
                Create group
              </Button>
            </div>
          </div>
        )}
      </AppShell>

      <MobileGroupSwitcher />
      <AddExpenseModal />
      <SettleUpModal />
      <NewGroupModal />
      <GroupSettingsModal />
      <AcceptInviteModal />
      <AuthModal />

      <ConfirmDialog
        isOpen={confirmDialog !== null}
        onClose={closeConfirm}
        title={confirmDialog?.title ?? ""}
        message={confirmDialog?.message ?? ""}
        note={confirmDialog?.note}
        confirmLabel={confirmDialog?.confirmLabel}
        cancelLabel={confirmDialog?.cancelLabel}
        variant={confirmDialog?.variant}
        onConfirm={() => confirmDialog?.onConfirm()}
      />
    </>
  );
}
