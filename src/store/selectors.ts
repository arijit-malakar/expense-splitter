import { useShallow } from "zustand/shallow";
import { useLedgerStore } from "./useLedgerStore";
import { getActiveFilterCount } from "./slices/uiSlice";
import { useAuthStore } from "./useAuthStore";

export const useThemeState = () =>
  useLedgerStore(
    useShallow((state) => ({
      theme: state.theme,
      setTheme: state.setTheme,
    })),
  );

export const useModalActions = () =>
  useLedgerStore(
    useShallow((state) => ({
      openModal: state.openModal,
      closeModal: state.closeModal,
    })),
  );

export const useActivityFilterToggle = () =>
  useLedgerStore(
    useShallow((state) => ({
      isOpen: state.activityFiltersOpen,
      activeCount: getActiveFilterCount(state.activityFilters),
      toggle: state.toggleActivityFilters,
    })),
  );

export const useActivityFilters = () =>
  useLedgerStore(
    useShallow((state) => ({
      isOpen: state.activityFiltersOpen,
      filters: state.activityFilters,
      toggle: state.toggleActivityFilters,
      setFilters: state.setActivityFilters,
    })),
  );

export const useAuthState = () =>
  useAuthStore(
    useShallow((state) => ({
      user: state.user,
      isLoading: state.isLoading,
      isConfigured: state.isConfigured,
      signOut: state.signOut,
    })),
  );
