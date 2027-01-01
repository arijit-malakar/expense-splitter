import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  type SubmitEvent,
} from "react";
import type { Group, Member, NetBalances } from "../../types";
import { useLedgerStore } from "../../store/useLedgerStore";
import { useActiveGroup, useGroupsQuery, useGroupsScope } from "./useGroups";
import { useUpdateGroup } from "./useUpdateGroup";
import { useDeleteGroup } from "./useDeleteGroup";
import {
  useCreateGroupInvite,
  usePendingGroupInvites,
  useRevokeGroupInvite,
} from "./useGroupInvites";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Input } from "../../ui/Input";
import { QuickAddMemberChip } from "./QuickAddMemberChip";
import { getGroupNetBalances } from "../../utils/calculations";
import {
  createUniqueMemberId,
  getCurrentUserId,
  getQuickAddContacts,
  getReferencedMemberIds,
  MIN_GROUP_MEMBERS,
} from "../../utils/members";
import {
  formatCountLabel,
  formatDate,
  formatSignedBalance,
} from "../../utils/formatters";
import { getAvatarColor } from "../../utils/avatar";
import { getBalanceTextClass } from "../../utils/balanceStyles";
import { cx, getErrorMessage, toCents } from "../../utils/helpers";
import { buildInviteUrl, getInviteErrorMessage } from "../../services/invites";

type SettingsTab = "general" | "members" | "danger";

interface FormErrors {
  name?: string;
  member?: string;
}

interface DraftSnapshot {
  name: string;
  description: string;
  members: Member[];
  memberDraft: string;
}

interface GroupSettingsPayload {
  name: string;
  description?: string;
  members: Member[];
  formerMembers?: Member[];
}

interface GroupSettingsFormProps {
  formId: string;
  group: Group;
  isDirty: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onSave: (payload: GroupSettingsPayload) => void;
  onRequestDelete: (hasUnsettledBalances: boolean) => void;
}

interface TabPanelBaseProps {
  panelId: string;
  tabId: string;
  isActive: boolean;
}

interface TabPanelProps {
  id: string;
  labelledBy: string;
  isActive: boolean;
  children: ReactNode;
}

interface GeneralTabProps extends TabPanelBaseProps {
  name: string;
  description: string;
  nameError?: string;
  nameRef: Ref<HTMLInputElement>;
  onNameChange: (nextName: string) => void;
  onDescriptionChange: (nextDescription: string) => void;
}

interface RosterMemberRowProps {
  member: Member;
  isYou: boolean;
  isExisting: boolean;
  balance: number;
  belowMinMembers: boolean;
  canInvite: boolean;
  isInviting: boolean;
  isInviteCopied: boolean;
  isInviteDisabled: boolean;
  onInvite: (memberId: string) => void;
  onRemove: (memberId: string) => void;
}

interface GroupInvitesSectionProps {
  group: Group;
  isActive: boolean;
  invitingKey: string | null;
  copiedKey: string | null;
  error: string | null;
  onError: (message: string | null) => void;
  onCreateOpenInvite: () => void;
  onCopyUrl: (key: string, url: string) => void;
}

interface MembersTabProps extends TabPanelBaseProps {
  group: Group;
  isRemote: boolean;
  invitingKey: string | null;
  copiedKey: string | null;
  inviteError: string | null;
  onInviteError: (message: string | null) => void;
  onCreateInvite: (memberId?: string) => void;
  onCopyInviteUrl: (key: string, url: string) => void;
  currentUserId: string;
  draftMembers: readonly Member[];
  existingMemberIds: ReadonlySet<string>;
  persistedFormerIds: ReadonlySet<string>;
  netBalances: NetBalances;
  quickAddContacts: readonly Member[];
  memberDraft: string;
  memberError?: string;
  memberInputRef: Ref<HTMLInputElement>;
  onMemberDraftChange: (nextDraft: string) => void;
  onMemberKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
  onAddTypedMember: () => void;
  onQuickAddContact: (contact: Member) => void;
  onRemoveMember: (memberId: string) => void;
}

interface DangerZoneTabProps extends TabPanelBaseProps {
  groupName: string;
  expenseCount: number;
  settlementCount: number;
  hasUnsettledBalances: boolean;
  onRequestDelete: () => void;
}

