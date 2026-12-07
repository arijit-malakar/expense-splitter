import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type SubmitEvent,
} from "react";
import type { Group, Member } from "../../types";
import { useLedgerStore } from "../../store/useLedgerStore";
import { useModalActions } from "../../store/selectors";
import { Input } from "../../ui/Input";
import { Dialog } from "../../ui/Dialog";
import { Button } from "../../ui/Button";
import { Avatar } from "../../ui/Avatar";
import { AVATAR_PALETTE, getAvatarColor } from "../../utils/avatar";
import { cx } from "../../utils/helpers";

interface FormErrors {
  name?: string;
  member?: string;
}

interface MemberChipProps {
  member: Member;
  isYou: boolean;
  onRemove?: () => void;
}

interface NewGroupFormProps {
  formId: string;
  groups: Group[];
  currentUserId: string;
  onSave: (payload: {
    name: string;
    description?: string;
    members: Member[];
  }) => void;
}

const MEMBER_CHIP_BASE =
  "inline-flex items-center gap-1.5 rounded-full border py-1 pl-1.5 text-xs font-medium";

const createRawMemberId = () =>
  `m-${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;

const pickUncollidingId = (
  baseId: string,
  blockedColors: ReadonlySet<string>,
): string | null => {
  if (blockedColors.size >= AVATAR_PALETTE.length) return null;
  if (!blockedColors.has(getAvatarColor(baseId))) return baseId;

  for (let i = 0; i < AVATAR_PALETTE.length * 4; i++) {
    const candidate = `${baseId}-${i}`;
    if (!blockedColors.has(getAvatarColor(candidate))) {
      return candidate;
    }
  }
  return null;
};

const createUniqueMemberId = (
  rosterUsedColors: ReadonlySet<string>,
  preferredExcludedColors: ReadonlySet<string>,
): string => {
  const baseId = createRawMemberId();
  return (
    pickUncollidingId(baseId, preferredExcludedColors) ??
    pickUncollidingId(baseId, rosterUsedColors) ??
    baseId
  );
};

const resolveCurrentUserName = (groups: Group[], currentUserId: string) => {
  for (const group of groups) {
    const match = group.members.find((m) => m.id === currentUserId);
    if (match?.name.trim()) return match.name.trim();
  }
  return "You";
};

const getKnownContacts = (groups: Group[], currentUserId: string): Member[] => {
  const seenIds = new Set<string>([currentUserId]);
  const seenNames = new Set<string>();
  const contacts: Member[] = [];

  for (const group of groups) {
    for (const member of group.members) {
      const normalizedName = member.name.trim().toLowerCase();
      if (
        !normalizedName ||
        seenIds.has(member.id) ||
        seenNames.has(normalizedName)
      ) {
        continue;
      }
      seenIds.add(member.id);
      seenNames.add(normalizedName);
      contacts.push({ id: member.id, name: member.name.trim() });
    }
  }

  return contacts;
};

function MemberChip({ member, isYou, onRemove }: MemberChipProps) {
  return (
    <li
      className={cx(
        MEMBER_CHIP_BASE,
        "border-slate-200 text-slate-800 dark:border-slate-700/80 dark:text-slate-200",
        isYou
          ? "pr-2.5 bg-slate-100/90 dark:bg-slate-800/80"
          : "pr-1.5 bg-white shadow-2xs dark:bg-slate-900 dark:shadow-none",
      )}
    >
      <Avatar name={member.name} seed={member.id} size="sm" />
      <span>{member.name}</span>
      {isYou ? (
        member.name !== "You" && (
          <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
            (You)
          </span>
        )
      ) : (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${member.name}`}
          className="grid size-4 place-items-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <svg
            className="size-3"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="m6 6 8 8m0-8-8 8"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      )}
    </li>
  );
}

