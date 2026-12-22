import type { Theme } from "../../ui/ThemeSwitcher";
import type { ActivityFiltersState, AppSlice, UISlice } from "../types";

const THEME_STORAGE_KEY = "theme";
const DARK_MEDIA_QUERY = "(prefers-color-scheme: dark)";

const isValidTheme = (value: string | null): value is Theme =>
  value === "light" || value === "dark" || value === "system";

const getInitialTheme = (): Theme => {
  if (typeof window === "undefined") return "system";
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  return isValidTheme(saved) ? saved : "system";
};

const setDarkClass = (isDark: boolean) => {
  const css = document.createElement("style");
  css.appendChild(
    document.createTextNode(`
        *, *::before, *::after {
            transition: none !important;
        }
    `),
  );
  document.head.appendChild(css);

  document.documentElement.classList.toggle("dark", isDark);

  void window.getComputedStyle(document.body).opacity;

  requestAnimationFrame(() => {
    document.head.removeChild(css);
  });
};

const darkMediaQuery =
  typeof window !== "undefined" ? window.matchMedia(DARK_MEDIA_QUERY) : null;

const applyTheme = (theme: Theme) => {
  const isDark =
    theme === "dark" ||
    (theme === "system" && (darkMediaQuery?.matches ?? false));
  setDarkClass(isDark);
};

export const ACTIVITY_FILTERS_PANEL_ID = "activity-filters-panel";

export const DEFAULT_ACTIVITY_FILTERS: ActivityFiltersState = {
  search: "",
  type: "all",
  memberId: "",
  category: "",
  datePreset: "all",
  dateFrom: "",
  dateTo: "",
};

export const INITIAL_ACTIVITY_FILTER_UI: Pick<
  UISlice,
  "activityFiltersOpen" | "activityFilters"
> = {
  activityFiltersOpen: false,
  activityFilters: DEFAULT_ACTIVITY_FILTERS,
};

export const hasActiveDateFilter = (filters: ActivityFiltersState): boolean =>
  (filters.datePreset !== "all" && filters.datePreset !== "custom") ||
  filters.dateFrom !== "" ||
  filters.dateTo !== "";

export const getActiveFilterCount = (filters: ActivityFiltersState): number => {
  let count = 0;
  if (filters.search.trim()) count += 1;
  if (filters.type !== "all") count += 1;
  if (filters.memberId) count += 1;
  if (filters.category && filters.type !== "settlements") count += 1;
  if (hasActiveDateFilter(filters)) count += 1;
  return count;
};

export const createUISlice: AppSlice<UISlice> = (set, get) => {
  darkMediaQuery?.addEventListener("change", () => {
    if (get().theme === "system") {
      applyTheme("system");
    }
  });

  return {
    activeModal: null,
    confirmDialog: null,
    theme: getInitialTheme(),
    ...INITIAL_ACTIVITY_FILTER_UI,
    openModal: (modal) => set({ activeModal: modal }),
    closeModal: () => set({ activeModal: null }),
    openConfirm: (dialog) => set({ confirmDialog: dialog }),
    closeConfirm: () => set({ confirmDialog: null }),
    setTheme: (theme) => {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
      applyTheme(theme);
      set({ theme });
    },
    toggleActivityFilters: () =>
      set((state) => ({ activityFiltersOpen: !state.activityFiltersOpen })),
    setActivityFilters: (updater) =>
      set((state) => ({
        activityFilters:
          typeof updater === "function"
            ? updater(state.activityFilters)
            : updater,
      })),
  };
};
