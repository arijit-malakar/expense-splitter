import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import type {
  ActivityFiltersState,
  ActivityTypeFilter,
  DatePreset,
} from "../../store/types";
import type { ExpenseCategory, Group } from "../../types";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { FilterMenu } from "./FilterMenu";
import {
  DesktopDateMenuBody,
  MoreFiltersMenuBody,
  OptionList,
  type MenuOption,
} from "./FilterMenuBodies";
import { Input } from "../../ui/Input";
import {
  formatDateFilterLabel,
  getMoreFiltersCount,
  TYPE_FILTER_OPTIONS,
} from "./activityFilters";
import { CATEGORY_LIST } from "../../utils/categories";
import {
  getReferencedFormerMembers,
  getReferencedMemberIds,
} from "../../utils/members";

const SEARCH_DEBOUNCE_MS = 200;
const DESKTOP_MEDIA_QUERY = "(min-width: 768px)";

const subscribeDesktop = (callback: () => void) => {
  const mql = window.matchMedia(DESKTOP_MEDIA_QUERY);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
};

const getDesktopSnapshot = () => window.matchMedia(DESKTOP_MEDIA_QUERY).matches;

interface ActivityFiltersPanelProps {
  panelId: string;
  isOpen: boolean;
  group: Group;
  currentUserId: string;
  filters: ActivityFiltersState;
  activeFilterCount: number;
  onSearchChange: (search: string) => void;
  onTypeChange: (type: ActivityTypeFilter) => void;
  onMemberChange: (memberId: string) => void;
  onCategoryChange: (category: ExpenseCategory | "") => void;
  onDatePresetSelect: (preset: Exclude<DatePreset, "custom">) => void;
  onApplyCustomDate: (dateFrom: string, dateTo: string) => void;
  onApplyMore: (updates: {
    category: ExpenseCategory | "";
    datePreset: DatePreset;
    dateFrom: string;
    dateTo: string;
  }) => void;
  onClearAll: () => void;
}

