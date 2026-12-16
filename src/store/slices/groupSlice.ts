import type { AppSlice, GroupSlice } from "../types";
import mockData from "../../data/mockData.json";
import type { Group } from "../../types";
import { INITIAL_ACTIVITY_FILTER_UI } from "./uiSlice";
import {
  getReferencedFormerMembers,
  getReferencedMemberIds,
} from "../../utils/members";

const initialGroups = mockData as Group[];

export const createGroupSlice: AppSlice<GroupSlice> = (set) => ({
  groups: initialGroups,
  activeGroupId: initialGroups[0]?.id ?? null,
  currentUserId: "m-alex",

  setActiveGroupId: (id) =>
    set((state) =>
      id === state.activeGroupId
        ? state
        : { activeGroupId: id, ...INITIAL_ACTIVITY_FILTER_UI },
    ),
  setCurrentUserId: (id) => set({ currentUserId: id }),

  addGroup: ({ name, description, members }) => {
    const newGroup: Group = {
      id: `group-${Date.now()}`,
      name,
      description,
      members,
      expenses: [],
      settlements: [],
    };
    set((state) => ({
      groups: [newGroup, ...state.groups],
      activeGroupId: newGroup.id,
      ...INITIAL_ACTIVITY_FILTER_UI,
    }));
  },

  updateGroup: (groupId, { name, description, members, formerMembers }) => {
    set((state) => {
      const nextGroups = state.groups.map((g) =>
        g.id === groupId
          ? { ...g, name, description, members, formerMembers }
          : g,
      );

      const updatedGroup = nextGroups.find((g) => g.id === groupId);
      const selectedMemberId = state.activityFilters.memberId;
      const shouldPruneMember =
        groupId === state.activeGroupId &&
        selectedMemberId !== "" &&
        updatedGroup !== undefined &&
        !updatedGroup.members.some((m) => m.id === selectedMemberId) &&
        !getReferencedFormerMembers(
          updatedGroup,
          getReferencedMemberIds(updatedGroup),
        ).some((m) => m.id === selectedMemberId);

      return {
        groups: nextGroups,
        ...(shouldPruneMember
          ? { activityFilters: { ...state.activityFilters, memberId: "" } }
          : {}),
      };
    });
  },

  deleteGroup: (groupId) => {
    set((state) => {
      const filtered = state.groups.filter((g) => g.id !== groupId);
      const nextActiveGroup = filtered.length > 0 ? filtered[0].id : null;
      return {
        groups: filtered,
        activeGroupId: nextActiveGroup,
        ...(nextActiveGroup !== state.activeGroupId
          ? INITIAL_ACTIVITY_FILTER_UI
          : {}),
      };
    });
  },
});
