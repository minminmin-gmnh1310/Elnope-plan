import {
  applyPlanDiff,
  type PlanDiffResult,
  type Selection,
} from '@/features/import-export/markdownSyncEngine';
import { organizePlan } from './planEngine';
import { isOriginalSample } from '@/features/persistence/bundleEngine';
import { useUIStore } from '@/features/ui/useUIStore';
import { create } from 'zustand';
import type {
  CanvasViewport,
  DependencyEdgeRecord,
  DependencyMode,
  NodeColorKey,
  NodeReferenceLink,
  PriorityDefinition,
  ProjectBundle,
  ProjectRecord,
  ProjectSummary,
  RoadmapNodeRecord,
  SubtaskRecord,
} from '@/shared/types/domain';
import { DEFAULT_PRIORITIES } from '@/features/theme/themeConfig';
import {
  computeProjectProgress,
  type ComputedNodeProgress,
  type ComputedProjectProgress,
} from '@/features/progress/progressEngine';
import {
  validateEdgeAddition,
  validateBundle,
  validEdgeFields,
  edgeHandles,
} from '@/features/dependencies/dependencyEngine';
import { ROADMAP_NODE_WIDTH, ROADMAP_NODE_HEIGHT } from '@/features/graph/layoutEngine';
import { layeredLayout } from '@/features/graph/layeredEngine';
import { useGraphViewStore } from '@/features/graph/useGraphViewStore';
import {
  bootstrapWorkspace,
  getPersistenceAdapter,
  parseSafeAppSettings,
  validateWorkspaceBackupJson,
} from '@/features/persistence/persistenceService';
import {
  materializeImportedProject,
  parseClipboardTasksText,
} from '@/features/import-export/importEngine';
import type { RoadmapImportPayload } from '@/features/import-export/schema';
import { useSettingsStore } from '@/features/settings/useSettingsStore';
import { useInspectorStore } from '@/features/graph/useInspectorStore';
import { createDebouncedAsync, createId, nowIso } from '@/shared/utils/id';

const MAX_UNDO_HISTORY = 50;

export interface GraphSnapshot {
  nodesById: Record<string, RoadmapNodeRecord>;
  nodeIds: string[];
  subtasksByNodeId: Record<string, SubtaskRecord[]>;
  edges: DependencyEdgeRecord[];
}

function newEdgeKey() {
  const id = createId('edge');
  return { id, ...edgeHandles(id) };
}
type EdgeOptions = Pick<DependencyEdgeRecord, 'dependencyType' | 'requirement' | 'threshold'>;
interface ClipboardBuffer {
  nodes: RoadmapNodeRecord[];
  subtasksByOldNodeId: Record<string, SubtaskRecord[]>;
  internalEdges: DependencyEdgeRecord[];
}

export type SaveIndicatorState = 'saved' | 'saving' | 'unsaved' | 'error';

function areNodeMetricsEqual(
  a: ComputedNodeProgress | undefined,
  b: ComputedNodeProgress
): boolean {
  if (!a) return false;
  if (
    a.totalSubtasks !== b.totalSubtasks ||
    a.completedSubtasks !== b.completedSubtasks ||
    a.percent !== b.percent ||
    a.isManualRule !== b.isManualRule ||
    a.isCompleted !== b.isCompleted ||
    a.effectiveStatus !== b.effectiveStatus ||
    a.dependency.isReadyToStart !== b.dependency.isReadyToStart ||
    a.dependency.isHardBlocked !== b.dependency.isHardBlocked ||
    a.dependency.hasSoftWarning !== b.dependency.hasSoftWarning ||
    (
      ['prerequisiteIds', 'dependentIds', 'unmetPrerequisiteIds', 'hardMissingIds'] as const
    ).some(
      (key) =>
        a.dependency[key].length !== b.dependency[key].length ||
        a.dependency[key].some((id, i) => id !== b.dependency[key][i])
    ) ||
    a.tiers.length !== b.tiers.length
  ) {
    return false;
  }
  for (let i = 0; i < a.tiers.length; i++) {
    if (
      a.tiers[i].total !== b.tiers[i].total ||
      a.tiers[i].completed !== b.tiers[i].completed
    ) {
      return false;
    }
  }
  return true;
}

function buildDerivedState(
  project: ProjectRecord | null,
  nodesById: Record<string, RoadmapNodeRecord>,
  nodeIds: string[],
  subtasksByNodeId: Record<string, SubtaskRecord[]>,
  edges: DependencyEdgeRecord[],
  prevMetricsById: Record<string, ComputedNodeProgress>
): {
  projectProgress: ComputedProjectProgress;
  nodeMetricsById: Record<string, ComputedNodeProgress>;
} {
  const nodes = nodeIds.map((id) => nodesById[id]).filter(Boolean);
  const allSubtasks: SubtaskRecord[] = [];
  for (const id of nodeIds) {
    const list = subtasksByNodeId[id];
    if (list) {
      for (const item of list) allSubtasks.push(item);
    }
  }

  const progress = computeProjectProgress(
    nodes,
    allSubtasks,
    edges,
    project?.priorities ?? DEFAULT_PRIORITIES,
    project?.dependencyMode ?? 'soft'
  );

  const stabilized: Record<string, ComputedNodeProgress> = {};
  for (const [id, metric] of progress.nodeMetrics.entries()) {
    const prev = prevMetricsById[id];
    stabilized[id] = areNodeMetricsEqual(prev, metric) ? prev! : metric;
  }

  return {
    projectProgress: progress,
    nodeMetricsById: stabilized,
  };
}

function normalizeBundle(bundle: ProjectBundle): GraphSnapshot {
  validateBundle(bundle);
  const sortedNodes = [...bundle.nodes].sort((a, b) => a.sortOrder - b.sortOrder);
  const nodesById: Record<string, RoadmapNodeRecord> = {};
  const nodeIds: string[] = [];
  const subtasksByNodeId: Record<string, SubtaskRecord[]> = {};

  for (const n of sortedNodes) {
    nodesById[n.id] = n;
    nodeIds.push(n.id);
    subtasksByNodeId[n.id] = [];
  }

  const sortedSubs = [...bundle.subtasks].sort((a, b) => a.sortOrder - b.sortOrder);
  for (const s of sortedSubs) {
    if (subtasksByNodeId[s.nodeId]) {
      subtasksByNodeId[s.nodeId].push(s);
    }
  }

  return {
    nodesById,
    nodeIds,
    subtasksByNodeId,
    edges: bundle.edges,
  };
}

function denormalizeBundle(
  project: ProjectRecord,
  nodesById: Record<string, RoadmapNodeRecord>,
  nodeIds: string[],
  subtasksByNodeId: Record<string, SubtaskRecord[]>,
  edges: DependencyEdgeRecord[]
): ProjectBundle {
  const nodes = nodeIds.map((id, idx) => ({
    ...nodesById[id],
    sortOrder: idx,
  }));
  const subtasks: SubtaskRecord[] = [];
  for (const id of nodeIds) {
    const list = subtasksByNodeId[id] ?? [];
    list.forEach((item, idx) => {
      subtasks.push({ ...item, sortOrder: idx });
    });
  }
  return {
    project,
    nodes,
    subtasks,
    edges,
  };
}

interface WorkspaceState {
  isBootstrapping: boolean;
  bootstrapError: string | null;
  dbPath: string;
  backendName: 'tauri-sqlite' | 'indexeddb';
  saveStatus: SaveIndicatorState;

