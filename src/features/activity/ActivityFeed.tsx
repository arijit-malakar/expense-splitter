import { useState } from "react";
import { useLedgerStore } from "../../store/useLedgerStore";
import { useActiveGroup, useActivityFilters } from "../../store/selectors";
import { ActivityFiltersPanel } from "./ActivityFiltersPanel";
import { Button } from "../../ui/Button";
import { CountPill } from "../../ui/CountPill";
import { ExpenseRow } from "./ExpenseRow";
import { SettlementRow } from "./SettlementRow";
import {
  ACTIVITY_FILTERS_PANEL_ID,
  DEFAULT_ACTIVITY_FILTERS,
  getActiveFilterCount,
} from "../../store/slices/uiSlice";
import { applyDatePreset, filterActivityTimeline } from "./activityFilters";
import { getGroupMemberLookup } from "../../utils/members";

export function ActivityFeed() {
  const activeGroup = useActiveGroup();
  const currentUserId = useLedgerStore((state) => state.currentUserId);
  const { isOpen, filters, toggle, setFilters } = useActivityFilters();

  const [searchResetKey, setSearchResetKey] = useState(0);

  if (!activeGroup) return null;

  const membersMap = getGroupMemberLookup(activeGroup);
  const totalItems =
    activeGroup.expenses.length + activeGroup.settlements.length;
  const hasActivity = totalItems > 0;

  const activeFilterCount = hasActivity ? getActiveFilterCount(filters) : 0;
  const hasActiveFilters = activeFilterCount > 0;

  const {
    items: timeline,
    filteredExpenseCount,
    filteredSettlementCount,
  } = filterActivityTimeline(
    activeGroup.expenses,
    activeGroup.settlements,
    filters,
    membersMap,
  );

  const handleClearAll = () => {
    setFilters(DEFAULT_ACTIVITY_FILTERS);
    setSearchResetKey((prev) => prev + 1);
  };

  return (
    <section
      className="space-y-2.5 order-2 md:order-1 lg:col-span-8 min-w-0"
      aria-labelledby="activity-heading"
    >
      {/* Filters */}
      <div className="hidden md:block">
        <Button
          variant={
            hasActivity && (isOpen || hasActiveFilters) ? "secondary" : "ghost"
          }
          size="sm"
          disabled={!hasActivity}
          aria-expanded={hasActivity ? isOpen : false}
          aria-controls={
            hasActivity && isOpen ? ACTIVITY_FILTERS_PANEL_ID : undefined
          }
          onClick={toggle}
        >
          <svg
            className="size-4"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M4 7h9m4 0h3M4 17h3m4 0h9M13 4v6M7 14v6"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
          <span>Filters</span>
          {hasActivity && activeFilterCount > 0 && (
            <span className="inline-flex min-w-4.5 items-center justify-center rounded-full bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] leading-none text-white dark:bg-white dark:text-slate-900">
              {activeFilterCount}
            </span>
          )}
        </Button>
      </div>

      {/* Filter panel + active chips */}
      {hasActivity && (
        <ActivityFiltersPanel
          key={`${activeGroup.id}-${searchResetKey}`}
          panelId={ACTIVITY_FILTERS_PANEL_ID}
          isOpen={isOpen}
          group={activeGroup}
          currentUserId={currentUserId}
          filters={filters}
          activeFilterCount={activeFilterCount}
          onSearchChange={(search) =>
            setFilters((prev) => ({ ...prev, search }))
          }
          onTypeChange={(type) =>
            setFilters((prev) => ({
              ...prev,
              type,
              category: type === "settlements" ? "" : prev.category,
            }))
          }
          onMemberChange={(memberId) =>
            setFilters((prev) => ({ ...prev, memberId }))
          }
          onCategoryChange={(category) =>
            setFilters((prev) => ({ ...prev, category }))
          }
          onDatePresetSelect={(preset) =>
            setFilters((prev) => applyDatePreset(prev, preset))
          }
          onApplyCustomDate={(dateFrom, dateTo) =>
            setFilters((prev) => ({
              ...prev,
              datePreset: dateFrom === "" && dateTo === "" ? "all" : "custom",
              dateFrom,
              dateTo,
            }))
          }
          onApplyMore={(updates) =>
            setFilters((prev) => ({ ...prev, ...updates }))
          }
          onClearAll={handleClearAll}
        />
      )}

      {/* Activity: heading and info */}
      <div className="flex justify-between pt-2 md:pt-0">
        <h2 className="text-xl font-semibold" id="activity-heading">
          Activity
        </h2>
        <div className="flex items-center gap-2">
          <CountPill
            count={filteredExpenseCount}
            total={hasActiveFilters ? activeGroup.expenses.length : undefined}
            label="expense"
          />
          <CountPill
            count={filteredSettlementCount}
            total={
              hasActiveFilters ? activeGroup.settlements.length : undefined
            }
            label="settlement"
          />
        </div>
      </div>

      {/* Activity list */}
      {timeline.length === 0 ? (
        <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 space-y-3">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {totalItems === 0
              ? "No activity yet! Add an expense to get started."
              : "No activity matches your current filters."}
          </p>
          {totalItems > 0 && (
            <Button variant="secondary" size="sm" onClick={handleClearAll}>
              Clear filters
            </Button>
          )}
        </div>
      ) : (
        <ol
          className="rounded-2xl border border-slate-200 overflow-hidden shadow-xs dark:shadow-none dark:border-slate-800/80 divide-y divide-slate-200 dark:divide-slate-800/60"
          aria-label="Activity timeline"
        >
          {timeline.map((item) =>
            item.type === "expense" ? (
              <ExpenseRow
                key={item.id}
                expense={item}
                groupId={activeGroup.id}
                membersMap={membersMap}
              />
            ) : (
              <SettlementRow
                key={item.id}
                settlement={item}
                groupId={activeGroup.id}
                membersMap={membersMap}
              />
            ),
          )}
        </ol>
      )}
    </section>
  );
}
