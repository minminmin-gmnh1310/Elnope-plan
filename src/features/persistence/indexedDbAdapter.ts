import { upgradeBundle } from './bundleEngine';
import type {
  BackupSnapshotMeta,
  ProjectBundle,
  ProjectRecord,
  ProjectSummary,
} from '@/shared/types/domain';
import { nowIso } from '@/shared/utils/id';
import type {
  BootstrapState,
  IPersistenceAdapter,
  WorkspaceRestoreInput,
} from './persistenceTypes';

const IDB_NAME = 'elnope_flow_idb_v1';
const IDB_VERSION = 1;

interface StoredBackupRecord {
  meta: BackupSnapshotMeta;
  json: string;
}

function summarizeBundle(bundle: ProjectBundle): ProjectSummary {
  const subsByNodeCount = new Map<string, number>();
  let completedSubtasks = 0;
  for (const s of bundle.subtasks) {
    subsByNodeCount.set(s.nodeId, (subsByNodeCount.get(s.nodeId) ?? 0) + 1);
    if (s.completed) completedSubtasks += 1;
  }
  let completedManualNodes = 0;
  for (const n of bundle.nodes) {
    if ((subsByNodeCount.get(n.id) ?? 0) === 0 && n.manualCompleted) {
      completedManualNodes += 1;
    }
  }
  return {
    ...bundle.project,
    nodeCount: bundle.nodes.length,
    totalSubtasks: bundle.subtasks.length,
    completedSubtasks,
    completedManualNodes,
  };
}

/**
 * Transactional IndexedDB persistence adapter used ONLY when running outside Tauri
 * (e.g., Vite browser preview, automated UI tests, Vitest integration tests).
 * Never uses localStorage as main database.
 */
export class IndexedDbAdapter implements IPersistenceAdapter {
  readonly backendName = 'indexeddb' as const;
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(private readonly dbName: string = IDB_NAME) {}