  projects: ProjectSummary[];
  activeProject: ProjectRecord | null;
  nodesById: Record<string, RoadmapNodeRecord>;
  nodeIds: string[];
  subtasksByNodeId: Record<string, SubtaskRecord[]>;
  edges: DependencyEdgeRecord[];

  nodeMetricsById: Record<string, ComputedNodeProgress>;
  projectProgress: ComputedProjectProgress;

  past: GraphSnapshot[];
  future: GraphSnapshot[];
  clipboard: ClipboardBuffer | null;

  initializeWorkspace: () => Promise<void>;
  changingProject: boolean;
  flushPendingWrites: () => Promise<boolean>;
  closeWorkspace: (exit: () => Promise<void>) => Promise<boolean>;
  organizeProject: (
    id: string,
    change: { folder: string } | 'trash' | 'restore'
  ) => Promise<boolean>;
  saveNow: () => Promise<void>;

  // Project Management
  createProject: (input: {
    name: string;
    description?: string;
    color?: NodeColorKey;
    icon?: string;
    dependencyMode?: DependencyMode;
  }) => Promise<string>;
  switchProject: (projectId: string) => Promise<boolean>;
  updateActiveProjectMeta: (patch: Partial<ProjectRecord>) => Promise<void>;
  updateViewport: (viewport: CanvasViewport) => void;
  renameProject: (projectId: string, name: string) => Promise<void>;
  toggleFavoriteProject: (projectId: string) => Promise<void>;
  toggleArchiveProject: (projectId: string) => Promise<void>;
  duplicateProject: (projectId: string, asTemplate?: boolean) => Promise<string>;
  deleteProject: (projectId: string) => Promise<boolean>;
  importRoadmapPayload: (
    payload: RoadmapImportPayload,
    options?: { overrideName?: string; switchImmediately?: boolean }
  ) => Promise<string>;
  applyMarkdownSyncDiff: (diff: PlanDiffResult, selection?: Selection) => void;
  exportActiveBundle: () => ProjectBundle | null;
  restoreWorkspaceFromJson: (rawJson: string) => Promise<{ ok: boolean; error?: string }>;

  // Undo / Redo
  undo: () => void;
  redo: () => void;

  // Node CRUD & Graph Operations
  createNode: (partial?: {
    title?: string;
    color?: NodeColorKey;
    icon?: string;
    position?: { x: number; y: number };
  }) => string | null;
  updateNode: (
    nodeId: string,
    patch: Partial<
      Pick<
        RoadmapNodeRecord,
        | 'title'
        | 'description'
        | 'icon'
        | 'color'
        | 'status'
        | 'manualCompleted'
        | 'referencesText'
        | 'references'
        | 'notes'
        | 'deadline'
      >
    >,
    options?: { recordUndo?: boolean }
  ) => { ok: boolean; messageVi?: string };
  setNodePositionLive: (nodeId: string, position: { x: number; y: number }) => void;
  commitNodePositionsDrag: (
    moves: Array<{ id: string; from: { x: number; y: number }; to: { x: number; y: number } }>
  ) => void;
  duplicateNodes: (nodeIdsToDup: string[]) => string[];
  deleteElements: (nodeIdsToDelete: string[], edgeIdsToDelete?: string[]) => void;
  copyNodesToClipboard: (selectedIds: string[]) => number;
  pasteNodesFromClipboard: () => string[];
  applyAutoLayout: (direction?: 'TB' | 'LR') => Promise<boolean>;

  // Dependency Operations
  addDependencyEdge: (
    sourceNodeId: string,
    targetNodeId: string,
    handles?: { sourceHandle: string | null; targetHandle: string | null }
  ) => { ok: boolean; messageVi?: string };
  updateDependencyEdge: (edgeId: string, options: EdgeOptions) => void;
  removeDependencyEdge: (edgeId: string) => void;

  // Subtask Operations
  addSubtask: (
    nodeId: string,
    input: {
      title: string;
      priority?: string;
      deadline?: string | null;
      estimatedMinutes?: number | null;
    }
  ) => string | null;
  pasteMultipleSubtasks: (nodeId: string, rawText: string, defaultPriority?: string) => number;
  toggleSubtask: (nodeId: string, subtaskId: string) => { ok: boolean; messageVi?: string };
  updateSubtask: (
    nodeId: string,
    subtaskId: string,
    patch: Partial<
      Pick<
        SubtaskRecord,
        | 'title'
        | 'description'
        | 'required'
        | 'priority'
        | 'status'
        | 'completed'
        | 'notes'
        | 'referenceUrl'
        | 'deadline'
        | 'estimatedMinutes'
      >
    >
  ) => void;
  reorderSubtasks: (nodeId: string, fromIndex: number, toIndex: number) => void;
  duplicateSubtask: (nodeId: string, subtaskId: string) => void;
  deleteSubtask: (nodeId: string, subtaskId: string) => void;
  moveSubtaskToNode: (fromNodeId: string, subtaskId: string, toNodeId: string) => void;
  bulkSetSubtasksCompleted: (
    nodeId: string,
    subtaskIds: string[],
    completed: boolean
  ) => { ok: boolean; messageVi?: string };

  // Project Custom Priorities & Reference Links
  updateProjectPriorities: (priorities: PriorityDefinition[]) => void;
  addNodeReferenceLink: (nodeId: string, link: Omit<NodeReferenceLink, 'id'>) => void;
  removeNodeReferenceLink: (nodeId: string, linkId: string) => void;
}

const EMPTY_PROGRESS = computeProjectProgress([], [], [], DEFAULT_PRIORITIES, 'soft');

/**
 * Single-flight guard: concurrent initializeWorkspace() calls (e.g. React StrictMode
 * double effects) share ONE bootstrap so the seed project can never be created twice.
 */
