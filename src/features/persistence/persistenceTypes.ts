import type {
  BackupSnapshotMeta,
  ProjectBundle,
  ProjectRecord,
  ProjectSummary,
} from '@/shared/types/domain';

export interface BootstrapState {
  initialSeedCompleted: boolean;
  activeProjectId: string | null;
  settingsJson: string | null;
  projects: ProjectSummary[];
  dbPath: string;
}

export interface WorkspaceRestoreInput {
  settingsJson: string;
  activeProjectId: string | null;
  projects: ProjectBundle[];
}

export interface IPersistenceAdapter {
  readonly backendName: 'tauri-sqlite' | 'indexeddb';
  getBootstrapState(): Promise<BootstrapState>;
  setWorkspaceMeta(key: string, value: string): Promise<void>;
  saveSettings(jsonPayload: string): Promise<void>;
  listProjects(): Promise<ProjectSummary[]>;
  loadProject(projectId: string, markOpened?: boolean): Promise<ProjectBundle>;
  saveProjectBundle(bundle: ProjectBundle): Promise<void>;
  updateProjectMeta(project: ProjectRecord): Promise<void>;
  deleteProject(projectId: string): Promise<void>;
  exportAllBundles(): Promise<ProjectBundle[]>;
  restoreWorkspace(payload: WorkspaceRestoreInput): Promise<void>;
  createBackup(label: string, backupJson: string): Promise<BackupSnapshotMeta>;
  listBackups(): Promise<BackupSnapshotMeta[]>;
  loadBackupJson(backupId: string): Promise<string>;
  deleteBackup(backupId: string): Promise<void>;
  flush(): Promise<void>;
}
