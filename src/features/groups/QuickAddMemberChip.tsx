import type { Member } from "../../types";
import { Avatar } from "../../ui/Avatar";

interface QuickAddMemberChipProps {
  member: Member;
  tag?: string;
  onSelect: (member: Member) => void;
}

export function QuickAddMemberChip({
  member,
  tag,
  onSelect,
}: QuickAddMemberChipProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect(member)}
      className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-slate-300 bg-transparent py-1 pl-1.5 pr-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-400 hover:bg-slate-100/70 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-800/60 dark:hover:text-slate-100"
    >
      <Avatar name={member.name} seed={member.id} size="sm" />
      <span>{member.name}</span>
      {tag && (
        <span className="text-[10px] font-normal text-slate-400 dark:text-slate-500">
          {tag}
        </span>
      )}
      <span aria-hidden="true" className="text-slate-400 dark:text-slate-500">
        +
      </span>
    </button>
  );
}
