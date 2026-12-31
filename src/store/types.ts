import type { StateCreator } from "zustand";
import type { ExpenseCategory } from "../types";
import type { ConfirmDialogProps } from "../ui/ConfirmDialog";
import type { Theme } from "../ui/ThemeSwitcher";

export type ModalState =
  | { type: "add-expense"; expenseId?: string }
  | {
      type: "settle-up";
      settlementId?: string;
      prefill?: {
        payerId: string;
        receiverId: string;
        amount: number;
      };
    }
  | { type: "new-group" }
  | { type: "settings" }
  | { type: "group-switcher" }
  | { type: "auth" };

export type ConfirmDialogState = Omit<ConfirmDialogProps, "isOpen" | "onClose">;

export type ActivityTypeFilter = "all" | "expenses" | "settlements";

export type DatePreset =
  | "all"
  | "last-7-days"
  | "last-30-days"
  | "this-month"
  | "custom";

export interface ActivityFiltersState {
  search: string;
  type: ActivityTypeFilter;
  memberId: string;
  category: ExpenseCategory | "";
  datePreset: DatePreset;
  dateFrom: string;
  dateTo: string;
}

export interface UISlice {
  activeModal: ModalState | null;
  confirmDialog: ConfirmDialogState | null;
  theme: Theme;
  activityFiltersOpen: boolean;
  activityFilters: ActivityFiltersState;
  openModal: (modal: ModalState) => void;
  closeModal: () => void;
  openConfirm: (dialog: ConfirmDialogState) => void;
  closeConfirm: () => void;
  setTheme: (theme: Theme) => void;
  toggleActivityFilters: () => void;
  setActivityFilters: (
    updater:
      | ActivityFiltersState
      | ((prev: ActivityFiltersState) => ActivityFiltersState),
  ) => void;
}

export interface ActiveGroupSlice {
  activeGroupId: string | null;
  setActiveGroupId: (id: string | null) => void;
}

export type RootStore = ActiveGroupSlice & UISlice;

export type AppSlice<T> = StateCreator<RootStore, [], [], T>;
