import { ProjectTabs } from '@/features/projects/ProjectTabs';
import { isTauriRuntime } from '@/features/persistence/persistenceService';
import React, { Suspense, useEffect } from 'react';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';
import { useInspectorStore } from '@/features/graph/useInspectorStore';
import { Sidebar } from '@/features/ui/Sidebar';
import { TopToolbar } from '@/features/ui/TopToolbar';
import { ToastViewport } from '@/features/ui/ToastViewport';
import { CommandPalette } from '@/features/ui/CommandPalette';
import { useUIStore } from '@/features/ui/useUIStore';
import { RoadmapCanvas } from '@/features/graph/RoadmapCanvas';
import { CreateProjectModal } from '@/features/projects/CreateProjectModal';
import { AiImportModal } from '@/features/import-export/AiImportModal';
import { useSettingsStore } from '@/features/settings/useSettingsStore';
import { runAutoBackupIfDue } from '@/features/persistence/autoBackup';

// Lazy load secondary screens for snappy startup & low initial memory footprint
const DashboardView = React.lazy(() =>
  import('@/features/dashboard/DashboardView').then((m) => ({
    default: m.DashboardView,
  }))
);
const TasksView = React.lazy(() =>
  import('@/features/tasks/TasksView').then((m) => ({
    default: m.TasksView,
  }))
);
const ProjectsView = React.lazy(() =>
  import('@/features/projects/ProjectsView').then((m) => ({
    default: m.ProjectsView,
  }))
);
const StatsView = React.lazy(() =>
  import('@/features/progress/StatsView').then((m) => ({
    default: m.StatsView,
  }))
);
const SettingsView = React.lazy(() =>
  import('@/features/settings/SettingsView').then((m) => ({
    default: m.SettingsView,
  }))
);

export const App: React.FC = () => {
  const isBootstrapping = useWorkspaceStore((s) => s.isBootstrapping);
  const bootstrapError = useWorkspaceStore((s) => s.bootstrapError);
  const initializeWorkspace = useWorkspaceStore((s) => s.initializeWorkspace);
  const busy = useWorkspaceStore((s) => s.changingProject);
  const flushPendingWrites = useWorkspaceStore((s) => s.flushPendingWrites);
  const undo = useWorkspaceStore((s) => s.undo);
  const redo = useWorkspaceStore((s) => s.redo);
  const createNode = useWorkspaceStore((s) => s.createNode);

  const activeView = useUIStore((s) => s.activeView);
  const setActiveView = useUIStore((s) => s.setActiveView);
  const setCommandPaletteOpen = useUIStore((s) => s.setCommandPaletteOpen);
  const setCanvasSearchOpen = useUIStore((s) => s.setCanvasSearchOpen);

  useEffect(() => {
    void initializeWorkspace();
  }, [initializeWorkspace]);

  // Daily automatic local backup (after bootstrap completes)
  useEffect(() => {
    if (isBootstrapping || bootstrapError) return;
    const settings = useSettingsStore.getState().settings;
    const activeId = useWorkspaceStore.getState().activeProject?.id ?? null;
    void runAutoBackupIfDue(settings, activeId).catch(() => undefined);
  }, [isBootstrapping, bootstrapError]);

  // Flush pending debounced writes when window is hidden or unloading
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden') {
        void flushPendingWrites();
      }
    };
    const onPageHide = () => {
      void flushPendingWrites();
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [flushPendingWrites]);

  // Flush pending debounced SQLite writes when closing window
  useEffect(() => {
    const onBeforeUnload = () => {
      void flushPendingWrites();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [flushPendingWrites]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    const listener = import('@tauri-apps/api/window').then(({ getCurrentWindow }) =>
      getCurrentWindow().onCloseRequested((event) => {
        event.preventDefault();
        void useWorkspaceStore.getState().closeWorkspace(async () => {
          const { invoke } = await import('@tauri-apps/api/core');
          await invoke('app_exit_cleanly');
        });
      })
    );
    return () => {
      void listener.then((unlisten) => unlisten());
    };
  }, []);

  // Global Keyboard Shortcuts (non-conflicting with normal text input editing)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (useWorkspaceStore.getState().changingProject) return;
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target !== null &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (ctrl && key === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!useUIStore.getState().commandPaletteOpen);
        return;
      }

      if (ctrl && key === 'f') {
        e.preventDefault();
        if (useUIStore.getState().activeView === 'roadmap') {
          setCanvasSearchOpen(true);
        } else {
          setCommandPaletteOpen(true);
        }
        return;
      }

      if (e.key === 'Escape') {
        const ui = useUIStore.getState();
        if (ui.commandPaletteOpen || ui.aiImportModalOpen || ui.createProjectModalOpen) {
          return; // handled by modal
        }
        if (ui.canvasSearchOpen) {
          setCanvasSearchOpen(false);
          return;
        }
        if (!isEditingText && useInspectorStore.getState().isOpen) {
          useInspectorStore.getState().closeInspector();
          return;
        }
      }

      if (isEditingText) return;

      if (ctrl && key === 'n') {
        e.preventDefault();
        setActiveView('roadmap');
        createNode();
      } else if (ctrl && e.shiftKey && key === 'z') {
        e.preventDefault();
        redo();
      } else if (ctrl && key === 'y') {
        e.preventDefault();
        redo();
      } else if (ctrl && key === 'z') {
        e.preventDefault();
        undo();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo, createNode, setActiveView, setCommandPaletteOpen, setCanvasSearchOpen]);

  if (isBootstrapping) {
    return (
      <div className="h-screen w-screen bg-main flex items-center justify-center">
        <div className="rounded-panel bg-sidebar/90 border border-border/45 px-8 py-6 text-center space-y-2">
          <div className="text-base font-semibold text-content-primary">
            Đang khởi tạo Elnope Flow...
          </div>
          <div className="text-xs text-content-secondary">
            Đang kết nối cơ sở dữ liệu SQLite cục bộ
          </div>
        </div>
      </div>
    );
  }

  if (bootstrapError) {
    return (
      <div className="h-screen w-screen bg-main flex items-center justify-center p-6">
        <div className="max-w-md rounded-panel bg-sidebar border border-status-error/60 p-6 space-y-3 text-center">
          <div className="text-base font-semibold text-status-error">
            Không thể khởi tạo dữ liệu Workspace
          </div>
          <p className="text-xs text-content-secondary">{bootstrapError}</p>
          <button
            type="button"
            onClick={() => void initializeWorkspace()}
            className="px-4 py-2 rounded-control ef-gradient-primary text-xs font-semibold text-white"
          >
            Thử lại
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      aria-busy={busy}
      ref={(el) => {
        if (el) el.inert = busy;
      }}
      className="h-screen w-screen flex overflow-hidden bg-main text-content-primary"
    >
      <Sidebar />

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <TopToolbar />
        <ProjectTabs />

        <main data-view={activeView} className="flex-1 flex min-h-0 min-w-0 overflow-hidden">
          {activeView === 'roadmap' ? (
            <RoadmapCanvas />
          ) : (
            <Suspense
              fallback={
                <div className="flex-1 flex items-center justify-center text-xs text-content-muted">
                  Đang tải màn hình...
                </div>
              }
            >
              {activeView === 'dashboard' && <DashboardView />}
              {activeView === 'tasks' && <TasksView />}
              {activeView === 'projects' && <ProjectsView />}
              {activeView === 'stats' && <StatsView />}
              {activeView === 'settings' && <SettingsView />}
            </Suspense>
          )}
        </main>
      </div>

      <CreateProjectModal />
      <AiImportModal />
      <CommandPalette />
      <ToastViewport />
    </div>
  );
};
