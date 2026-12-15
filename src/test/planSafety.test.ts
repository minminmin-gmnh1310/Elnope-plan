import { it, expect, vi } from 'vitest';
import { IndexedDbAdapter } from '@/features/persistence/indexedDbAdapter';
import { setPersistenceAdapterForTesting } from '@/features/persistence/persistenceService';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';
import { organizePlan } from '@/features/projects/planEngine';
const state = useWorkspaceStore.getState;
it('retains edits on save failure, blocks navigation and close, then persists after retry', async () => {
  const db = new IndexedDbAdapter('safety' + Math.random());
  setPersistenceAdapterForTesting(db);
  await state().initializeWorkspace();
  const a = await state().createProject({ name: 'A' });
  const b = await state().createProject({ name: 'B' });
  const save = vi.spyOn(db, 'saveProjectBundle').mockRejectedValueOnce(new Error('disk full'));
  const node = state().createNode({ title: 'Unsaved' });
  expect(await state().switchProject(a)).toBe(false);
  expect(state().saveStatus).toBe('error');
  expect(state().activeProject?.id).toBe(b);
  expect(await state().createProject({ name: 'C' })).toBe('');
  const exit = vi.fn();
  expect(await state().closeWorkspace(exit)).toBe(false);
  expect(exit).not.toHaveBeenCalled();
  expect(state().nodeIds).toContain(node);
  await state().saveNow();
  expect(save).toHaveBeenCalledTimes(2);
  expect(await Promise.all([state().switchProject(a), state().switchProject(b)])).toEqual([
    true,
    false,
  ]);
  expect(state().nodeIds).not.toContain(node);
  await state().switchProject(b);
  expect(state().nodeIds).toContain(node);
  await state().toggleFavoriteProject(b);
  await state().organizeProject(b, { folder: ' Học ' });
  const archived = { ...state().activeProject!, isArchived: true };
  expect(organizePlan(organizePlan(archived, 'trash', '1'), 'restore', '2').isArchived).toBe(
    true
  );
  await state().organizeProject(b, 'trash');
  expect(await state().switchProject(b)).toBe(false);
  await state().initializeWorkspace();
  expect(state().activeProject?.id).not.toBe(b);
  await state().organizeProject(b, 'restore');
  await state().switchProject(b);
  expect(state().activeProject).toMatchObject({
    isFavorite: true,
    isArchived: false,
    settings: { folder: 'Học' },
  });
  expect(state().nodeIds).toContain(node);
});
