import type { AppSettings } from '@/shared/types/domain';
import {
  createWorkspaceBackupSnapshot,
  getPersistenceAdapter,
} from './persistenceService';

export const AUTO_BACKUP_PREFIX = '[Tự động]';
const AUTO_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const AUTO_BACKUP_KEEP = 7;

/**
 * Creates at most one automatic snapshot per 24h on startup and prunes old
 * automatic snapshots (manual snapshots are never pruned). Fully local.
 */
export async function runAutoBackupIfDue(
  settings: AppSettings,
  activeProjectId: string | null,
  now: Date = new Date()
): Promise<boolean> {
  if (!settings.autoBackup) return false;
  const adapter = getPersistenceAdapter();
  const existing = await adapter.listBackups();
  const autos = existing
    .filter((b) => b.label.startsWith(AUTO_BACKUP_PREFIX))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const latest = autos[0];
  if (
    latest &&
    now.getTime() - new Date(latest.createdAt).getTime() < AUTO_BACKUP_INTERVAL_MS
  ) {
    return false;
  }

  const stamp = now.toISOString().slice(0, 16).replace('T', ' ');
  await createWorkspaceBackupSnapshot(
    `${AUTO_BACKUP_PREFIX} ${stamp}`,
    settings,
    activeProjectId
  );

  const refreshed = (await adapter.listBackups())
    .filter((b) => b.label.startsWith(AUTO_BACKUP_PREFIX))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const old of refreshed.slice(AUTO_BACKUP_KEEP)) {
    await adapter.deleteBackup(old.id);
  }
  return true;
}
