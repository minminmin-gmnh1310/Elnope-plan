export type NodeColorKey =
  | 'blue'
  | 'purple'
  | 'orange'
  | 'yellow'
  | 'red'
  | 'green'
  | 'pink'
  | 'teal'
  | 'indigo';

export type NodeStatus =
  | 'not_started'
  | 'in_progress'
  | 'completed'
  | 'blocked'
  | 'on_hold';

export type SubtaskStatus = 'todo' | 'in_progress' | 'done';

export type DependencyMode = 'soft' | 'hard';

export type DefaultPriorityCode = 'S' | 'A' | 'B' | 'C';

export interface PriorityDefinition {
  code: string;
  label: string;
  description: string;
  colorToken: string;
  order: number;
}

export interface NodeReferenceLink {
  id: string;
  title: string;
  url: string;
  note: string;
}

export interface CanvasViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface ProjectSettings {
  folder?: string;
  trash?: { at: string; wasArchived: boolean };
  collapseCompletedTasks?: boolean;
  layoutDirection?: 'TB' | 'LR';
}

export interface ProjectRecord {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: NodeColorKey;
  isFavorite: boolean;
  isArchived: boolean;
  isTemplate: boolean;
  dependencyMode: DependencyMode;
  priorities: PriorityDefinition[];
  viewport: CanvasViewport;
  settings: ProjectSettings;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string;
}

export interface ProjectSummary extends ProjectRecord {
  nodeCount: number;
  totalSubtasks: number;
  completedSubtasks: number;
  completedManualNodes: number;
}

export interface RoadmapNodeRecord {
  id: string;
  projectId: string;
  title: string;
  description: string;
  icon: string;
  color: NodeColorKey;
  status: NodeStatus;
  manualCompleted: boolean;
  position: {
    x: number;
    y: number;
  };
  referencesText: string;
  references: NodeReferenceLink[];
  notes: string;
  deadline: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface SubtaskRecord {
  required?: boolean;
  id: string;
  projectId: string;
  nodeId: string;
  title: string;
  description: string;
  completed: boolean;
  status: SubtaskStatus;
  priority: string;
  notes: string;
  referenceUrl: string;
  deadline: string | null;
  estimatedMinutes: number | null;
  sortOrder: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CompletionRequirement = 'all' | 'required' | 's-tier' | 'threshold';

export interface DependencyEdgeRecord {
  /** Omitted on v1 data. A missing type follows the project default. */
  sourceHandle?: string;
  targetHandle?: string;
  dependencyType?: DependencyMode | null;
  requirement?: CompletionRequirement;
  threshold?: number | null;
  id: string;
  projectId: string;
  sourceNodeId: string;
  targetNodeId: string;
  label: string;
  createdAt: string;
}

export interface ProjectBundle {
  project: ProjectRecord;
  nodes: RoadmapNodeRecord[];
  subtasks: SubtaskRecord[];
  edges: DependencyEdgeRecord[];
}

export type ThemeId = 'ugreen-purple' | 'dark-neutral' | 'light-plum';
export type AccentPresetId = 'magenta-pink' | 'violet-cyan' | 'rose-amber' | 'emerald-teal';
export type EdgeStyleId = 'smoothstep' | 'bezier' | 'straight';
export type AppViewId = 'dashboard' | 'roadmap' | 'tasks' | 'projects' | 'stats' | 'settings';

export interface AppSettings {
  theme: ThemeId;
  accentPreset: AccentPresetId;
  uiScale: number;
  fontSize: number;
  compactMode: boolean;
  canvasGrid: boolean;
  showMinimap: boolean;
  edgeStyle: EdgeStyleId;
  reduceMotion: boolean;
  autoSave: boolean;
  autoBackup: boolean;
  language: 'vi' | 'en';
  sidebarCollapsed: boolean;
  inspectorWidth: number;
}

export interface BackupSnapshotMeta {
  id: string;
  label: string;
  createdAt: string;
  projectCount: number;
  nodeCount: number;
  subtaskCount: number;
  sizeBytes: number;
  filePath?: string;
}

export interface WorkspaceBackupPayload {
  backupVersion: '1.0';
  appName: 'Elnope Flow';
  exportedAt: string;
  settings: AppSettings;
  activeProjectId: string | null;
  projects: ProjectBundle[];
}
