import { create } from 'zustand';
import type { AppViewId } from '@/shared/types/domain';
import { createId } from '@/shared/utils/id';

export interface ToastItem {
  id: string;
  kind: 'success' | 'warning' | 'error' | 'info';
  title: string;
  description?: string;
}

interface UIState {
  activeView: AppViewId;
  commandPaletteOpen: boolean;
  syncMode: boolean;
  aiImportModalOpen: boolean;
  createProjectModalOpen: boolean;
  canvasSearchQuery: string;
  canvasSearchOpen: boolean;
  focusRequest: { id: string; pendingOnly: boolean } | null;
  requestNodeFocus: (id: string, pendingOnly?: boolean) => void;
  fitViewCounter: number;
  toasts: ToastItem[];
  setActiveView: (view: AppViewId) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setAiImportModalOpen: (open: boolean, syncMode?: boolean) => void;
  setCreateProjectModalOpen: (open: boolean) => void;
  setCanvasSearchOpen: (open: boolean) => void;
  setCanvasSearchQuery: (query: string) => void;
  requestFitView: () => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

export const useUIStore = create<UIState>((set) => ({
  activeView: 'roadmap',
  commandPaletteOpen: false,
  syncMode: false,
  aiImportModalOpen: false,
  createProjectModalOpen: false,
  canvasSearchQuery: '',
  canvasSearchOpen: false,
  focusRequest: null,
  requestNodeFocus: (id, pendingOnly = false) =>
    set({
      focusRequest: { id, pendingOnly },
      activeView: 'roadmap',
      canvasSearchOpen: false,
      canvasSearchQuery: '',
    }),
  fitViewCounter: 0,
  toasts: [],

  setActiveView: (activeView) =>
    set(
      activeView === 'roadmap'
        ? { activeView }
        : { activeView, focusRequest: null, canvasSearchOpen: false, canvasSearchQuery: '' }
    ),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setAiImportModalOpen: (aiImportModalOpen, syncMode = false) =>
    set({ aiImportModalOpen, syncMode }),
  setCreateProjectModalOpen: (createProjectModalOpen) => set({ createProjectModalOpen }),
  setCanvasSearchOpen: (canvasSearchOpen) =>
    set((s) => ({
      canvasSearchOpen,
      canvasSearchQuery: canvasSearchOpen ? s.canvasSearchQuery : '',
    })),
  setCanvasSearchQuery: (canvasSearchQuery) => set({ canvasSearchQuery }),
  requestFitView: () => set((s) => ({ fitViewCounter: s.fitViewCounter + 1 })),

  pushToast: (toast) => {
    const id = createId('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-4), { ...toast, id }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4200);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