  async close(): Promise<void> {
    if (this.dbPromise) {
      const db = await this.dbPromise;
      db.close();
      this.dbPromise = null;
    }
  }

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta');
        }
        if (!db.objectStoreNames.contains('bundles')) {
          db.createObjectStore('bundles', { keyPath: 'project.id' });
        }
        if (!db.objectStoreNames.contains('backups')) {
          db.createObjectStore('backups', { keyPath: 'meta.id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
    });
    return this.dbPromise;
  }

  private async runTx<T>(
    stores: string[],
    mode: IDBTransactionMode,
    worker: (tx: IDBTransaction) => Promise<T> | T
  ): Promise<T> {
    const db = await this.openDb();
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let resultValue: T;
      let hasResult = false;

      Promise.resolve(worker(tx))
        .then((val) => {
          resultValue = val;
          hasResult = true;
        })
        .catch((err) => {
          try {
            tx.abort();
          } catch {
            // ignore already completed/aborted
          }
          reject(err);
        });

      tx.oncomplete = () => {
        if (hasResult) resolve(resultValue);
      };
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB tx error'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB tx aborted'));
    });
  }

  private reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async getBootstrapState(): Promise<BootstrapState> {
    const [seedFlag, activeProjectId, settingsJson, projects] = await Promise.all([
      this.getMeta('initial_seed_completed'),
      this.getMeta('active_project_id'),
      this.getMeta('app_settings'),
      this.listProjects(),
    ]);
    return {
      initialSeedCompleted: seedFlag === 'true',
      activeProjectId: activeProjectId ?? null,
      settingsJson: settingsJson ?? null,
      projects,
      dbPath: 'IndexedDB://elnope_flow_idb_v1',
    };
  }

  private async getMeta(key: string): Promise<string | undefined> {
    return await this.runTx(['meta'], 'readonly', (tx) =>
      this.reqToPromise<string | undefined>(tx.objectStore('meta').get(key))
    );
  }

  async setWorkspaceMeta(key: string, value: string): Promise<void> {
    await this.runTx(['meta'], 'readwrite', (tx) =>
      this.reqToPromise(tx.objectStore('meta').put(value, key))
    );
  }

  async saveSettings(jsonPayload: string): Promise<void> {
    await this.setWorkspaceMeta('app_settings', jsonPayload);
  }

  async listProjects(): Promise<ProjectSummary[]> {
    const bundles = await this.exportAllBundles();
    const summaries = bundles.map(summarizeBundle);
    summaries.sort((a, b) => {
      if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
      return b.lastOpenedAt.localeCompare(a.lastOpenedAt);
    });
    return summaries;
  }

  async loadProject(projectId: string, markOpened = true): Promise<ProjectBundle> {
    return await this.runTx(['bundles', 'meta'], 'readwrite', async (tx) => {
      const store = tx.objectStore('bundles');
      const bundle = await this.reqToPromise<ProjectBundle | undefined>(store.get(projectId));
      if (!bundle) {
        throw new Error(`Không tìm thấy project "${projectId}".`);
      }
      const upgraded = upgradeBundle(bundle);
      if (markOpened) {
        const updated: ProjectBundle = {
          ...upgraded,
          project: {
            ...bundle.project,
            lastOpenedAt: nowIso(),
          },
        };
        await this.reqToPromise(store.put(updated));
        await this.reqToPromise(tx.objectStore('meta').put(projectId, 'active_project_id'));
        return updated;
      }
      return upgraded;
    });
  }

  async saveProjectBundle(bundle: ProjectBundle): Promise<void> {
    bundle = upgradeBundle(bundle);
    await this.runTx(['bundles'], 'readwrite', (tx) =>
      this.reqToPromise(tx.objectStore('bundles').put(structuredClone(bundle)))
    );
  }

  async updateProjectMeta(project: ProjectRecord): Promise<void> {
    await this.runTx(['bundles'], 'readwrite', async (tx) => {
      const store = tx.objectStore('bundles');
      const existing = await this.reqToPromise<ProjectBundle | undefined>(
        store.get(project.id)
      );
      if (!existing) return;
      await this.reqToPromise(
        store.put({
          ...existing,
          project: structuredClone(project),
        })
      );
    });
  }

  async deleteProject(projectId: string): Promise<void> {
    await this.runTx(['bundles'], 'readwrite', (tx) =>
      this.reqToPromise(tx.objectStore('bundles').delete(projectId))
    );
  }

  async exportAllBundles(): Promise<ProjectBundle[]> {
    return await this.runTx(['bundles'], 'readonly', (tx) =>
      this.reqToPromise<ProjectBundle[]>(tx.objectStore('bundles').getAll())
    );
  }

  async restoreWorkspace(payload: WorkspaceRestoreInput): Promise<void> {
    const projects = payload.projects.map(upgradeBundle);
    await this.runTx(['bundles', 'meta'], 'readwrite', async (tx) => {
      const bundleStore = tx.objectStore('bundles');
      const metaStore = tx.objectStore('meta');
      await this.reqToPromise(bundleStore.clear());
      for (const b of projects) {
        await this.reqToPromise(bundleStore.put(structuredClone(b)));
      }
      await this.reqToPromise(metaStore.put(payload.settingsJson, 'app_settings'));
      await this.reqToPromise(metaStore.put('true', 'initial_seed_completed'));
      if (payload.activeProjectId) {
        await this.reqToPromise(metaStore.put(payload.activeProjectId, 'active_project_id'));
      }
    });
  }

  async createBackup(label: string, backupJson: string): Promise<BackupSnapshotMeta> {
    const parsed = JSON.parse(backupJson) as { projects?: ProjectBundle[] };
    const projects = parsed.projects ?? [];
    const nodeCount = projects.reduce((acc, p) => acc + p.nodes.length, 0);
    const subtaskCount = projects.reduce((acc, p) => acc + p.subtasks.length, 0);
    const createdAt = nowIso();
    const id = `bk-${Date.now()}`;
    const sizeBytes = new TextEncoder().encode(backupJson).length;
    const meta: BackupSnapshotMeta = {
      id,
      label: label.trim() || `Bản sao lưu ${createdAt.slice(0, 16).replace('T', ' ')}`,
      createdAt,
      projectCount: projects.length,
      nodeCount,
      subtaskCount,
      sizeBytes,
    };

    const record: StoredBackupRecord = { meta, json: backupJson };
    await this.runTx(['backups'], 'readwrite', (tx) =>
      this.reqToPromise(tx.objectStore('backups').put(record))
    );
    return meta;
  }

  async listBackups(): Promise<BackupSnapshotMeta[]> {
    const all = await this.runTx(['backups'], 'readonly', (tx) =>
      this.reqToPromise<StoredBackupRecord[]>(tx.objectStore('backups').getAll())
    );
    return all.map((r) => r.meta).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async loadBackupJson(backupId: string): Promise<string> {
    const rec = await this.runTx(['backups'], 'readonly', (tx) =>
      this.reqToPromise<StoredBackupRecord | undefined>(tx.objectStore('backups').get(backupId))
    );
    if (!rec) throw new Error(`Không tìm thấy bản sao lưu "${backupId}".`);
    return rec.json;
  }

  async deleteBackup(backupId: string): Promise<void> {
    await this.runTx(['backups'], 'readwrite', (tx) =>
      this.reqToPromise(tx.objectStore('backups').delete(backupId))
    );
  }

  async flush(): Promise<void> {
    // IndexedDB transactions commit atomically upon completion
  }
}