function NewGroupForm({
  formId,
  groups,
  currentUserId,
  onSave,
}: NewGroupFormProps) {
  const descriptionId = useId();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [memberDraft, setMemberDraft] = useState("");
  const [addedMembers, setAddedMembers] = useState<Member[]>([]);
  const [errors, setErrors] = useState<FormErrors>({});

  const nameRef = useRef<HTMLInputElement>(null);
  const memberInputRef = useRef<HTMLInputElement>(null);

  const currentUser: Member = {
    id: currentUserId,
    name: resolveCurrentUserName(groups, currentUserId),
  };

  const allRosterMembers: Member[] = [currentUser, ...addedMembers];
  const rosterNamesLower = new Set(
    allRosterMembers.map((m) => m.name.trim().toLowerCase()),
  );
  const rosterIds = new Set(allRosterMembers.map((m) => m.id));

  const quickAddContacts = getKnownContacts(groups, currentUserId).filter(
    (contact) =>
      !rosterIds.has(contact.id) &&
      !rosterNamesLower.has(contact.name.toLowerCase()),
  );

  const rosterUsedColors = new Set(
    allRosterMembers.map((m) => getAvatarColor(m.id)),
  );
  const preferredExcludedColors = new Set([
    ...rosterUsedColors,
    ...quickAddContacts.map((c) => getAvatarColor(c.id)),
  ]);

  const resolveMemberToAdd = (trimmedName: string): Member => {
    const knownMatch = quickAddContacts.find(
      (contact) => contact.name.toLowerCase() === trimmedName.toLowerCase(),
    );
    if (knownMatch) return knownMatch;

    return {
      id: createUniqueMemberId(rosterUsedColors, preferredExcludedColors),
      name: trimmedName,
    };
  };

  const clearError = (field: keyof FormErrors) => {
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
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

    setAddedMembers((prev) => [...prev, resolveMemberToAdd(trimmed)]);
    setMemberDraft("");
    clearError("member");
    memberInputRef.current?.focus();
  };

  const handleQuickAddContact = (contact: Member) => {
    if (
      rosterIds.has(contact.id) ||
      rosterNamesLower.has(contact.name.toLowerCase())
    ) {
      return;
    }
    setAddedMembers((prev) => [...prev, contact]);
    clearError("member");
  };

  const handleRemoveMember = (memberId: string) => {
    setAddedMembers((prev) => prev.filter((m) => m.id !== memberId));
    clearError("member");
  };

  const handleMemberKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleAddTypedMember();
    }
  };

  const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const nextErrors: FormErrors = {};

    const trimmedName = name.trim();
    if (!trimmedName) {
      nextErrors.name = "Enter a group name";
    }

    let finalMembers = [...allRosterMembers];
    const pendingMember = memberDraft.trim();

    if (pendingMember) {
      if (rosterNamesLower.has(pendingMember.toLowerCase())) {
        nextErrors.member = `"${pendingMember}" is already in this group`;
      } else {
        finalMembers = [...finalMembers, resolveMemberToAdd(pendingMember)];
      }
    }

    if (!nextErrors.member && finalMembers.length < 2) {
      nextErrors.member = "Add at least one other member";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      if (nextErrors.name) {
        nameRef.current?.focus();
      } else if (nextErrors.member) {
        memberInputRef.current?.focus();
      }
      return;
    }

    const trimmedDescription = description.trim();
    onSave({
      name: trimmedName,
      description: trimmedDescription || undefined,
      members: finalMembers,
    });
  };

  return (
    <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
      <Input
        ref={nameRef}
        label="Group name"
        placeholder="e.g., Weekend in Lisbon"
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          clearError("name");
        }}
        error={errors.name}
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
          onChange={(e) => setDescription(e.target.value)}
          className={cx(
            "w-full min-h-15 field-sizing-content max-h-36 px-3 py-2 rounded-lg border text-base md:text-sm bg-white text-slate-900 placeholder:text-slate-400 transition-colors",
            "border-slate-300/90 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20",
            "dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500 dark:border-slate-700/80 dark:focus:border-blue-400",
          )}
        />
      </div>

      <div className="space-y-2.5">
        <div className="flex items-end gap-2">
          <Input
            ref={memberInputRef}
            label="Members"
            placeholder="e.g., Brian Jones"
            value={memberDraft}
            onChange={(e) => {
              setMemberDraft(e.target.value);
              clearError("member");
            }}
            onKeyDown={handleMemberKeyDown}
            error={errors.member}
            className="flex-1 min-w-0"
          />
          <Button
            variant="secondary"
            size="md"
            onClick={handleAddTypedMember}
            className={cx(
              "h-10.5 md:h-10 shrink-0",
              errors.member && "self-start mt-5.5",
            )}
          >
            Add
          </Button>
        </div>

        {/* Selected member chips */}
        <ul aria-label="Group members" className="flex flex-wrap gap-1.5">
          {allRosterMembers.map((member) => {
            const isYou = member.id === currentUserId;
            return (
              <MemberChip
                key={member.id}
                member={member}
                isYou={isYou}
                onRemove={
                  isYou ? undefined : () => handleRemoveMember(member.id)
                }
              />
            );
          })}
        </ul>

        {/* Quick-add contacts from existing groups */}
        {quickAddContacts.length > 0 && (
          <div className="space-y-1.5 pt-0.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Quick add from your groups
            </p>
            <div className="flex flex-wrap gap-1.5">
              {quickAddContacts.map((contact) => (
                <button
                  key={contact.id}
                  type="button"
                  onClick={() => handleQuickAddContact(contact)}
                  className={cx(
                    MEMBER_CHIP_BASE,
                    "border-dashed border-slate-300 bg-transparent pr-2.5 text-slate-600 transition-colors hover:border-slate-400 hover:bg-slate-100/70 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-800/60 dark:hover:text-slate-100",
                  )}
                >
                  <Avatar name={contact.name} seed={contact.id} size="sm" />
                  <span>{contact.name}</span>
                  <span
                    aria-hidden="true"
                    className="text-slate-400 dark:text-slate-500"
                  >
                    +
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </form>
  );
}

export function NewGroupModal() {
  const groups = useLedgerStore((state) => state.groups);
  const currentUserId = useLedgerStore((state) => state.currentUserId);
  const isOpen = useLedgerStore(
    (state) => state.activeModal?.type === "new-group",
  );
  const addGroup = useLedgerStore((state) => state.addGroup);
  const { closeModal } = useModalActions();

  const formId = useId();

  const handleSave = (payload: {
    name: string;
    description?: string;
    members: Member[];
  }) => {
    addGroup(payload);
    closeModal();
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={closeModal}
      title="New group"
      description="Create a group to split expenses with others"
      size="md"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={closeModal}>
            Cancel
          </Button>
          <Button type="submit" form={formId} size="sm">
            Create group
          </Button>
        </>
      }
    >
      <NewGroupForm
        formId={formId}
        groups={groups}
        currentUserId={currentUserId}
        onSave={handleSave}
      />
    </Dialog>
  );
}