export function ActivityFiltersPanel({
  panelId,
  isOpen,
  group,
  currentUserId,
  filters,
  activeFilterCount,
  onSearchChange,
  onTypeChange,
  onMemberChange,
  onCategoryChange,
  onDatePresetSelect,
  onApplyCustomDate,
  onApplyMore,
  onClearAll,
}: ActivityFiltersPanelProps) {
  const isDesktop = useSyncExternalStore(subscribeDesktop, getDesktopSnapshot);
  const [searchDraft, setSearchDraft] = useState(filters.search);
  const [isSearchExpanded, setIsSearchExpanded] = useState(
    () => filters.search.trim() !== "",
  );

  const searchInputRef = useRef<HTMLInputElement>(null);
  const debounceTimerRef = useRef<number | null>(null);

  const clearDebounceTimer = () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  };

  useEffect(() => () => clearDebounceTimer(), []);

  if (!isOpen) return null;

  const referencedIds = getReferencedMemberIds(group);
  const formerMembers = getReferencedFormerMembers(group, referencedIds);

  const memberOptions: MenuOption[] = [
    { value: "", label: "All members" },
    ...group.members.map((member) => ({
      value: member.id,
      label: member.name,
      badge: member.id === currentUserId ? "(You)" : undefined,
      icon: <Avatar name={member.name} seed={member.id} size="sm" />,
    })),
    ...formerMembers.map((member) => ({
      value: member.id,
      label: member.name,
      badge: "(Former)",
      icon: <Avatar name={member.name} seed={member.id} size="sm" />,
    })),
  ];

  const isSettlementsOnly = filters.type === "settlements";
  const categoryOptions: MenuOption<ExpenseCategory | "">[] = [
    { value: "", label: "All categories" },
    ...CATEGORY_LIST.map((cat) => ({
      value: cat.id,
      label: cat.label,
      icon: cat.icon,
    })),
  ];

  const selectedType = TYPE_FILTER_OPTIONS.find(
    (opt) => opt.value === filters.type,
  );
  const selectedMember = memberOptions.find(
    (opt) => opt.value === filters.memberId,
  );
  const selectedCategory = categoryOptions.find(
    (opt) => opt.value === filters.category,
  );
  const dateFilterLabel = formatDateFilterLabel(filters);
  const moreFiltersCount = getMoreFiltersCount(filters);
  const showClearAll = activeFilterCount >= 2;
  const showSearchInput = !isDesktop || isSearchExpanded || searchDraft !== "";
  const showTrailingClear = isDesktop || searchDraft !== "";

  const handleDraftChange = (nextValue: string) => {
    setSearchDraft(nextValue);
    clearDebounceTimer();
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      onSearchChange(nextValue);
    }, SEARCH_DEBOUNCE_MS);
  };

  const handleSearchClear = () => {
    clearDebounceTimer();
    if (searchDraft !== "") {
      setSearchDraft("");
      onSearchChange("");
      searchInputRef.current?.focus();
      return;
    }
    if (isDesktop) {
      setIsSearchExpanded(false);
    }
  };

  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (isDesktop && e.key === "Escape" && searchDraft === "") {
      e.preventDefault();
      setIsSearchExpanded(false);
    }
  };

  const searchControl = showSearchInput ? (
    <Input
      ref={searchInputRef}
      aria-label="Search activity"
      placeholder={
        isDesktop
          ? "Search activity..."
          : "Search descriptions, categories, or people..."
      }
      value={searchDraft}
      onChange={(e) => handleDraftChange(e.target.value)}
      onKeyDown={handleSearchKeyDown}
      className={isDesktop ? "w-56" : "min-w-0 flex-1"}
      containerClassName="rounded-xl min-h-9 md:rounded-lg md:min-h-7.5"
      inputClassName="pl-2.5 py-1.5 md:py-1 md:text-xs"
      leading={
        <span className="pl-2.5 flex items-center text-slate-400">
          <svg
            className="size-4"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="m15.5 15.5-3.3-3.3m1.3-3.2a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      }
      trailing={
        showTrailingClear ? (
          <button
            type="button"
            aria-label={searchDraft ? "Clear search" : "Collapse search input"}
            onClick={handleSearchClear}
            className="mr-1 grid size-6.5 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 md:mr-0.75 md:size-5.5 md:rounded-md"
          >
            <svg
              className="size-3.5"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="m4.5 4.5 7 7M11.5 4.5l-7 7"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        ) : undefined
      }
    />
  ) : (
    <button
      type="button"
      aria-label="Search activity"
      onClick={() => {
        setIsSearchExpanded(true);
        requestAnimationFrame(() => searchInputRef.current?.focus());
      }}
      className="inline-flex size-7.5 shrink-0 items-center justify-center rounded-lg border border-slate-300/90 bg-white text-slate-600 transition-colors hover:border-slate-400 hover:text-slate-900 dark:border-slate-700/80 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
    >
      <svg
        className="size-4"
        viewBox="0 0 20 20"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="m15.5 15.5-3.3-3.3m1.3-3.2a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );

  const filterChips = (
    <>
      <FilterMenu
        label="Type"
        title="Filter by type"
        isDesktop={isDesktop}
        activeLabel={filters.type !== "all" ? selectedType?.label : undefined}
        onClear={() => onTypeChange("all")}
        menuMinWidth={160}
      >
        {(close) => (
          <OptionList
            options={TYPE_FILTER_OPTIONS}
            value={filters.type}
            onSelect={(value) => {
              onTypeChange(value);
              close();
            }}
          />
        )}
      </FilterMenu>

      <FilterMenu
        label="Member"
        title="Filter by member"
        isDesktop={isDesktop}
        activeLabel={filters.memberId ? selectedMember?.label : undefined}
        activeIcon={selectedMember?.icon}
        onClear={() => onMemberChange("")}
        menuMinWidth={220}
      >
        {(close) => (
          <OptionList
            options={memberOptions}
            value={filters.memberId}
            onSelect={(value) => {
              onMemberChange(value);
              close();
            }}
          />
        )}
      </FilterMenu>

      {isDesktop ? (
        <>
          <FilterMenu
            label="Category"
            title="Filter by category"
            isDesktop
            activeLabel={
              !isSettlementsOnly && filters.category
                ? selectedCategory?.label
                : undefined
            }
            activeIcon={
              !isSettlementsOnly && filters.category
                ? selectedCategory?.icon
                : undefined
            }
            onClear={() => onCategoryChange("")}
            disabled={isSettlementsOnly}
            disabledTitle="Expenses only"
            menuMinWidth={210}
          >
            {(close) => (
              <OptionList
                options={categoryOptions}
                value={isSettlementsOnly ? "" : filters.category}
                onSelect={(value) => {
                  onCategoryChange(value);
                  close();
                }}
              />
            )}
          </FilterMenu>

          <FilterMenu
            label="Date"
            title="Filter by date"
            isDesktop
            activeLabel={dateFilterLabel ?? undefined}
            onClear={() => onDatePresetSelect("all")}
            menuMinWidth={272}
            popoverClassName="w-72"
          >
            {(close) => (
              <DesktopDateMenuBody
                filters={filters}
                onSelectPreset={onDatePresetSelect}
                onApplyCustomRange={onApplyCustomDate}
                onClear={() => onDatePresetSelect("all")}
                onClose={close}
              />
            )}
          </FilterMenu>

          {showClearAll && (
            <Button variant="ghost" size="sm" onClick={onClearAll}>
              Clear all
            </Button>
          )}
        </>
      ) : (
        <FilterMenu
          label="More filters"
          title="More filters"
          isDesktop={false}
          badgeCount={moreFiltersCount}
          className="shrink-0"
        >
          {(close) => (
            <MoreFiltersMenuBody
              filters={filters}
              isSettlementsOnly={isSettlementsOnly}
              onApplyMore={onApplyMore}
              onClose={close}
            />
          )}
        </FilterMenu>
      )}
    </>
  );

  return (
    <div id={panelId} className={isDesktop ? undefined : "space-y-2"}>
      {isDesktop ? (
        <div className="flex flex-wrap items-center gap-2">
          {searchControl}
          {filterChips}
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            {searchControl}
            {showClearAll && (
              <Button
                variant="ghost"
                size="sm"
                className="shrink-0 whitespace-nowrap"
                onClick={onClearAll}
              >
                Clear all
              </Button>
            )}
          </div>
          <div className="flex items-center gap-1.5">{filterChips}</div>
        </>
      )}
    </div>
  );
}