const INVITE_COPIED_FEEDBACK_MS = 2000;

const TAB_TONES = {
  default: {
    active:
      "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100 dark:shadow-none",
    inactive:
      "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200",
  },
  danger: {
    active:
      "bg-white text-rose-600 shadow-xs dark:bg-slate-800 dark:text-rose-400 dark:shadow-none",
    inactive:
      "text-slate-600 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400",
  },
} as const;

const computeNextFormerMembers = (
  group: Group,
  finalMembers: readonly Member[],
): Member[] | undefined => {
  const finalMemberIds = new Set(finalMembers.map((m) => m.id));
  const referencedIds = getReferencedMemberIds(group);

  const retainedFormer = (group.formerMembers ?? []).filter(
    (m) => !finalMemberIds.has(m.id),
  );
  const newlyRemovedWithHistory = group.members.filter(
    (m) => !finalMemberIds.has(m.id) && referencedIds.has(m.id),
  );

  const seenIds = new Set<string>();
  const combined: Member[] = [];
  for (const member of [...retainedFormer, ...newlyRemovedWithHistory]) {
    if (seenIds.has(member.id)) continue;
    seenIds.add(member.id);
    combined.push(member);
  }

  return combined.length > 0 ? combined : undefined;
};

function TabPanel({ id, labelledBy, isActive, children }: TabPanelProps) {
  return (
    <div
      id={id}
      role="tabpanel"
      aria-labelledby={labelledBy}
      inert={!isActive}
      className={cx(
        "col-start-1 row-start-1 self-start space-y-4",
        !isActive && "invisible",
      )}
    >
      {children}
    </div>
  );
}

function GeneralTab({
  panelId,
  tabId,
  isActive,
  name,
  description,
  nameError,
  nameRef,
  onNameChange,
  onDescriptionChange,
}: GeneralTabProps) {
  const descriptionId = useId();

  return (
    <TabPanel id={panelId} labelledBy={tabId} isActive={isActive}>
      <Input
        ref={nameRef}
        label="Group name"
        placeholder="e.g., Trip to Japan"
        value={name}
        onChange={(e) => onNameChange(e.target.value)}
        error={nameError}
      />

      <div className="space-y-1.5">
        <label
          htmlFor={descriptionId}
          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
        >
          Description{" "}
          <span className="font-normal text-slate-400 dark:text-slate-500">
            (optional)
          </span>
        </label>
        <textarea
          id={descriptionId}
          rows={2}
          placeholder="What are you splitting? Flights, dinners, shared bills..."
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
          className={cx(
            "w-full min-h-15 field-sizing-content max-h-36 px-3 py-2 rounded-lg border text-base md:text-sm bg-white text-slate-900 placeholder:text-slate-400 transition-colors",
            "border-slate-300/90 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20",
            "dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500 dark:border-slate-700/80 dark:focus:border-blue-400",
          )}
        />
      </div>
    </TabPanel>
  );
}

function RosterMemberRow({
  member,
  isYou,
  isExisting,
  balance,
  belowMinMembers,
  canInvite,
  isInviting,
  isInviteCopied,
  isInviteDisabled,
  onInvite,
  onRemove,
}: RosterMemberRowProps) {
  const balanceCents = toCents(balance);
  const hasBalance = balanceCents !== 0;
  const canRemove = !isYou && !hasBalance && !belowMinMembers;

  let statusReason: string | null = null;
  if (!isYou) {
    if (hasBalance) {
      statusReason = "Settle balance to remove";
    } else if (belowMinMembers) {
      statusReason = `Min ${MIN_GROUP_MEMBERS} members`;
    }
  }

  return (
    <li className="flex items-center justify-between gap-2.5 px-3 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <Avatar name={member.name} seed={member.id} size="md" />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
              {member.name}
            </span>
            {isYou && (
              <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
                (You)
              </span>
            )}
            {!isExisting && (
              <span className="shrink-0 rounded-full bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-medium text-blue-600 dark:text-blue-400">
                New
              </span>
            )}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            <span
              className={cx(
                "font-mono font-medium",
                getBalanceTextClass(balance),
              )}
            >
              {formatSignedBalance(balance)}
            </span>
            {statusReason && <span> · {statusReason}</span>}
          </p>
        </div>
      </div>

      {isYou ? (
        <span className="shrink-0 px-2 text-[11px] font-medium text-slate-400 dark:text-slate-500">
          Locked
        </span>
      ) : (
        <div className="flex shrink-0 items-center gap-1.5">
          {canInvite && (
            <Button
              variant="secondary"
              size="xs"
              isLoading={isInviting}
              disabled={isInviteDisabled}
              onClick={() => onInvite(member.id)}
              aria-label={`Invite ${member.name}`}
            >
              {isInviteCopied ? "Copied" : "Invite"}
            </Button>
          )}
          <Button
            variant="danger-subtle"
            size="xs"
            disabled={!canRemove}
            onClick={() => onRemove(member.id)}
            aria-label={`Remove ${member.name}`}
            className="shrink-0"
          >
            Remove
          </Button>
        </div>
      )}
    </li>
  );
}

