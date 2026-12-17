import { it, expect, beforeEach } from 'vitest';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';
import { IndexedDbAdapter } from '@/features/persistence/indexedDbAdapter';
import { setPersistenceAdapterForTesting } from '@/features/persistence/persistenceService';
import { exportProjectToMarkdown } from '@/features/import-export/exportEngine';
import { generateAiEditMarkdownPrompt } from '@/features/import-export/promptGenerator';
import {
  applyPlanDiff,
  computePlanDiff,
  parseEditableMarkdown as parse,
} from '@/features/import-export/markdownSyncEngine';
import type { ProjectBundle } from '@/shared/types/domain';
const state = useWorkspaceStore.getState;
let b: ProjectBundle;
beforeEach(async () => {
  setPersistenceAdapterForTesting(new IndexedDbAdapter('md' + Math.random()));
  await state().initializeWorkspace();
  await state().createProject({ name: 'Test' });
  state().applyMarkdownSyncDiff(
    computePlanDiff(
      state().exportActiveBundle()!,
      parse(
        '## Alpha\n- [x] [S] One <!-- required -->\n## Beta\n- Two\n## Dependencies\n- Alpha → Beta <!-- ef: soft threshold 50 -->'
      )
    )
  );
  await state().flushPendingWrites();
  b = state().exportActiveBundle()!;
});
const md = () => exportProjectToMarkdown(b, { includeAnchors: true });
it('renames by anchor and preserves local fields', () => {
  expect(computePlanDiff(b, parse(md())).updated).toHaveLength(0);
  const snap = state();
  const node = snap.nodesById[b.nodes[0].id];
  const task = snap.subtasksByNodeId[node.id][0];
  const local = { ...node, deadline: '2030-01-01', color: 'blue' as const };
  const sub = { ...task, estimatedMinutes: 50, deadline: '2030-01-01' };
  b.nodes[0] = local;
  b.subtasks[0] = sub;
  const diff = computePlanDiff(
    b,
    parse(md().replaceAll('Alpha', 'New').replace('One', 'First'))
  );
  const after = applyPlanDiff(snap, b.project, diff);
  expect(after.nodesById[node.id]).toMatchObject({
    ...local,
    updatedAt: b.project.updatedAt,
    title: 'New',
  });
  expect(after.subtasksByNodeId[node.id][0]).toMatchObject({
    ...sub,
    updatedAt: b.project.updatedAt,
    title: 'First',
  });
  expect(diff.removed).toHaveLength(0);
});
it('protects completed tasks unless explicitly disabled', () => {
  const raw = parse(md().replace('[x]', '[ ]'));
  expect(computePlanDiff(b, raw).updated).toHaveLength(0);
  expect(
    computePlanDiff(b, raw, { mode: 'sync', preserveLocalProgress: false }).updated[0].value
  ).toMatchObject({ completed: false, completedAt: null });
});
it('appends without deleting any original record', () => {
  const d = computePlanDiff(b, parse('##  ALPHA\n- One\n- Three'), { mode: 'append' });
  expect(d.removed).toHaveLength(0);
  expect(d.added).toHaveLength(1);
  const after = applyPlanDiff(state(), b.project, d);
  expect(after.edges).toEqual(b.edges);
  expect(after.nodeIds).toHaveLength(2);
  expect(Object.values(after.subtasksByNodeId).flat()).toHaveLength(3);
});
it('rejects invalid dependencies including cycles created only by merging', () => {
  const prefix = '## Alpha\n## Beta\n## Dependencies\n';
  for (const tail of ['- Alpha → Alpha', '- Alpha → Unknown', '- Alpha → Beta\n- Alpha → Beta'])
    expect(() => parse(prefix + tail)).toThrow();
  expect(() => parse(prefix + '- Alpha → Beta\n- Beta → Alpha')).toThrow(/vòng lặp.*Alpha/);
  const d = computePlanDiff(b, parse(prefix + '- Beta → Alpha'), { mode: 'append' });
  expect(() => applyPlanDiff(state(), b.project, d)).toThrow(/vòng lặp.*Beta/);
});
it('reads plain exports, nested headings, links, fences and either tag order', () => {
  expect(parse(exportProjectToMarkdown(b)).nodes[0].anchorId).toBeUndefined();
  const doc = parse(
    [
      '~~~markdown',
      '## Alpha',
      '### Chủ đề',
      '- [S] [x] One',
      '- Two',
      'References: Book, [Web](https://example.org)',
      '~~~',
    ]
      .join('\n')
      .replaceAll('~~~', '```')
  );
  expect(doc.nodes[0]).toMatchObject({
    notes: '### Chủ đề',
    referencesText: 'Book',
    references: [{ url: 'https://example.org' }],
    subtasks: [{ priority: 'S', completed: true }, { priority: 'A' }],
  });
});
it('applies once, supports selection and undoes the entire change', async () => {
  const d = computePlanDiff(b, parse('## Gamma\n- Three\n## Delta'));
  expect(d.warnings.length).toBeGreaterThan(0);
  const count = state().past.length;
  state().applyMarkdownSyncDiff(d, new Set(d.added.map((c) => c.key)));
  expect(state().nodeIds.length).toBe(4);
  expect(state().past).toHaveLength(count + 1);
  state().undo();
  expect(state().exportActiveBundle()!.nodes).toEqual(b.nodes);
  expect(state().exportActiveBundle()!.subtasks).toEqual(b.subtasks);
  expect(state().edges).toEqual(b.edges);
  await state().flushPendingWrites();
});
it('includes named sources and anchors in the edit prompt', () => {
  const text = generateAiEditMarkdownPrompt({
    bundle: b,
    instruction: 'Edit',
    mode: 'sync',
    extraSources: [{ name: 'abc.md', content: 'Notes' }],
  });
  for (const part of ['abc.md', 'Notes', b.nodes[0].id, b.subtasks[0].id])
    expect(text).toContain(part);
});