let bootstrapInFlight: ReturnType<typeof bootstrapWorkspace> | null = null;
function bootstrapWorkspaceSingleFlight(): ReturnType<typeof bootstrapWorkspace> {
  if (!bootstrapInFlight) {
    bootstrapInFlight = bootstrapWorkspace().finally(() => {
      bootstrapInFlight = null;
    });
  }
  return bootstrapInFlight;
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => {
  let revision = 0;
  const transition = async <T>(fallback: T, action: () => Promise<T>): Promise<T> => {
    if (get().changingProject) return fallback;
    set({ changingProject: true });
    try {
      if (!(await get().flushPendingWrites())) {
        useUIStore.getState().pushToast({
          kind: 'error',
          title: 'Chưa thể lưu. Hãy đóng hộp thoại đang mở và chọn Thử lưu lại.',
        });
        return fallback;
      }
      return await action();
    } catch {
      useUIStore.getState().pushToast({
        kind: 'error',
        title: 'Không thể hoàn tất thao tác. Hãy kiểm tra ổ đĩa và thử lại.',
      });
      return fallback;
    } finally {
      set({ changingProject: false });
    }
  };
  const persistRunner = createDebouncedAsync(async (bundle: ProjectBundle, version: number) => {
    set({ saveStatus: 'saving' });
    try {
      const adapter = getPersistenceAdapter();
      await adapter.saveProjectBundle(bundle);
      const summaries = await adapter.listProjects();
      if (version === revision) set({ saveStatus: 'saved', projects: summaries });
    } catch {
      if (version === revision) set({ saveStatus: 'error' });
    }
  }, 160);

  const viewportRunner = createDebouncedAsync(async (project: ProjectRecord) => {
    try {
      await persistRunner.flush();
      const current = get().activeProject;
      if (current?.id === project.id) await getPersistenceAdapter().updateProjectMeta(current);
    } catch {
      // non-fatal viewport save
    }
  }, 450);

  const scheduleActiveSave = () => {
    const state = get();
    if (!state.activeProject) return;
    const autoSave = useSettingsStore.getState().settings.autoSave;
    const updatedProject: ProjectRecord = {
      ...state.activeProject,
      updatedAt: nowIso(),
    };
    const bundle = denormalizeBundle(
      updatedProject,
      state.nodesById,
      state.nodeIds,
      state.subtasksByNodeId,
      state.edges
    );

    // Update summary optimistically in memory for immediate sidebar/toolbar accuracy
    const totalSubtasks = state.projectProgress.totalSubtasks;
    const completedSubtasks = state.projectProgress.completedSubtasks;
    const nodeCount = state.nodeIds.length;
    set((s) => ({
      activeProject: updatedProject,
      saveStatus: autoSave ? 'saving' : 'unsaved',
      projects: s.projects.map((p) =>
        p.id === updatedProject.id
          ? {
              ...p,
              ...updatedProject,
              nodeCount,
              totalSubtasks,
              completedSubtasks,
            }
          : p
      ),
    }));

    revision++;
    if (autoSave) {
      persistRunner.schedule(bundle, revision);
    }
  };

  const captureSnapshot = (state: WorkspaceState): GraphSnapshot => ({
    nodesById: state.nodesById,
    nodeIds: state.nodeIds,
    subtasksByNodeId: state.subtasksByNodeId,
    edges: state.edges,
  });

  function validateSnapshot(project: ProjectRecord, snap: GraphSnapshot) {
    validateBundle({
      project,
      nodes: snap.nodeIds.map((id) => snap.nodesById[id]),
      edges: snap.edges,
      subtasks: Object.values(snap.subtasksByNodeId).flat(),
    });
  }

  const applyGraphMutation = (
    mutator: (current: GraphSnapshot) => GraphSnapshot,
    recordUndo = true
  ) => {
    const state = get();
    if (state.changingProject || !state.activeProject) return;
    const before = captureSnapshot(state);
    const next = mutator(before);
    if (next.edges !== before.edges) validateSnapshot(state.activeProject, next);
    const derived = buildDerivedState(
      state.activeProject,
      next.nodesById,
      next.nodeIds,
      next.subtasksByNodeId,
      next.edges,
      state.nodeMetricsById
    );

    // Cover alternate completion paths (status edits, paste, deleting/moving the last pending task).
    if (next.subtasksByNodeId !== before.subtasksByNodeId) {
      for (const id of next.nodeIds) {
        const m = derived.nodeMetricsById[id],
          prev = state.nodeMetricsById[id];
        if (
          m.dependency.isHardBlocked &&
          m.totalSubtasks &&
          !m.remainingSubtasks &&
          (!prev?.totalSubtasks || prev.remainingSubtasks > 0)
        ) {
          useUIStore.getState().pushToast({
            kind: 'warning',
            title: 'Chưa thể hoàn thành',
            description: m.dependency.hardMissingIds
              .map((key) => next.nodesById[key].title)
              .join(', '),
          });
          return;
        }
      }
    }
    set({
      nodesById: next.nodesById,
      nodeIds: next.nodeIds,
      subtasksByNodeId: next.subtasksByNodeId,
      edges: next.edges,
      nodeMetricsById: derived.nodeMetricsById,
      projectProgress: derived.projectProgress,
      past: recordUndo ? [...state.past.slice(-(MAX_UNDO_HISTORY - 1)), before] : state.past,
      future: recordUndo ? [] : state.future,
    });

    scheduleActiveSave();
  };

  const hydrateActiveBundle = (bundle: ProjectBundle | null) => {
    if (!bundle) {
      useInspectorStore.getState().selectNode(null, false);
      set({
        activeProject: null,
        nodesById: {},
        nodeIds: [],
        subtasksByNodeId: {},
        edges: [],
        nodeMetricsById: {},
        projectProgress: EMPTY_PROGRESS,
        past: [],
        future: [],
      });
      return;
    }

    const snap = normalizeBundle(bundle);
    const derived = buildDerivedState(
      bundle.project,
      snap.nodesById,
      snap.nodeIds,
      snap.subtasksByNodeId,
      snap.edges,
      {}
    );

    useInspectorStore.getState().selectNode(null, false);
    set({
      activeProject: bundle.project,
      nodesById: snap.nodesById,
      nodeIds: snap.nodeIds,
      subtasksByNodeId: snap.subtasksByNodeId,
      edges: snap.edges,
      nodeMetricsById: derived.nodeMetricsById,
      projectProgress: derived.projectProgress,
      past: [],
      future: [],
      saveStatus: 'saved',
    });
  };

  return {
    isBootstrapping: true,
    bootstrapError: null,
    dbPath: '',
    backendName: 'tauri-sqlite',
    saveStatus: 'saved',

    projects: [],
    activeProject: null,
    nodesById: {},
    nodeIds: [],
    subtasksByNodeId: {},
    edges: [],
    nodeMetricsById: {},
    projectProgress: EMPTY_PROGRESS,
    past: [],
    future: [],
    clipboard: null,

    changingProject: false,
    initializeWorkspace: async () => {
      set({ isBootstrapping: true, bootstrapError: null });
      try {
        const boot = await bootstrapWorkspaceSingleFlight();
        useSettingsStore.getState().hydrateSettings(boot.settings);
        set({
          projects: boot.projects,
          dbPath: boot.dbPath,
          backendName: boot.backendName,
          isBootstrapping: false,
        });
        hydrateActiveBundle(boot.activeBundle);
      } catch (err) {
        set({
          isBootstrapping: false,
          bootstrapError:
            err instanceof Error ? err.message : 'Không thể khởi tạo cơ sở dữ liệu workspace.',
        });
      }
    },

    closeWorkspace: (exit) =>
      transition(false, async () => {
        await exit();
        return true;
      }),
    flushPendingWrites: async () => {
      try {
        await viewportRunner.flush();
        await persistRunner.flush();
        if (get().saveStatus === 'unsaved') await get().saveNow();
        if (get().saveStatus !== 'saved') return false;
        await useSettingsStore.getState().flushSettings();
        await getPersistenceAdapter().flush();
        return get().saveStatus === 'saved';
      } catch {
        set({ saveStatus: 'error' });
        return false;
      }
    },
    saveNow: async () => {
      const s = get();
      if (!s.activeProject) {
        try {
          await getPersistenceAdapter().flush();
          set({ saveStatus: 'saved' });
        } catch {
          set({ saveStatus: 'error' });
        }
        return;
      }
      persistRunner.schedule(
        denormalizeBundle(s.activeProject, s.nodesById, s.nodeIds, s.subtasksByNodeId, s.edges),
        ++revision
      );
      await persistRunner.flush();
    },
    organizeProject: (id, change) =>
      transition(false, async () => {
        const adapter = getPersistenceAdapter();
        const { project } = await adapter.loadProject(id, false);
        const updated = organizePlan(project, change, nowIso());
        await adapter.updateProjectMeta(updated);
        const projects = await adapter.listProjects();
        set({ projects });
        if (get().activeProject?.id === id) {
          if (change === 'trash') {
            const next = projects.find((p) => !p.isArchived && !p.isTemplate);
            hydrateActiveBundle(null);
            if (next) hydrateActiveBundle(await adapter.loadProject(next.id, true));
            else await adapter.setWorkspaceMeta('active_project_id', '');
          } else set({ activeProject: updated });
        }
        return true;
      }),
    createProject: (input) =>
      transition('', async () => {
        const timestamp = nowIso();
        const projectId = createId('proj');
        const starterNodeId = createId('node');

        const newBundle: ProjectBundle = {
          project: {
            id: projectId,
            name: input.name.trim() || 'Dự án mới',
            description: input.description?.trim() ?? '',
            icon: input.icon ?? 'Network',
            color: input.color ?? 'purple',
            isFavorite: false,
            isArchived: false,
            isTemplate: false,
            dependencyMode: input.dependencyMode ?? 'soft',
            priorities: DEFAULT_PRIORITIES.map((p) => ({ ...p })),
            viewport: { x: 160, y: 120, zoom: 0.95 },
            settings: { layoutDirection: 'TB', collapseCompletedTasks: false },
            createdAt: timestamp,
            updatedAt: timestamp,
            lastOpenedAt: timestamp,
          },
          nodes: [
            {
              id: starterNodeId,
              projectId,
              title: 'Mục tiêu khởi đầu',
              description:
                'Nhấn vào node này để thêm các nhiệm vụ nhỏ (subtasks) ở Inspector bên phải.',
              icon: 'Compass',
              color: input.color ?? 'purple',
              status: 'not_started',
              manualCompleted: false,
              position: { x: 180, y: 100 },
              referencesText: '',
              references: [],
              notes: '',
              deadline: null,
              sortOrder: 0,
              createdAt: timestamp,
              updatedAt: timestamp,
            },
          ],
          subtasks: [],
          edges: [],
        };

        const adapter = getPersistenceAdapter();
        await adapter.saveProjectBundle(newBundle);
        await adapter.setWorkspaceMeta('active_project_id', projectId);
        const summaries = await adapter.listProjects();
        set({ projects: summaries });
        hydrateActiveBundle(newBundle);
        return projectId;
      }),

    switchProject: (projectId) =>
      transition(false, async () => {
        if (get().projects.find((p) => p.id === projectId)?.settings.trash) return false;
        if (get().activeProject?.id === projectId) return true;
        const adapter = getPersistenceAdapter();
        const bundle = await adapter.loadProject(projectId, true);
        const summaries = await adapter.listProjects();
        set({ projects: summaries });
        hydrateActiveBundle(bundle);
        return true;
      }),

    updateActiveProjectMeta: async (patch) => {
      if (get().changingProject) return;
      const s = get();
      if (!s.activeProject) return;
      const updated: ProjectRecord = {
        ...s.activeProject,
        ...patch,
        updatedAt: nowIso(),
      };
      const derived = buildDerivedState(
        updated,
        s.nodesById,
        s.nodeIds,
        s.subtasksByNodeId,
        s.edges,
        s.nodeMetricsById
      );
      set({
        activeProject: updated,
        nodeMetricsById: derived.nodeMetricsById,
        projectProgress: derived.projectProgress,
        projects: s.projects.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)),
      });
      await get().saveNow();
    },

    updateViewport: (viewport) => {
      if (get().changingProject) return;
      const s = get();
      if (!s.activeProject) return;
      const updated: ProjectRecord = {
        ...s.activeProject,
        viewport,
      };
      set({ activeProject: updated });
      viewportRunner.schedule(updated);
    },

    renameProject: async (projectId, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const s = get();
      const adapter = getPersistenceAdapter();
      if (s.activeProject?.id === projectId) {
        return s.updateActiveProjectMeta({ name: trimmed });
      } else {
        const target = s.projects.find((p) => p.id === projectId);
        if (!target) return;
        const {
          nodeCount: _n,
          totalSubtasks: _t,
          completedSubtasks: _c,
          completedManualNodes: _m,
          ...record
        } = target;
        await adapter.updateProjectMeta({
          ...record,
          name: trimmed,
          updatedAt: nowIso(),
        });
      }
      set({ projects: await adapter.listProjects() });
    },

    toggleFavoriteProject: async (projectId) => {
      const s = get();
      const target = s.projects.find((p) => p.id === projectId);
      if (!target) return;
      const nextFav = !target.isFavorite;
      const adapter = getPersistenceAdapter();
      if (s.activeProject?.id === projectId) {
        return s.updateActiveProjectMeta({ isFavorite: nextFav });
      } else {
        const {
          nodeCount: _n,
          totalSubtasks: _t,
          completedSubtasks: _c,
          completedManualNodes: _m,
          ...record
        } = target;
        await adapter.updateProjectMeta({
          ...record,
          isFavorite: nextFav,
          updatedAt: nowIso(),
        });
      }
      set({ projects: await adapter.listProjects() });
    },

    toggleArchiveProject: async (projectId) => {
      const s = get();
      const target = s.projects.find((p) => p.id === projectId);
      if (!target) return;
      const nextArchived = !target.isArchived;
      const adapter = getPersistenceAdapter();
      if (s.activeProject?.id === projectId) {
        return s.updateActiveProjectMeta({ isArchived: nextArchived });
      } else {
        const {
          nodeCount: _n,
          totalSubtasks: _t,
          completedSubtasks: _c,
          completedManualNodes: _m,
          ...record
        } = target;
        await adapter.updateProjectMeta({
          ...record,
          isArchived: nextArchived,
          updatedAt: nowIso(),
        });
      }
      const summaries = await adapter.listProjects();
      set({ projects: summaries });
    },

    duplicateProject: (projectId, asTemplate = false) =>
      transition('', async () => {
        const adapter = getPersistenceAdapter();
        const source = await adapter.loadProject(projectId, false);
        const timestamp = nowIso();
        const newProjectId = createId('proj');
        const nodeMap = new Map<string, string>();
        for (const n of source.nodes) {
          nodeMap.set(n.id, createId('node'));
        }

        const clonedBundle: ProjectBundle = {
          project: {
            ...source.project,
            id: newProjectId,
            name: asTemplate
              ? `${source.project.name} (Template)`
              : source.project.isTemplate
                ? source.project.name.replace(/\s*\(Template\)$/i, '')
                : `${source.project.name} (Bản sao)`,
            isTemplate: asTemplate,
            isArchived: false,
            createdAt: timestamp,
            updatedAt: timestamp,
            lastOpenedAt: timestamp,
          },
          nodes: source.nodes.map((n) => ({
            ...n,
            id: nodeMap.get(n.id)!,
            projectId: newProjectId,
            manualCompleted: asTemplate ? false : n.manualCompleted,
            status: asTemplate ? 'not_started' : n.status,
            createdAt: timestamp,
            updatedAt: timestamp,
          })),
          subtasks: source.subtasks.map((sub) => ({
            ...sub,
            id: createId('sub'),
            projectId: newProjectId,
            nodeId: nodeMap.get(sub.nodeId)!,
            completed: asTemplate ? false : sub.completed,
            status: asTemplate ? 'todo' : sub.status,
            completedAt: asTemplate ? null : sub.completedAt,
            createdAt: timestamp,
            updatedAt: timestamp,
          })),
          edges: source.edges.map((e) => ({
            ...e,
            ...newEdgeKey(),
            projectId: newProjectId,
            sourceNodeId: nodeMap.get(e.sourceNodeId)!,
            targetNodeId: nodeMap.get(e.targetNodeId)!,
            createdAt: timestamp,
          })),
        };

        await adapter.saveProjectBundle(clonedBundle);
        const summaries = await adapter.listProjects();
        set({ projects: summaries });
        if (!asTemplate) {
          await adapter.setWorkspaceMeta('active_project_id', newProjectId);
          hydrateActiveBundle(clonedBundle);
        }
        return newProjectId;
      }),

    deleteProject: (projectId) =>
      transition(false, async () => {
        const adapter = getPersistenceAdapter();
        await adapter.deleteProject(projectId);
        const summaries = await adapter.listProjects();
        set({ projects: summaries });

        if (get().activeProject?.id === projectId) {
          const fallback = summaries.find((p) => !p.isArchived && !p.isTemplate) ?? null;
          if (fallback) {
            const loaded = await adapter.loadProject(fallback.id, true);
            hydrateActiveBundle(loaded);
          } else {
            hydrateActiveBundle(null);
          }
        }
        return true;
      }),

    importRoadmapPayload: (payload, options) =>
      transition('', async () => {
        const bundle = materializeImportedProject(payload, {
          overrideName: options?.overrideName,
        });
        const adapter = getPersistenceAdapter();
        await adapter.saveProjectBundle(bundle);
        const summaries = await adapter.listProjects();
        set({ projects: summaries });
        if (options?.switchImmediately !== false) {
          await adapter.setWorkspaceMeta('active_project_id', bundle.project.id);
          hydrateActiveBundle(bundle);
        }
        return bundle.project.id;
      }),

    applyMarkdownSyncDiff: (diff, selection) => {
      const before = get();
      if (!before.activeProject || before.changingProject) throw Error('Dự án chưa sẵn sàng');
      const project = before.activeProject;
      applyGraphMutation((current) => applyPlanDiff(current, project, diff, selection), true);
      if (get().nodeIds === before.nodeIds)
        throw Error('Hãy hoàn thành các mục tiên quyết trước.');
    },
    exportActiveBundle: () => {
      const s = get();
      if (!s.activeProject) return null;
      return denormalizeBundle(
        s.activeProject,
        s.nodesById,
        s.nodeIds,
        s.subtasksByNodeId,
        s.edges
      );
    },

    restoreWorkspaceFromJson: (rawJson) =>
      transition<{ ok: boolean; error?: string }>(
        { ok: false, error: 'Không thể khôi phục. Kiểm tra trạng thái lưu và thử lại.' },
        async () => {
          const validation = validateWorkspaceBackupJson(rawJson);
          if (!validation.ok) {
            return { ok: false, error: validation.error };
          }

          const { payload } = validation;
          const safeSettings = parseSafeAppSettings(JSON.stringify(payload.settings));
          const adapter = getPersistenceAdapter();
          await adapter.restoreWorkspace({
            settingsJson: JSON.stringify(safeSettings),
            activeProjectId: payload.activeProjectId,
            projects: payload.projects,
          });

          useSettingsStore.getState().hydrateSettings(safeSettings);
          const summaries = await adapter.listProjects();
          const candidateId =
            payload.activeProjectId &&
            summaries.some((p) => p.id === payload.activeProjectId && !p.isArchived)
              ? payload.activeProjectId
              : (summaries.find((p) => !p.isArchived && !p.isTemplate)?.id ?? null);

          const activeBundle = candidateId
            ? await adapter.loadProject(candidateId, true)
            : null;
          set({ projects: summaries });
          hydrateActiveBundle(activeBundle);
          return { ok: true };
        }
      ),

    undo: () => {
      if (get().changingProject) return;
      const s = get();
      if (!s.activeProject || s.past.length === 0) return;
      const previous = s.past[s.past.length - 1];
      validateSnapshot(s.activeProject, previous);
      const current = captureSnapshot(s);
      const derived = buildDerivedState(
        s.activeProject,
        previous.nodesById,
        previous.nodeIds,
        previous.subtasksByNodeId,
        previous.edges,
        s.nodeMetricsById
      );
      set({
        nodesById: previous.nodesById,
        nodeIds: previous.nodeIds,
        subtasksByNodeId: previous.subtasksByNodeId,
        edges: previous.edges,
        nodeMetricsById: derived.nodeMetricsById,
        projectProgress: derived.projectProgress,
        past: s.past.slice(0, -1),
        future: [current, ...s.future.slice(0, MAX_UNDO_HISTORY - 1)],
      });
      scheduleActiveSave();
    },

    redo: () => {
      if (get().changingProject) return;
      const s = get();
      if (!s.activeProject || s.future.length === 0) return;
      const next = s.future[0];
      validateSnapshot(s.activeProject, next);
      const current = captureSnapshot(s);
      const derived = buildDerivedState(
        s.activeProject,
        next.nodesById,
        next.nodeIds,
        next.subtasksByNodeId,
        next.edges,
        s.nodeMetricsById
      );
      set({
        nodesById: next.nodesById,
        nodeIds: next.nodeIds,
        subtasksByNodeId: next.subtasksByNodeId,
        edges: next.edges,
        nodeMetricsById: derived.nodeMetricsById,
        projectProgress: derived.projectProgress,
        past: [...s.past.slice(-(MAX_UNDO_HISTORY - 1)), current],
        future: s.future.slice(1),
      });
      scheduleActiveSave();
    },

    createNode: (partial) => {
      const s = get();
      if (!s.activeProject) return null;
      const id = createId('node');
      const timestamp = nowIso();
      const count = s.nodeIds.length;
      const defaultPos = partial?.position ?? {
        x: 160 + (count % 3) * 330,
        y: 100 + Math.floor(count / 3) * 195,
      };

      const newNode: RoadmapNodeRecord = {
        id,
        projectId: s.activeProject.id,
        title: partial?.title?.trim() || `Mục tiêu ${count + 1}`,
        description: '',
        icon: partial?.icon ?? 'BookOpen',
        color: partial?.color ?? 'purple',
        status: 'not_started',
        manualCompleted: false,
        position: defaultPos,
        referencesText: '',
        references: [],
        notes: '',
        deadline: null,
        sortOrder: count,
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      applyGraphMutation((curr) => ({
        nodesById: { ...curr.nodesById, [id]: newNode },
        nodeIds: [...curr.nodeIds, id],
        subtasksByNodeId: { ...curr.subtasksByNodeId, [id]: [] },
        edges: curr.edges,
      }));

      useInspectorStore.getState().selectNode(id, true);
      return id;
    },

    updateNode: (nodeId, patch, options) => {
      const s = get();
      const node = s.nodesById[nodeId];
      if (!s.activeProject || !node) return { ok: false };

      const metric = s.nodeMetricsById[nodeId];
      if (
        metric?.dependency.isHardBlocked &&
        (patch.manualCompleted === true || patch.status === 'completed')
      ) {
        const unmetNames = metric.dependency.hardMissingIds
          .map((pid) => s.nodesById[pid]?.title ?? pid)
          .join(', ');
        return {
          ok: false,
          messageVi: `Chế độ Hard Dependency: Cần hoàn thành node tiên quyết trước (${unmetNames}).`,
        };
      }

      if (
        metric?.remainingSubtasks &&
        (patch.status === 'completed' || patch.manualCompleted === true)
      ) {
        return { ok: false, messageVi: 'Cần hoàn thành toàn bộ nhiệm vụ của node.' };
      }
      applyGraphMutation((curr) => {
        const existing = curr.nodesById[nodeId];
        if (!existing) return curr;
        const updatedNode: RoadmapNodeRecord = {
          ...existing,
          ...patch,
          updatedAt: nowIso(),
        };
        if (
          (curr.subtasksByNodeId[nodeId]?.length ?? 0) === 0 &&
          patch.status === 'completed'
        ) {
          updatedNode.manualCompleted = true;
        } else if (
          (curr.subtasksByNodeId[nodeId]?.length ?? 0) === 0 &&
          patch.status &&
          patch.status !== 'completed' &&
          patch.manualCompleted === undefined
        ) {
          updatedNode.manualCompleted = false;
        }

        return {
          ...curr,
          nodesById: { ...curr.nodesById, [nodeId]: updatedNode },
        };
      }, options?.recordUndo !== false);
      return { ok: true };
    },

    setNodePositionLive: (nodeId, position) => {
      // Fast 60fps position update in memory ONLY — NO database write, NO undo spam!
      set((s) => {
        const existing = s.nodesById[nodeId];
        if (!existing) return s;
        return {
          nodesById: {
            ...s.nodesById,
            [nodeId]: { ...existing, position },
          },
        };
      });
    },

    commitNodePositionsDrag: (moves) => {
      const s = get();
      if (!s.activeProject || moves.length === 0) return;
      const actuallyMoved = moves.filter(
        (m) => Math.abs(m.from.x - m.to.x) > 0.5 || Math.abs(m.from.y - m.to.y) > 0.5
      );
      if (actuallyMoved.length === 0) return;

      // Reconstruct pre-drag snapshot for clean single-step Undo!
      const preDragNodesById = { ...s.nodesById };
      for (const m of actuallyMoved) {
        if (preDragNodesById[m.id]) {
          preDragNodesById[m.id] = {
            ...preDragNodesById[m.id],
            position: m.from,
          };
        }
      }

      const preSnapshot: GraphSnapshot = {
        nodesById: preDragNodesById,
        nodeIds: s.nodeIds,
        subtasksByNodeId: s.subtasksByNodeId,
        edges: s.edges,
      };

      const postNodesById = { ...s.nodesById };
      const ts = nowIso();
      for (const m of actuallyMoved) {
        if (postNodesById[m.id]) {
          postNodesById[m.id] = {
            ...postNodesById[m.id],
            position: m.to,
            updatedAt: ts,
          };
        }
      }

      set({
        nodesById: postNodesById,
        past: [...s.past.slice(-(MAX_UNDO_HISTORY - 1)), preSnapshot],
        future: [],
      });
      scheduleActiveSave();
    },

    duplicateNodes: (nodeIdsToDup) => {
      const s = get();
      if (!s.activeProject || nodeIdsToDup.length === 0) return [];
      const projectId = s.activeProject.id;
      const ts = nowIso();
      const idMap = new Map<string, string>();
      const createdIds: string[] = [];

      for (const oldId of nodeIdsToDup) {
        if (s.nodesById[oldId]) {
          const newId = createId('node');
          idMap.set(oldId, newId);
          createdIds.push(newId);
        }
      }

      if (createdIds.length === 0) return [];

      applyGraphMutation((curr) => {
        const nextNodesById = { ...curr.nodesById };
        const nextNodeIds = [...curr.nodeIds];
        const nextSubtasks = { ...curr.subtasksByNodeId };
        const nextEdges = [...curr.edges];

        for (const [oldId, newId] of idMap.entries()) {
          const orig = curr.nodesById[oldId];
          nextNodesById[newId] = {
            ...orig,
            id: newId,
            title: `${orig.title} (Bản sao)`,
            position: { x: orig.position.x + 44, y: orig.position.y + 44 },
            references: orig.references.map((r) => ({ ...r, id: createId('ref') })),
            createdAt: ts,
            updatedAt: ts,
          };
          nextNodeIds.push(newId);

          const origSubs = curr.subtasksByNodeId[oldId] ?? [];
          nextSubtasks[newId] = origSubs.map((sub, idx) => ({
            ...sub,
            id: createId('sub'),
            nodeId: newId,
            sortOrder: idx,
            createdAt: ts,
            updatedAt: ts,
          }));
        }

        for (const e of curr.edges) {
          if (idMap.has(e.sourceNodeId) && idMap.has(e.targetNodeId)) {
            nextEdges.push({
              ...e,
              ...newEdgeKey(),
              projectId,
              sourceNodeId: idMap.get(e.sourceNodeId)!,
              targetNodeId: idMap.get(e.targetNodeId)!,
              label: e.label,
              createdAt: ts,
            });
          }
        }

        return {
          nodesById: nextNodesById,
          nodeIds: nextNodeIds,
          subtasksByNodeId: nextSubtasks,
          edges: nextEdges,
        };
      });

      if (createdIds.length === 1) {
        useInspectorStore.getState().selectNode(createdIds[0], true);
      }
      return createdIds;
    },

    deleteElements: (nodeIdsToDelete, edgeIdsToDelete = []) => {
      if (nodeIdsToDelete.length === 0 && edgeIdsToDelete.length === 0) return;
      const delNodes = new Set(nodeIdsToDelete);
      const delEdges = new Set(edgeIdsToDelete);

      applyGraphMutation((curr) => {
        const nextNodesById = { ...curr.nodesById };
        const nextSubtasks = { ...curr.subtasksByNodeId };
        for (const id of delNodes) {
          delete nextNodesById[id];
          delete nextSubtasks[id];
        }
        const nextNodeIds = curr.nodeIds.filter((id) => !delNodes.has(id));
        const nextEdges = curr.edges.filter(
          (e) =>
            !delEdges.has(e.id) &&
            !delNodes.has(e.sourceNodeId) &&
            !delNodes.has(e.targetNodeId)
        );
        return {
          nodesById: nextNodesById,
          nodeIds: nextNodeIds,
          subtasksByNodeId: nextSubtasks,
          edges: nextEdges,
        };
      });

      const selected = useInspectorStore.getState().selectedNodeId;
      if (selected && delNodes.has(selected)) {
        useInspectorStore.getState().selectNode(null, false);
      }
    },

    copyNodesToClipboard: (selectedIds) => {
      const s = get();
      const idSet = new Set(selectedIds.filter((id) => Boolean(s.nodesById[id])));
      if (idSet.size === 0) return 0;

      const nodes = Array.from(idSet).map((id) => structuredClone(s.nodesById[id]));
      const subtasksByOldNodeId: Record<string, SubtaskRecord[]> = {};
      for (const id of idSet) {
        subtasksByOldNodeId[id] = structuredClone(s.subtasksByNodeId[id] ?? []);
      }
      const internalEdges = s.edges.filter(
        (e) => idSet.has(e.sourceNodeId) && idSet.has(e.targetNodeId)
      );

      set({
        clipboard: {
          nodes,
          subtasksByOldNodeId,
          internalEdges,
        },
      });
      return nodes.length;
    },

    pasteNodesFromClipboard: () => {
      const s = get();
      if (!s.activeProject || !s.clipboard || s.clipboard.nodes.length === 0) {
        return [];
      }
      const projectId = s.activeProject.id;
      const clip = s.clipboard;
      const ts = nowIso();
      const idMap = new Map<string, string>();
      const pastedIds: string[] = [];

      for (const n of clip.nodes) {
        const newId = createId('node');
        idMap.set(n.id, newId);
        pastedIds.push(newId);
      }

      applyGraphMutation((curr) => {
        const nextNodesById = { ...curr.nodesById };
        const nextNodeIds = [...curr.nodeIds];
        const nextSubtasks = { ...curr.subtasksByNodeId };
        const nextEdges = [...curr.edges];

        for (const n of clip.nodes) {
          const newId = idMap.get(n.id)!;
          nextNodesById[newId] = {
            ...structuredClone(n),
            id: newId,
            projectId,
            position: { x: n.position.x + 56, y: n.position.y + 56 },
            references: n.references.map((r) => ({ ...r, id: createId('ref') })),
            createdAt: ts,
            updatedAt: ts,
          };
          nextNodeIds.push(newId);

          const oldSubs = clip.subtasksByOldNodeId[n.id] ?? [];
          nextSubtasks[newId] = oldSubs.map((sub, idx) => ({
            ...structuredClone(sub),
            id: createId('sub'),
            projectId,
            nodeId: newId,
            sortOrder: idx,
            createdAt: ts,
            updatedAt: ts,
          }));
        }

        for (const ie of clip.internalEdges) {
          const src = idMap.get(ie.sourceNodeId);
          const tgt = idMap.get(ie.targetNodeId);
          if (src && tgt) {
            nextEdges.push({
              ...ie,
              ...newEdgeKey(),
              projectId,
              sourceNodeId: src,
              targetNodeId: tgt,
              label: ie.label,
              createdAt: ts,
            });
          }
        }

        return {
          nodesById: nextNodesById,
          nodeIds: nextNodeIds,
          subtasksByNodeId: nextSubtasks,
          edges: nextEdges,
        };
      });

      if (pastedIds.length === 1) {
        useInspectorStore.getState().selectNode(pastedIds[0], true);
      }
      return pastedIds;
    },

    applyAutoLayout: async (direction = 'TB') => {
      const s = get();
      if (!s.activeProject || !s.nodeIds.length) return false;
      const { sizes } = useGraphViewStore.getState();
      const boxes = s.nodeIds.map((id) => ({
        id,
        ...s.nodesById[id].position,
        ...(sizes[id] ?? { width: ROADMAP_NODE_WIDTH, height: ROADMAP_NODE_HEIGHT }),
      }));
      let layout;
      try {
        layout = await layeredLayout(boxes, s.edges, direction === 'LR');
      } catch {
        useUIStore
          .getState()
          .pushToast({ kind: 'error', title: 'Không thể tự động bố trí sơ đồ' });
        return false;
      }
      if (get().nodesById !== s.nodesById || get().edges !== s.edges) return false;
      useGraphViewStore.setState({ layout });
      const positions = layout.boxes;
      const ts = nowIso();
      applyGraphMutation((curr) => {
        const nextNodesById = { ...curr.nodesById };
        for (const id of curr.nodeIds) {
          const pos = positions.get(id);
          if (pos && nextNodesById[id]) {
            nextNodesById[id] = {
              ...nextNodesById[id],
              position: { x: pos.x, y: pos.y },
              updatedAt: ts,
            };
          }
        }
        return { ...curr, nodesById: nextNodesById };
      });
      useUIStore.getState().requestFitView();
      return true;
    },

    addDependencyEdge: (sourceNodeId, targetNodeId, handles) => {
      const s = get();
      if (!s.activeProject) return { ok: false };
      const nodesList = s.nodeIds.map((id) => s.nodesById[id]);
      const check = validateEdgeAddition(
        nodesList,
        s.edges,
        sourceNodeId,
        targetNodeId,
        handles
      );
      if (!check.valid) {
        return { ok: false, messageVi: check.messageVi };
      }

      const newEdge: DependencyEdgeRecord = {
        ...newEdgeKey(),
        dependencyType: null,
        requirement: isOriginalSample(s.activeProject, nodesList) ? 's-tier' : 'all',
        threshold: null,
        projectId: s.activeProject.id,
        sourceNodeId,
        targetNodeId,
        label: '',
        createdAt: nowIso(),
      };

      applyGraphMutation((curr) => ({
        ...curr,
        edges: [...curr.edges, newEdge],
      }));
      return { ok: true };
    },

    updateDependencyEdge: (edgeId, options) => {
      const e = get().edges.find((e) => e.id === edgeId);
      if (!e) return;
      const {
        dependencyType = e.dependencyType,
        requirement = e.requirement,
        threshold = e.threshold,
      } = options;
      const next = {
        ...e,
        dependencyType,
        requirement,
        threshold: requirement === 'threshold' ? threshold : null,
      };
      if (validEdgeFields(next))
        applyGraphMutation((curr) => ({
          ...curr,
          edges: curr.edges.map((v) => (v.id === edgeId ? next : v)),
        }));
    },
    removeDependencyEdge: (edgeId) => {
      applyGraphMutation((curr) => ({
        ...curr,
        edges: curr.edges.filter((e) => e.id !== edgeId),
      }));
    },

    addSubtask: (nodeId, input) => {
      const s = get();
      if (!s.activeProject || !s.nodesById[nodeId]) return null;
      const title = input.title.trim();
      if (!title) return null;

      const ts = nowIso();
      const id = createId('sub');
      const existingList = s.subtasksByNodeId[nodeId] ?? [];
      const newTask: SubtaskRecord = {
        id,
        projectId: s.activeProject.id,
        nodeId,
        title,
        description: '',
        completed: false,
        status: 'todo',
        priority: input.priority ?? s.activeProject.priorities[0]?.code ?? 'S',
        notes: '',
        referenceUrl: '',
        deadline: input.deadline ?? null,
        estimatedMinutes: input.estimatedMinutes ?? null,
        sortOrder: existingList.length,
        completedAt: null,
        createdAt: ts,
        updatedAt: ts,
      };

      applyGraphMutation((curr) => ({
        ...curr,
        subtasksByNodeId: {
          ...curr.subtasksByNodeId,
          [nodeId]: [...(curr.subtasksByNodeId[nodeId] ?? []), newTask],
        },
      }));
      return id;
    },

    pasteMultipleSubtasks: (nodeId, rawText, defaultPriority = 'A') => {
      const s = get();
      if (!s.activeProject || !s.nodesById[nodeId]) return 0;
      const allowed = new Set(s.activeProject.priorities.map((p) => p.code));
      const drafts = parseClipboardTasksText(rawText, defaultPriority, allowed);
      if (drafts.length === 0) return 0;

      const projectId = s.activeProject.id;
      const ts = nowIso();

      applyGraphMutation((curr) => {
        const base = curr.subtasksByNodeId[nodeId] ?? [];
        const created: SubtaskRecord[] = drafts.map((d, idx) => ({
          id: createId('sub'),
          projectId,
          nodeId,
          title: d.title,
          description: '',
          completed: d.completed,
          status: d.completed ? 'done' : 'todo',
          priority: d.priority,
          notes: '',
          referenceUrl: '',
          deadline: null,
          estimatedMinutes: null,
          sortOrder: base.length + idx,
          completedAt: d.completed ? ts : null,
          createdAt: ts,
          updatedAt: ts,
        }));

        return {
          ...curr,
          subtasksByNodeId: {
            ...curr.subtasksByNodeId,
            [nodeId]: [...base, ...created],
          },
        };
      });

      return drafts.length;
    },

    toggleSubtask: (nodeId, subtaskId) => {
      const s = get();
      if (!s.activeProject) return { ok: false };
      const list = s.subtasksByNodeId[nodeId] ?? [];
      const target = list.find((t) => t.id === subtaskId);
      if (!target) return { ok: false };

      const nextCompleted = !target.completed;
      if (nextCompleted) {
        // Check if ticking this task would complete the entire node while prerequisites are unmet
        const otherIncompleteCount = list.filter(
          (t) => t.id !== subtaskId && !t.completed
        ).length;
        const metric = s.nodeMetricsById[nodeId];
        if (
          otherIncompleteCount === 0 &&
          metric &&
          metric.dependency.hardMissingIds.length > 0
        ) {
          const unmetNames = metric.dependency.hardMissingIds
            .map((pid) => s.nodesById[pid]?.title ?? pid)
            .join(', ');
          return {
            ok: false,
            messageVi: `Hard Dependency: Chưa thể hoàn thành 100% node này khi điều kiện tiên quyết chưa đạt (${unmetNames}).`,
          };
        }
      }

      const ts = nowIso();
      applyGraphMutation((curr) => {
        const currList = curr.subtasksByNodeId[nodeId] ?? [];
        return {
          ...curr,
          subtasksByNodeId: {
            ...curr.subtasksByNodeId,
            [nodeId]: currList.map((item) =>
              item.id === subtaskId
                ? {
                    ...item,
                    completed: nextCompleted,
                    status: nextCompleted ? 'done' : 'todo',
                    completedAt: nextCompleted ? ts : null,
                    updatedAt: ts,
                  }
                : item
            ),
          },
        };
      });
      return { ok: true };
    },

    updateSubtask: (nodeId, subtaskId, patch) => {
      const ts = nowIso();
      applyGraphMutation((curr) => {
        const currList = curr.subtasksByNodeId[nodeId] ?? [];
        return {
          ...curr,
          subtasksByNodeId: {
            ...curr.subtasksByNodeId,
            [nodeId]: currList.map((item) => {
              if (item.id !== subtaskId) return item;
              const nextCompleted =
                patch.completed !== undefined
                  ? patch.completed
                  : patch.status !== undefined
                    ? patch.status === 'done'
                    : item.completed;
              const nextStatus =
                patch.status !== undefined
                  ? patch.status
                  : patch.completed !== undefined
                    ? patch.completed
                      ? 'done'
                      : 'todo'
                    : item.status;

              return {
                ...item,
                ...patch,
                completed: nextCompleted,
                status: nextStatus,
                completedAt: nextCompleted ? (item.completedAt ?? ts) : null,
                updatedAt: ts,
              };
            }),
          },
        };
      });
    },

    reorderSubtasks: (nodeId, fromIndex, toIndex) => {
      if (fromIndex === toIndex) return;
      applyGraphMutation((curr) => {
        const list = [...(curr.subtasksByNodeId[nodeId] ?? [])];
        if (
          fromIndex < 0 ||
          fromIndex >= list.length ||
          toIndex < 0 ||
          toIndex >= list.length
        ) {
          return curr;
        }
        const [moved] = list.splice(fromIndex, 1);
        list.splice(toIndex, 0, moved);
        return {
          ...curr,
          subtasksByNodeId: {
            ...curr.subtasksByNodeId,
            [nodeId]: list.map((t, idx) => ({ ...t, sortOrder: idx })),
          },
        };
      });
    },

    duplicateSubtask: (nodeId, subtaskId) => {
      const ts = nowIso();
      applyGraphMutation((curr) => {
        const list = [...(curr.subtasksByNodeId[nodeId] ?? [])];
        const idx = list.findIndex((t) => t.id === subtaskId);
        if (idx === -1) return curr;
        const copy: SubtaskRecord = {
          ...list[idx],
          id: createId('sub'),
          title: `${list[idx].title} (Bản sao)`,
          createdAt: ts,
          updatedAt: ts,
        };
        list.splice(idx + 1, 0, copy);
        return {
          ...curr,
          subtasksByNodeId: {
            ...curr.subtasksByNodeId,
            [nodeId]: list.map((t, i) => ({ ...t, sortOrder: i })),
          },
        };
      });
    },

    deleteSubtask: (nodeId, subtaskId) => {
      applyGraphMutation((curr) => {
        const list = (curr.subtasksByNodeId[nodeId] ?? []).filter((t) => t.id !== subtaskId);
        return {
          ...curr,
          subtasksByNodeId: {
            ...curr.subtasksByNodeId,
            [nodeId]: list.map((t, i) => ({ ...t, sortOrder: i })),
          },
        };
      });
    },

    moveSubtaskToNode: (fromNodeId, subtaskId, toNodeId) => {
      if (fromNodeId === toNodeId) return;
      const ts = nowIso();
      applyGraphMutation((curr) => {
        if (!curr.nodesById[toNodeId]) return curr;
        const fromList = curr.subtasksByNodeId[fromNodeId] ?? [];
        const target = fromList.find((t) => t.id === subtaskId);
        if (!target) return curr;

        const nextFrom = fromList
          .filter((t) => t.id !== subtaskId)
          .map((t, i) => ({ ...t, sortOrder: i }));
        const toList = curr.subtasksByNodeId[toNodeId] ?? [];
        const movedTask: SubtaskRecord = {
          ...target,
          nodeId: toNodeId,
          sortOrder: toList.length,
          updatedAt: ts,
        };

        return {
          ...curr,
          subtasksByNodeId: {
            ...curr.subtasksByNodeId,
            [fromNodeId]: nextFrom,
            [toNodeId]: [...toList, movedTask],
          },
        };
      });
    },

    bulkSetSubtasksCompleted: (nodeId, subtaskIds, completed) => {
      const s = get();
      if (!s.activeProject || subtaskIds.length === 0) return { ok: false };
      const idSet = new Set(subtaskIds);
      const list = s.subtasksByNodeId[nodeId] ?? [];

      if (completed) {
        const remainingIncomplete = list.filter((t) => !idSet.has(t.id) && !t.completed).length;
        const metric = s.nodeMetricsById[nodeId];
        if (
          remainingIncomplete === 0 &&
          metric &&
          metric.dependency.hardMissingIds.length > 0
        ) {
          const unmetNames = metric.dependency.hardMissingIds
            .map((pid) => s.nodesById[pid]?.title ?? pid)
            .join(', ');
          return {
            ok: false,
            messageVi: `Hard Dependency: Chưa thể hoàn thành 100% node này khi điều kiện tiên quyết chưa đạt (${unmetNames}).`,
          };
        }
      }

      const ts = nowIso();
      applyGraphMutation((curr) => {
        const currList = curr.subtasksByNodeId[nodeId] ?? [];
        return {
          ...curr,
          subtasksByNodeId: {
            ...curr.subtasksByNodeId,
            [nodeId]: currList.map((item) =>
              idSet.has(item.id)
                ? {
                    ...item,
                    completed,
                    status: completed ? 'done' : 'todo',
                    completedAt: completed ? (item.completedAt ?? ts) : null,
                    updatedAt: ts,
                  }
                : item
            ),
          },
        };
      });
      return { ok: true };
    },

    updateProjectPriorities: (priorities) => {
      if (priorities.length === 0) return;
      void get().updateActiveProjectMeta({ priorities });
    },

    addNodeReferenceLink: (nodeId, link) => {
      const s = get();
      const node = s.nodesById[nodeId];
      if (!node || !link.title.trim()) return;
      s.updateNode(nodeId, {
        references: [
          ...node.references,
          {
            id: createId('ref'),
            title: link.title.trim(),
            url: link.url.trim(),
            note: link.note.trim(),
          },
        ],
      });
    },

    removeNodeReferenceLink: (nodeId, linkId) => {
      const s = get();
      const node = s.nodesById[nodeId];
      if (!node) return;
      s.updateNode(nodeId, {
        references: node.references.filter((r) => r.id !== linkId),
      });
    },
  };
});
