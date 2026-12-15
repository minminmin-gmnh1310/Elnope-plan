import { create } from 'zustand';

export type InspectorTabId = 'tasks' | 'dependencies' | 'docs';

interface InspectorState {
  selectedNodeId: string | null;
  isOpen: boolean;
  activeTab: InspectorTabId;
  subtaskSearch: string;
  priorityFilter: string; // 'ALL' | 'S' | 'A' | 'B' | 'C' ...
  statusFilter: 'ALL' | 'PENDING' | 'DONE';
  expandedSubtaskId: string | null;
  selectNode: (nodeId: string | null, openPanel?: boolean) => void;
  closeInspector: () => void;
  setActiveTab: (tab: InspectorTabId) => void;
  setSubtaskSearch: (q: string) => void;
  setPriorityFilter: (p: string) => void;
  setStatusFilter: (s: 'ALL' | 'PENDING' | 'DONE') => void;
  setExpandedSubtaskId: (id: string | null) => void;
}

export const useInspectorStore = create<InspectorState>((set) => ({
  selectedNodeId: null,
  isOpen: false,
  activeTab: 'tasks',
  subtaskSearch: '',
  priorityFilter: 'ALL',
  statusFilter: 'ALL',
  expandedSubtaskId: null,

  selectNode: (nodeId, openPanel = true) =>
    set((state) => ({
      ...(state.selectedNodeId !== nodeId
        ? { subtaskSearch: '', priorityFilter: 'ALL', statusFilter: 'ALL' as const }
        : {}),
      selectedNodeId: nodeId,
      isOpen: nodeId ? openPanel : false,
      expandedSubtaskId: state.selectedNodeId === nodeId ? state.expandedSubtaskId : null,
    })),

  closeInspector: () => set({ isOpen: false, selectedNodeId: null, expandedSubtaskId: null }),
  setActiveTab: (activeTab) => set({ activeTab }),
  setSubtaskSearch: (subtaskSearch) => set({ subtaskSearch }),
  setPriorityFilter: (priorityFilter) => set({ priorityFilter }),
  setStatusFilter: (statusFilter) => set({ statusFilter }),
  setExpandedSubtaskId: (expandedSubtaskId) => set({ expandedSubtaskId }),
}));
