import { invoke } from '@tauri-apps/api/core';
import type {
  BackupSnapshotMeta,
  ProjectBundle,
  ProjectRecord,
  ProjectSummary,
} from '@/shared/types/domain';
import type {
  BootstrapState,
  IPersistenceAdapter,
  WorkspaceRestoreInput,
} from './persistenceTypes';

export class TauriSqliteAdapter implements IPersistenceAdapter {
  readonly backendName = 'tauri-sqlite' as const;

  async getBootstrapState(): Promise<BootstrapState> {
    return await invoke<BootstrapState>('db_get_bootstrap_state');
  }

  async setWorkspaceMeta(key: string, value: string): Promise<void> {
    await invoke('db_set_workspace_meta', { key, value });
  }

  async saveSettings(jsonPayload: string): Promise<void> {
    await invoke('db_save_settings', { jsonPayload });
  }

  async listProjects(): Promise<ProjectSummary[]> {
    return await invoke<ProjectSummary[]>('db_list_projects');
  }

  async loadProject(projectId: string, markOpened = true): Promise<ProjectBundle> {
    return await invoke<ProjectBundle>('db_load_project', {
      projectId,
      markOpened,
    });
  }

  async saveProjectBundle(bundle: ProjectBundle): Promise<void> {
    await invoke('db_save_project_bundle', { bundle });
  }

  async updateProjectMeta(project: ProjectRecord): Promise<void> {
    await invoke('db_update_project_meta', { project });
  }

  async deleteProject(projectId: string): Promise<void> {
    await invoke('db_delete_project', { projectId });
  }

  async exportAllBundles(): Promise<ProjectBundle[]> {
    return await invoke<ProjectBundle[]>('db_export_all_bundles');
  }

  async restoreWorkspace(payload: WorkspaceRestoreInput): Promise<void> {
    await invoke('db_restore_workspace', { payload });
  }

  async createBackup(
    label: string,
    backupJson: string
  ): Promise<BackupSnapshotMeta> {
    return await invoke<BackupSnapshotMeta>('db_create_backup', {
      label,
      backupJson,
    });
  }

  async listBackups(): Promise<BackupSnapshotMeta[]> {
    return await invoke<BackupSnapshotMeta[]>('db_list_backups');
  }

  async loadBackupJson(backupId: string): Promise<string> {
    return await invoke<string>('db_load_backup_json', { backupId });
  }

  async deleteBackup(backupId: string): Promise<void> {
    await invoke('db_delete_backup', { backupId });
  }

  async flush(): Promise<void> {
    await invoke('db_flush');
  }
}
