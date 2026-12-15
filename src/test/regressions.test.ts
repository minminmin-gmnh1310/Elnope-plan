import { describe, expect, it } from 'vitest';
import { IndexedDbAdapter } from '@/features/persistence/indexedDbAdapter';
import { setPersistenceAdapterForTesting } from '@/features/persistence/persistenceService';
import { runAutoBackupIfDue } from '@/features/persistence/autoBackup';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';
import { DEFAULT_APP_SETTINGS } from '@/features/theme/themeConfig';

describe('Regression fixes from UI QA', () => {
  it('concurrent initializeWorkspace() (StrictMode double effect) seeds exactly ONE project', async () => {
    setPersistenceAdapterForTesting(
      new IndexedDbAdapter(`reg_seed_${Date.now()}_${Math.random()}`)
    );
    const store = useWorkspaceStore.getState();
    await Promise.all([store.initializeWorkspace(), store.initializeWorkspace()]);
    const projects = useWorkspaceStore.getState().projects;
    expect(projects).toHaveLength(1);
    expect(projects[0].totalSubtasks).toBe(135);
  });

  it('auto backup runs at most once per 24h and keeps only 7 automatic snapshots', async () => {
    const adapter = new IndexedDbAdapter(`reg_bk_${Date.now()}_${Math.random()}`);
    setPersistenceAdapterForTesting(adapter);
    await useWorkspaceStore.getState().initializeWorkspace();

    const settings = { ...DEFAULT_APP_SETTINGS, autoBackup: true };
    const base = Date.now();
    expect(await runAutoBackupIfDue(settings, null, new Date(base))).toBe(true);
    // Same day -> skipped
    expect(await runAutoBackupIfDue(settings, null, new Date(base + 3600_000))).toBe(false);

    // Manual backup must never be pruned
    await adapter.createBackup('Thủ công', JSON.stringify({ projects: [] }));

    for (let d = 1; d <= 9; d++) {
      // Different createdAt is produced by real clock; force due by advancing "now"
      await new Promise((r) => setTimeout(r, 2));
      await runAutoBackupIfDue(settings, null, new Date(base + d * 86_400_000 * 2));
    }
    const all = await adapter.listBackups();
    const autos = all.filter((b) => b.label.startsWith('[Tự động]'));
    expect(autos.length).toBeLessThanOrEqual(7);
    expect(all.some((b) => b.label === 'Thủ công')).toBe(true);

    // Disabled setting -> never runs
    expect(
      await runAutoBackupIfDue({ ...settings, autoBackup: false }, null)
    ).toBe(false);
  });
});