function GroupInvitesSection({
  group,
  isActive,
  invitingKey,
  copiedKey,
  error,
  onError,
  onCreateOpenInvite,
  onCopyUrl,
}: GroupInvitesSectionProps) {
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const { mutateAsync: revokeInvite } = useRevokeGroupInvite(group.id);

  const {
    data: invites = [],
    isPending,
    isError,
  } = usePendingGroupInvites(group.id, isActive);

  const handleRevoke = async (inviteId: string) => {
    if (revokingId) return;
    onError(null);
    setRevokingId(inviteId);

    try {
      await revokeInvite(inviteId);
    } catch (err) {
      onError(getInviteErrorMessage(err));
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="space-y-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Invite links
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Share a single-use link to add someone to this group.
          </p>
        </div>
        <Button
          variant="secondary"
          size="xs"
          isLoading={invitingKey === "open"}
          disabled={invitingKey !== null}
          onClick={onCreateOpenInvite}
          className="shrink-0"
        >
          {copiedKey === "open" ? "Copied" : "Copy invite link"}
        </Button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {error}
        </p>
      )}

      {isPending ? (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Loading pending invites…
        </p>
      ) : isError ? (
        <p className="text-[11px] text-rose-600 dark:text-rose-400">
          Could not load pending invites.
        </p>
      ) : (
        invites.length > 0 && (
          <ul
            aria-label="Pending invites"
            className="max-h-40 overflow-y-auto divide-y divide-slate-200/80 rounded-xl border border-slate-200 bg-white/80 dark:divide-slate-800/80 dark:border-slate-800 dark:bg-slate-950/40"
          >
            {invites.map((invite) => {
              const targetName = invite.member_id
                ? (group.members.find((m) => m.id === invite.member_id)?.name ??
                  "Existing member")
                : "Anyone with link";

              return (
                <li
                  key={invite.id}
                  className="flex items-center justify-between gap-2 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                      {targetName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Expires {formatDate(invite.expires_at)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="xs"
                      aria-label={`Copy invite link for ${targetName}`}
                      onClick={() =>
                        onCopyUrl(invite.id, buildInviteUrl(invite.token))
                      }
                    >
                      {copiedKey === invite.id ? "Copied" : "Copy"}
                    </Button>
                    <Button
                      variant="danger-subtle"
                      size="xs"
                      aria-label={`Revoke invite for ${targetName}`}
                      isLoading={revokingId === invite.id}
                      disabled={revokingId !== null}
                      onClick={() => void handleRevoke(invite.id)}
                    >
                      Revoke
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )
      )}
    </div>
  );
}

function MembersTab({
  panelId,
  tabId,
  isActive,
  group,
  isRemote,
  invitingKey,
  copiedKey,
  inviteError,
  onInviteError,
  onCreateInvite,
  onCopyInviteUrl,
  currentUserId,
  draftMembers,
  existingMemberIds,
  persistedFormerIds,
  netBalances,
  quickAddContacts,
  memberDraft,
  memberError,
  memberInputRef,
  onMemberDraftChange,
  onMemberKeyDown,
  onAddTypedMember,
  onQuickAddContact,
  onRemoveMember,
}: MembersTabProps) {
  const belowMinMembers = draftMembers.length <= MIN_GROUP_MEMBERS;
  const linkedMemberIds = new Set(
    group.members.filter((m) => Boolean(m.userId)).map((m) => m.id),
  );

  return (
    <TabPanel id={panelId} labelledBy={tabId} isActive={isActive}>
      <div className="space-y-2.5">
        <div className="flex items-end gap-2">
          <Input
            ref={memberInputRef}
            label="Add member"
            placeholder="e.g., Brian Jones"
            value={memberDraft}
            onChange={(e) => onMemberDraftChange(e.target.value)}
            onKeyDown={onMemberKeyDown}
            error={memberError}
            className="flex-1 min-w-0"
          />
          <Button
            variant="secondary"
            size="md"
            onClick={onAddTypedMember}
            className={cx(
              "h-10.5 md:h-10 shrink-0",
              memberError && "self-start mt-5.5",
            )}
          >
            Add
          </Button>
        </div>

        {quickAddContacts.length > 0 && (
          <div className="space-y-1.5 pt-0.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Quick add
            </p>
            <div className="flex flex-wrap gap-1.5">
              {quickAddContacts.map((contact) => {
                const isFormer =
                  persistedFormerIds.has(contact.id) &&
                  !existingMemberIds.has(contact.id);
                return (
                  <QuickAddMemberChip
                    key={contact.id}
                    member={contact}
                    tag={isFormer ? "Former" : undefined}
                    onSelect={onQuickAddContact}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Current roster
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Only settled members ($0.00) can be removed
          </span>
        </div>

        <ul
          aria-label="Group members"
          className="max-h-60 overflow-y-auto divide-y divide-slate-200/80 rounded-xl border border-slate-200 bg-white/80 dark:divide-slate-800/80 dark:border-slate-800 dark:bg-slate-950/40"
        >
          {draftMembers.map((member) => {
            const isExisting = existingMemberIds.has(member.id);
            return (
              <RosterMemberRow
                key={member.id}
                member={member}
                isYou={member.id === currentUserId}
                isExisting={isExisting}
                balance={isExisting ? (netBalances[member.id] ?? 0) : 0}
                belowMinMembers={belowMinMembers}
                canInvite={
                  isRemote &&
                  isExisting &&
                  member.id !== currentUserId &&
                  !linkedMemberIds.has(member.id)
                }
                isInviting={invitingKey === member.id}
                isInviteCopied={copiedKey === member.id}
                isInviteDisabled={invitingKey !== null}
                onInvite={(memberId) => onCreateInvite(memberId)}
                onRemove={onRemoveMember}
              />
            );
          })}
        </ul>
      </div>

      {isRemote && (
        <GroupInvitesSection
          group={group}
          isActive={isActive}
          invitingKey={invitingKey}
          copiedKey={copiedKey}
          error={inviteError}
          onError={onInviteError}
          onCreateOpenInvite={() => onCreateInvite()}
          onCopyUrl={onCopyInviteUrl}
        />
      )}
    </TabPanel>
  );
}

function DangerZoneTab({
  panelId,
  tabId,
  isActive,
  groupName,
  expenseCount,
  settlementCount,
  hasUnsettledBalances,
  onRequestDelete,
}: DangerZoneTabProps) {
  return (
    <TabPanel id={panelId} labelledBy={tabId} isActive={isActive}>
      <div className="rounded-xl border border-rose-300/70 bg-rose-50/70 p-4 space-y-3 dark:border-rose-500/30 dark:bg-rose-500/10">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-rose-700 dark:text-rose-300">
            Delete group
          </h3>
          <p className="text-xs leading-relaxed text-rose-700/85 dark:text-rose-300/85">
            Permanently delete <strong>{groupName}</strong> along with its{" "}
            {formatCountLabel(expenseCount, "expense")} and{" "}
            {formatCountLabel(settlementCount, "settlement")}. This cannot be
            undone.
          </p>
          {hasUnsettledBalances && (
            <p className="text-xs font-medium text-rose-700 dark:text-rose-300">
              Note: This group has unsettled balances.
            </p>
          )}
        </div>

        <div className="flex justify-end">
          <Button variant="danger" size="sm" onClick={onRequestDelete}>
            Delete group
          </Button>
        </div>
      </div>
    </TabPanel>
  );
}

function GroupSettingsForm({
  formId,
  group,
  isDirty,
  onDirtyChange,
  onSave,
  onRequestDelete,
}: GroupSettingsFormProps) {
  const { data: groups = [] } = useGroupsQuery();
  const { userId } = useGroupsScope();
  const isRemote = userId !== null;
  const { mutateAsync: createInvite } = useCreateGroupInvite(group.id);
  const currentUserId = getCurrentUserId(group);

  const baseId = useId();

  const [activeTab, setActiveTab] = useState<SettingsTab>("general");
  const [draft, setDraft] = useState<DraftSnapshot>(() => ({
    name: group.name,
    description: group.description ?? "",
    members: group.members,
    memberDraft: "",
  }));
  const { name, description, members: draftMembers, memberDraft } = draft;
  const [errors, setErrors] = useState<FormErrors>({});

  const [invitingKey, setInvitingKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyInviteUrl = async (key: string, url: string) => {
    setInviteError(null);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, INVITE_COPIED_FEEDBACK_MS);
    } catch {
      setInviteError("Could not copy link. Please copy it manually.");
    }
  };

  const handleCreateInvite = async (memberId?: string) => {
    const key = memberId ?? "open";
    if (invitingKey !== null) return;
    setInviteError(null);
    setInvitingKey(key);

    try {
      const invite = await createInvite(memberId);
      await handleCopyInviteUrl(key, invite.url);
    } catch (err) {
      setInviteError(getInviteErrorMessage(err));
    } finally {
      setInvitingKey(null);
    }
  };

  const tabListRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const memberInputRef = useRef<HTMLInputElement>(null);

  const netBalances = getGroupNetBalances(group);
  const existingMemberIds = new Set(group.members.map((m) => m.id));
  const persistedFormerIds = new Set(
    (group.formerMembers ?? []).map((m) => m.id),
  );
  const hasUnsettledBalances =
    group.members.length >= 2 &&
    Object.values(netBalances).some((balance) => toCents(balance) !== 0);

  const draftMemberIds = new Set(draftMembers.map((m) => m.id));
  const rosterNamesLower = new Set(
    draftMembers.map((m) => m.name.trim().toLowerCase()),
  );

  const quickAddContacts = getQuickAddContacts({
    groups,
    currentUserId,
    draftMembers,
    group,
  });

  const tabs: readonly { id: SettingsTab; label: string }[] = [
    { id: "general", label: "General" },
    { id: "members", label: `Members (${draftMembers.length})` },
    { id: "danger", label: "Danger zone" },
  ];

  const isSnapshotDirty = (next: DraftSnapshot): boolean =>
    next.name.trim() !== group.name.trim() ||
    (next.description.trim() || undefined) !==
      (group.description?.trim() || undefined) ||
    next.memberDraft.trim().length > 0 ||
    next.members.length !== group.members.length ||
    next.members.some((m) => !existingMemberIds.has(m.id));

  const updateDraft = (patch: Partial<DraftSnapshot>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    onDirtyChange(isSnapshotDirty(next));
  };

  const clearError = (field: keyof FormErrors) => {
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const resolveMemberToAdd = (trimmedName: string): Member => {
    const knownMatch = quickAddContacts.find(
      (contact) =>
        contact.name.trim().toLowerCase() === trimmedName.toLowerCase(),
    );
    if (knownMatch) return knownMatch;

    const rosterUsedColors = new Set(
      draftMembers.map((m) => getAvatarColor(m.id)),
    );
    const preferredExcludedColors = new Set([
      ...rosterUsedColors,
      ...quickAddContacts.map((c) => getAvatarColor(c.id)),
    ]);

    return {
      id: createUniqueMemberId(rosterUsedColors, preferredExcludedColors),
      name: trimmedName,
    };
  };

  const handleAddTypedMember = () => {
    const trimmed = memberDraft.trim();
    if (!trimmed) {
      setErrors((prev) => ({ ...prev, member: "Enter a member name" }));
      memberInputRef.current?.focus();
      return;
    }

    if (rosterNamesLower.has(trimmed.toLowerCase())) {
      setErrors((prev) => ({
        ...prev,
        member: `"${trimmed}" is already in this group`,
      }));
      memberInputRef.current?.focus();
      return;
    }

    updateDraft({
      members: [...draftMembers, resolveMemberToAdd(trimmed)],
      memberDraft: "",
    });
    clearError("member");
    memberInputRef.current?.focus();
  };

  const handleQuickAddContact = (contact: Member) => {
    if (
      draftMemberIds.has(contact.id) ||
      rosterNamesLower.has(contact.name.trim().toLowerCase())
    ) {
      return;
    }

    updateDraft({ members: [...draftMembers, contact] });
    clearError("member");
  };

  const handleRemoveMember = (memberId: string) => {
    if (
      memberId === currentUserId ||
      draftMembers.length <= MIN_GROUP_MEMBERS
    ) {
      return;
    }
    const balanceCents = existingMemberIds.has(memberId)
      ? toCents(netBalances[memberId] ?? 0)
      : 0;
    if (balanceCents !== 0) return;

    updateDraft({ members: draftMembers.filter((m) => m.id !== memberId) });
    clearError("member");
  };

  const handleMemberKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleAddTypedMember();
    }
  };

  const handleTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") {
      nextIndex = (index + 1) % tabs.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = tabs.length - 1;
    }

    if (nextIndex === null) return;
    e.preventDefault();
    setActiveTab(tabs[nextIndex].id);
    const nextButton = tabListRef.current?.children.item(nextIndex);
    if (nextButton instanceof HTMLButtonElement) {
      nextButton.focus();
    }
  };

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isDirty) return;

    const nextErrors: FormErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) {
      nextErrors.name = "Enter a group name";
    }

    let finalMembers = [...draftMembers];
    const pendingMember = memberDraft.trim();
    if (pendingMember) {
      if (rosterNamesLower.has(pendingMember.toLowerCase())) {
        nextErrors.member = `"${pendingMember}" is already in this group`;
      } else {
        finalMembers = [...finalMembers, resolveMemberToAdd(pendingMember)];
      }
    }

    if (!nextErrors.member && finalMembers.length < MIN_GROUP_MEMBERS) {
      nextErrors.member = `Group must have at least ${MIN_GROUP_MEMBERS} members`;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      if (nextErrors.name) {
        setActiveTab("general");
        requestAnimationFrame(() => nameRef.current?.focus());
      } else if (nextErrors.member) {
        setActiveTab("members");
        requestAnimationFrame(() => memberInputRef.current?.focus());
      }
      return;
    }

    onSave({
      name: trimmedName,
      description: description.trim() || undefined,
      members: finalMembers,
      formerMembers: computeNextFormerMembers(group, finalMembers),
    });
  };

  return (
    <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
      {/* Section tabs */}
      <div
        ref={tabListRef}
        role="tablist"
        aria-label="Group settings sections"
        className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-950/60"
      >
        {tabs.map((tab, index) => {
          const isSelected = activeTab === tab.id;
          const tone = tab.id === "danger" ? "danger" : "default";
          const visualState = isSelected ? "active" : "inactive";
          return (
            <button
              key={tab.id}
              id={`${baseId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={cx(
                "rounded-lg px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer truncate",
                TAB_TONES[tone][visualState],
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="grid">
        <GeneralTab
          panelId={`${baseId}-panel-general`}
          tabId={`${baseId}-tab-general`}
          isActive={activeTab === "general"}
          name={name}
          description={description}
          nameError={errors.name}
          nameRef={nameRef}
          onNameChange={(nextName) => {
            updateDraft({ name: nextName });
            clearError("name");
          }}
          onDescriptionChange={(nextDesc) =>
            updateDraft({ description: nextDesc })
          }
        />

        <MembersTab
          panelId={`${baseId}-panel-members`}
          tabId={`${baseId}-tab-members`}
          isActive={activeTab === "members"}
          group={group}
          isRemote={isRemote}
          invitingKey={invitingKey}
          copiedKey={copiedKey}
          inviteError={inviteError}
          onInviteError={setInviteError}
          onCreateInvite={(memberId) => void handleCreateInvite(memberId)}
          onCopyInviteUrl={(key, url) => void handleCopyInviteUrl(key, url)}
          currentUserId={currentUserId}
          draftMembers={draftMembers}
          existingMemberIds={existingMemberIds}
          persistedFormerIds={persistedFormerIds}
          netBalances={netBalances}
          quickAddContacts={quickAddContacts}
          memberDraft={memberDraft}
          memberError={errors.member}
          memberInputRef={memberInputRef}
          onMemberDraftChange={(nextDraft) => {
            updateDraft({ memberDraft: nextDraft });
            clearError("member");
          }}
          onMemberKeyDown={handleMemberKeyDown}
          onAddTypedMember={handleAddTypedMember}
          onQuickAddContact={handleQuickAddContact}
          onRemoveMember={handleRemoveMember}
        />

        <DangerZoneTab
          panelId={`${baseId}-panel-danger`}
          tabId={`${baseId}-tab-danger`}
          isActive={activeTab === "danger"}
          groupName={group.name}
          expenseCount={group.expenses.length}
          settlementCount={group.settlements.length}
          hasUnsettledBalances={hasUnsettledBalances}
          onRequestDelete={() => onRequestDelete(hasUnsettledBalances)}
        />
      </div>
    </form>
  );
}

export function GroupSettingsModal() {
  const isSettingsOpen = useLedgerStore(
    (state) => state.activeModal?.type === "settings",
  );
  const currentActiveGroup = useActiveGroup();
  const activeGroup = isSettingsOpen ? currentActiveGroup : undefined;
  const closeModal = useLedgerStore((state) => state.closeModal);
  const openConfirm = useLedgerStore((state) => state.openConfirm);
  const { mutateAsync: updateGroup, isPending: isUpdating } = useUpdateGroup();
  const { mutateAsync: deleteGroup } = useDeleteGroup();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [isDirty, setIsDirty] = useState(false);
  const formId = useId();

  const handleClose = () => {
    if (isUpdating) return;
    setIsDirty(false);
    setSubmitError(null);
    closeModal();
  };

  const handleSave = async (payload: GroupSettingsPayload) => {
    if (!activeGroup || isUpdating) return;
    setSubmitError(null);

    try {
      await updateGroup({
        previousGroup: activeGroup,
        ...payload,
      });
      handleClose();
    } catch (error) {
      setSubmitError(getErrorMessage(error, "Could not save changes."));
    }
  };

  const handleRequestDelete = (hasUnsettledBalances: boolean) => {
    if (!activeGroup) return;
    const unsettledNote = hasUnsettledBalances
      ? "This group still has outstanding balances."
      : "";

    openConfirm({
      title: "Delete group",
      message: (
        <>
          Are you sure you want to permanently delete{" "}
          <strong className="text-slate-900 dark:text-slate-100">
            {activeGroup.name}
          </strong>{" "}
          and its{" "}
          <strong className="text-slate-900 dark:text-slate-100">
            {formatCountLabel(activeGroup.expenses.length, "expense")}
          </strong>{" "}
          and{" "}
          <strong className="text-slate-900 dark:text-slate-100">
            {formatCountLabel(activeGroup.settlements.length, "settlement")}
          </strong>
          ?
        </>
      ),
      note: `${unsettledNote} This action cannot be undone.`,
      confirmLabel: "Delete group",
      variant: "danger",
      onConfirm: async () => {
        await deleteGroup(activeGroup.id);
        handleClose();
      },
    });
  };

  return (
    <Dialog
      isOpen={Boolean(activeGroup)}
      onClose={handleClose}
      title="Group settings"
      description={activeGroup?.name}
      size="md"
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            disabled={isUpdating}
            onClick={handleClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            size="sm"
            disabled={!(Boolean(activeGroup) && isDirty)}
            isLoading={isUpdating}
          >
            Save changes
          </Button>
        </>
      }
    >
      {submitError && (
        <p
          role="alert"
          className="mb-3 rounded-lg border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {submitError}
        </p>
      )}
      {activeGroup && (
        <GroupSettingsForm
          key={activeGroup.id}
          formId={formId}
          group={activeGroup}
          isDirty={isDirty}
          onDirtyChange={setIsDirty}
          onSave={handleSave}
          onRequestDelete={handleRequestDelete}
        />
      )}
    </Dialog>
  );
}
