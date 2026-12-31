import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { RootStore } from "./types";
import { createUISlice, INITIAL_ACTIVITY_FILTER_UI } from "./slices/uiSlice";

export const useLedgerStore = create<RootStore>()(
  persist(
    (set, get, api) => ({
      activeGroupId: null,
      setActiveGroupId: (id) =>
        set((state) =>
          id === state.activeGroupId
            ? state
            : { activeGroupId: id, ...INITIAL_ACTIVITY_FILTER_UI },
        ),
      ...createUISlice(set, get, api),
    }),
    {
      name: "expense-splitter-ui",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        activeGroupId: state.activeGroupId,
      }),
    },
  ),
);
