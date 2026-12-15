import { z } from 'zod';
import type {
  AppSettings,
  BackupSnapshotMeta,
  ProjectBundle,
  WorkspaceBackupPayload,
} from '@/shared/types/domain';
import { DEFAULT_APP_SETTINGS } from '@/features/theme/themeConfig';
import seedAiMathRaw from '@/features/import-export/data/seed-ai-math-roadmap.json';
import {
  materializeImportedProject,
  validateRoadmapImportJson,
} from '@/features/import-export/importEngine';
import { upgradeBundle } from './bundleEngine';
import { nowIso } from '@/shared/utils/id';
import type { IPersistenceAdapter } from './persistenceTypes';
import { TauriSqliteAdapter } from './tauriSqliteAdapter';
import { IndexedDbAdapter } from './indexedDbAdapter';

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

let activeAdapter: IPersistenceAdapter | null = null;

export function getPersistenceAdapter(): IPersistenceAdapter {
  if (!activeAdapter) {
    activeAdapter = isTauriRuntime() ? new TauriSqliteAdapter() : new IndexedDbAdapter();
  }
  return activeAdapter;
}

export function setPersistenceAdapterForTesting(adapter: IPersistenceAdapter): void {
  activeAdapter = adapter;
}

const AppSettingsSchema = z.object({
  theme: z.enum(['ugreen-purple', 'dark-neutral', 'light-plum']).catch('ugreen-purple'),
  accentPreset: z
    .enum(['magenta-pink', 'violet-cyan', 'rose-amber', 'emerald-teal'])
    .catch('magenta-pink'),
  uiScale: z.number().min(85).max(120).catch(100),
  fontSize: z.number().min(12).max(18).catch(14),
  compactMode: z.boolean().catch(false),
  canvasGrid: z.boolean().catch(true),
  showMinimap: z.boolean().catch(true),
  edgeStyle: z.enum(['smoothstep', 'bezier', 'straight']).catch('smoothstep'),
  reduceMotion: z.boolean().catch(false),
  autoSave: z.boolean().catch(true),
  autoBackup: z.boolean().catch(true),
  language: z.enum(['vi', 'en']).catch('vi'),
  sidebarCollapsed: z.boolean().catch(false),
  inspectorWidth: z.number().min(320).max(680).catch(430),
});

export function parseSafeAppSettings(jsonStr: string | null): AppSettings {
  if (!jsonStr) return { ...DEFAULT_APP_SETTINGS };
  try {
    const raw = JSON.parse(jsonStr);
    return AppSettingsSchema.parse(raw);
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

/**
 * Bootstraps the workspace on startup.
 * Seeds "AI Mathematics — S & A Tier Roadmap" via the official import engine
 * ONLY on first launch (initialSeedCompleted === false).
 * If the user later deletes the seed project, it is NEVER recreated.
 */
export async function bootstrapWorkspace() {
  const adapter = getPersistenceAdapter();
  const boot = await adapter.getBootstrapState();
  const settings = parseSafeAppSettings(boot.settingsJson);

  if (!boot.initialSeedCompleted && boot.projects.length === 0) {
    const validation = validateRoadmapImportJson(JSON.stringify(seedAiMathRaw));
    if (!validation.ok) {
      throw new Error(
        `Seed roadmap validation failed: ${validation.issues.map((i) => i.message).join('; ')}`
      );
    }

    const seedBundle = materializeImportedProject(validation.payload);
    await adapter.saveProjectBundle(seedBundle);
    await adapter.setWorkspaceMeta('initial_seed_completed', 'true');
    await adapter.setWorkspaceMeta('active_project_id', seedBundle.project.id);

    const refreshedProjects = await adapter.listProjects();
    return {
      settings,
      projects: refreshedProjects,
      activeBundle: seedBundle,
      dbPath: boot.dbPath,
      backendName: adapter.backendName,
    };
  }

  if (!boot.initialSeedCompleted && boot.projects.length > 0) {
    await adapter.setWorkspaceMeta('initial_seed_completed', 'true');
  }

  const nonArchived = boot.projects.filter((p) => !p.isArchived && !p.isTemplate);
  const candidateId =
    boot.activeProjectId &&
    boot.projects.some((p) => p.id === boot.activeProjectId && !p.isArchived)
      ? boot.activeProjectId
      : (nonArchived[0]?.id ?? null);

  let activeBundle: ProjectBundle | null = null;
  if (candidateId) {
    try {
      activeBundle = await adapter.loadProject(candidateId, true);
    } catch {
      activeBundle = null;
    }
  }

  return {
    settings,
    projects: boot.projects,
    activeBundle,
    dbPath: boot.dbPath,
    backendName: adapter.backendName,
  };
}

const WorkspaceBackupValidator = z.object({
  backupVersion: z.literal('1.0'),
  appName: z.literal('Elnope Flow'),
  exportedAt: z.string(),
  settings: z.record(z.unknown()),
  activeProjectId: z.string().nullable().optional().default(null),
  projects: z.array(
    z.object({
      project: z
        .object({
          id: z.string().min(1),
          name: z.string().min(1),
          settings: z
            .object({
              folder: z.string().optional(),
              trash: z.object({ at: z.string(), wasArchived: z.boolean() }).optional(),
            })
            .passthrough()
            .default({}),
        })
        .passthrough(),
      nodes: z.array(z.object({ id: z.string().min(1), title: z.string() }).passthrough()),
      subtasks: z.array(
        z
          .object({ id: z.string().min(1), nodeId: z.string().min(1), title: z.string() })
          .passthrough()
      ),
      edges: z.array(
        z
          .object({
            id: z.string().min(1),
            sourceNodeId: z.string().min(1),
            targetNodeId: z.string().min(1),
          })
          .passthrough()
      ),
    })
  ),
});

export async function buildWorkspaceBackupPayload(
  settings: AppSettings,
  activeProjectId: string | null
): Promise<WorkspaceBackupPayload> {
  const adapter = getPersistenceAdapter();
  const projects = await adapter.exportAllBundles();
  return {
    backupVersion: '1.0',
    appName: 'Elnope Flow',
    exportedAt: nowIso(),
    settings,
    activeProjectId,
    projects,
  };
}

export async function createWorkspaceBackupSnapshot(
  label: string,
  settings: AppSettings,
  activeProjectId: string | null
): Promise<BackupSnapshotMeta> {
  const adapter = getPersistenceAdapter();
  const payload = await buildWorkspaceBackupPayload(settings, activeProjectId);
  const raw = JSON.stringify(payload, null, 2);
  return await adapter.createBackup(label, raw);
}

export function validateWorkspaceBackupJson(
  rawJson: string
): { ok: true; payload: WorkspaceBackupPayload } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return {
      ok: false,
      error: `Tệp sao lưu không phải JSON hợp lệ: ${err instanceof Error ? err.message : 'Parse error'}`,
    };
  }

  const check = WorkspaceBackupValidator.safeParse(parsed);
  if (!check.success) {
    return {
      ok: false,
      error: `Cấu trúc bản sao lưu không hợp lệ: ${check.error.issues[0]?.message ?? 'Schema mismatch'}`,
    };
  }

  const typed = check.data as unknown as WorkspaceBackupPayload;
  try {
    typed.projects = typed.projects.map(upgradeBundle);
    if (new Set(typed.projects.map((b) => b.project.id)).size !== typed.projects.length)
      throw Error('Trùng mã dự án.');
  } catch (e) {
    return { ok: false, error: String(e) };
  }
  return { ok: true, payload: typed };
}
