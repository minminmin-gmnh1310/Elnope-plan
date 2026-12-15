import { describe, expect, it, beforeEach } from 'vitest';
import seedAiMathRaw from '@/features/import-export/data/seed-ai-math-roadmap.json';
import {
  materializeImportedProject,
  parseClipboardTasksText,
  parseStructuredMarkdownToImport,
  validateRoadmapImportJson,
} from '@/features/import-export/importEngine';
import {
  exportProjectToMarkdown,
  exportProjectToSchemaJson,
  exportProjectGraphToSvg,
} from '@/features/import-export/exportEngine';
import {
  computeDependencyMap,
  validateEdgeAddition,
  validateFullGraphDAG,
} from '@/features/dependencies/dependencyEngine';
import { computeProjectProgress } from '@/features/progress/progressEngine';
import { DEFAULT_PRIORITIES } from '@/features/theme/themeConfig';
import { IndexedDbAdapter } from '@/features/persistence/indexedDbAdapter';
import {
  bootstrapWorkspace,
  buildWorkspaceBackupPayload,
  setPersistenceAdapterForTesting,
} from '@/features/persistence/persistenceService';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';

describe('Seed Project — AI Mathematics — S & A Tier Roadmap', () => {
  it('verifies exact 9 nodes, 135 subtasks, 74 S-tier, 61 A-tier, and 12 soft edges', () => {
    const res = validateRoadmapImportJson(JSON.stringify(seedAiMathRaw));
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.preview.projectName).toBe('AI Mathematics — S & A Tier Roadmap');
    expect(res.preview.dependencyMode).toBe('soft');
    expect(res.preview.nodeCount).toBe(9);
    expect(res.preview.subtaskCount).toBe(135);
    expect(res.preview.tierBreakdown['S']).toBe(74);
    expect(res.preview.tierBreakdown['A']).toBe(61);
    expect(res.preview.edgeCount).toBe(12);

    // Per-node subtask count verification matching Section 14
    const expectedCounts = [14, 12, 21, 13, 12, 17, 15, 16, 15];
    expect(res.payload.nodes.map((n) => n.subtasks.length)).toEqual(expectedCounts);

    // All 135 subtasks default to incomplete
    const allIncomplete = res.payload.nodes.every((n) =>
      n.subtasks.every((s) => s.completed === false)
    );
    expect(allIncomplete).toBe(true);
  });

  it('seeds only on first workspace initialization and never recreates after user deletion', async () => {
    const adapter = new IndexedDbAdapter(`test_seed_${Date.now()}`);
    setPersistenceAdapterForTesting(adapter);

    const firstBoot = await bootstrapWorkspace();
    expect(firstBoot.projects).toHaveLength(1);
    expect(firstBoot.activeBundle?.project.name).toBe(
      'AI Mathematics — S & A Tier Roadmap'
    );
    expect(firstBoot.activeBundle?.subtasks).toHaveLength(135);

    // User deletes the seed project
    const seedId = firstBoot.projects[0].id;
    await adapter.deleteProject(seedId);

    // Second restart must NOT recreate the deleted seed project!
    const secondBoot = await bootstrapWorkspace();
    expect(secondBoot.projects).toHaveLength(0);
    expect(secondBoot.activeBundle).toBeNull();
    await adapter.close();
  });
});

describe('Dependency Engine (DAG)', () => {
  const nodes = [
    { id: 'A', title: 'Node A' },
    { id: 'B', title: 'Node B' },
    { id: 'C', title: 'Node C' },
  ];

  it('prevents self-loops, duplicate edges, missing nodes, and multi-hop circular dependencies', () => {
    const edges = [
      { id: 'e1', sourceNodeId: 'A', targetNodeId: 'B' },
      { id: 'e2', sourceNodeId: 'B', targetNodeId: 'C' },
    ];

    expect(validateEdgeAddition(nodes, edges, 'A', 'A').reason).toBe('self_loop');
    expect(validateEdgeAddition(nodes, edges, 'A', 'B').reason).toBe('duplicate');
    expect(validateEdgeAddition(nodes, edges, 'A', 'Z').reason).toBe('missing_node');

    const cycleCheck = validateEdgeAddition(nodes, edges, 'C', 'A');
    expect(cycleCheck.valid).toBe(false);
    expect(cycleCheck.reason).toBe('cycle');
    expect(cycleCheck.messageVi).toContain('Node C → Node A → Node B → Node C');

    // Valid convergence edge A -> C (diamond / parallel branch) is allowed!
    expect(validateEdgeAddition(nodes, edges, 'A', 'C').valid).toBe(true);
    expect(validateFullGraphDAG(nodes, edges).valid).toBe(true);
  });
});

describe('Progress Engine', () => {
  it('computes project progress strictly by total subtasks, NEVER averaging node percentages', () => {
    const now = new Date().toISOString();
    const nodes = [
      {
        id: 'n1',
        projectId: 'p1',
        title: 'Small Node (1/1 = 100%)',
        description: '',
        icon: 'BookOpen',
        color: 'blue' as const,
        status: 'not_started' as const,
        manualCompleted: false,
        position: { x: 0, y: 0 },
        referencesText: '',
        references: [],
        notes: '',
        deadline: null,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'n2',
        projectId: 'p1',
        title: 'Big Node (0/9 = 0%)',
        description: '',
        icon: 'Cpu',
        color: 'pink' as const,
        status: 'not_started' as const,
        manualCompleted: false,
        position: { x: 0, y: 200 },
        referencesText: '',
        references: [],
        notes: '',
        deadline: null,
        sortOrder: 1,
        createdAt: now,
        updatedAt: now,
      },
    ];

    const subtasks = [
      {
        id: 's0',
        projectId: 'p1',
        nodeId: 'n1',
        title: 'Done task',
        description: '',
        completed: true,
        status: 'done' as const,
        priority: 'S',
        notes: '',
        referenceUrl: '',
        deadline: null,
        estimatedMinutes: null,
        sortOrder: 0,
        completedAt: now,
        createdAt: now,
        updatedAt: now,
      },
      ...Array.from({ length: 9 }, (_, i) => ({
        id: `s_${i + 1}`,
        projectId: 'p1',
        nodeId: 'n2',
        title: `Pending ${i + 1}`,
        description: '',
        completed: false,
        status: 'todo' as const,
        priority: 'A',
        notes: '',
        referenceUrl: '',
        deadline: null,
        estimatedMinutes: null,
        sortOrder: i,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
      })),
    ];

    const progress = computeProjectProgress(
      nodes,
      subtasks,
      [],
      DEFAULT_PRIORITIES,
      'soft'
    );

    // 1/10 = 10%, NOT (100% + 0%)/2 = 50%!
    expect(progress.nodeMetrics.get('n1')?.percent).toBe(100);
    expect(progress.nodeMetrics.get('n2')?.percent).toBe(0);
    expect(progress.percent).toBe(10);

    // Distinct completion % vs composition % per priority tier
    const sTier = progress.tiers.find((t) => t.code === 'S')!;
    const aTier = progress.tiers.find((t) => t.code === 'A')!;
    expect(sTier.completionPercent).toBe(100);
    expect(sTier.compositionPercent).toBe(10);
    expect(aTier.completionPercent).toBe(0);
    expect(aTier.compositionPercent).toBe(90);
  });

  it('handles 0-subtask nodes via explicit manualCompleted rule and hard-dependency blocking', () => {
    const now = new Date().toISOString();
    const n1 = {
      id: 'n1',
      projectId: 'p1',
      title: 'Prereq',
      description: '',
      icon: 'BookOpen',
      color: 'blue' as const,
      status: 'not_started' as const,
      manualCompleted: false,
      position: { x: 0, y: 0 },
      referencesText: '',
      references: [],
      notes: '',
      deadline: null,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    };
    const n2 = { ...n1, id: 'n2', title: 'Dependent', manualCompleted: true };
    const edges = [
      {
        id: 'e1',
        projectId: 'p1',
        sourceNodeId: 'n1',
        targetNodeId: 'n2',
        label: '',
        createdAt: now,
      },
    ];

    const hard = computeProjectProgress([n1, n2], [], edges, DEFAULT_PRIORITIES, 'hard');
    expect(hard.nodeMetrics.get('n2')?.effectiveStatus).toBe('blocked');
    expect(hard.nodeMetrics.get('n2')?.isCompleted).toBe(false);

    const unlocked = computeProjectProgress(
      [{ ...n1, manualCompleted: true }, n2],
      [],
      edges,
      DEFAULT_PRIORITIES,
      'hard'
    );
    expect(unlocked.nodeMetrics.get('n2')?.effectiveStatus).toBe('completed');
    expect(unlocked.percent).toBe(100);
  });
});

describe('AI Import Validation, Export Roundtrip & Workspace Store Undo/Redo', () => {
  beforeEach(() => {
    setPersistenceAdapterForTesting(
      new IndexedDbAdapter(`test_ws_${Date.now()}_${Math.random()}`)
    );
  });

  it('rejects invalid schemaVersion, duplicate IDs, invalid priority, missing refs, and circular edges', () => {
    const badJson = JSON.stringify({
      schemaVersion: '9.9',
      project: { name: 'Bad' },
      nodes: [
        {
          id: 'dup',
          title: 'Node 1',
          subtasks: [{ title: 'T1', priority: 'Z_INVALID' }],
        },
        { id: 'dup', title: 'Node 2', subtasks: [] },
      ],
      edges: [{ source: 'dup', target: 'ghost' }],
    });

    const check = validateRoadmapImportJson(badJson);
    expect(check.ok).toBe(false);
    if (!check.ok) {
      const joined = check.issues.map((i) => `${i.path}: ${i.message}`).join('\n');
      expect(joined).toContain('schemaVersion');
      expect(joined).toContain('Trùng lặp ID node');
      expect(joined).toContain('Z_INVALID');
      expect(joined).toContain('ghost');
    }
  });

  it('auto-layouts nodes without positions and round-trips JSON, Markdown & SVG losslessly', () => {
    const noPosJson = JSON.stringify({
      schemaVersion: '1.0',
      project: { name: 'Auto Layout Project' },
      nodes: [
        { id: 'a', title: 'Foundation', subtasks: [{ title: 'Step 1', priority: 'S' }] },
        { id: 'b', title: 'Advanced', subtasks: [{ title: 'Step 2', priority: 'A' }] },
      ],
      edges: [{ source: 'a', target: 'b' }],
    });

    const validated = validateRoadmapImportJson(noPosJson);
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    expect(validated.preview.autoLayoutApplied).toBe(true);

    const bundle = materializeImportedProject(validated.payload);
    expect(bundle.nodes[0].position.y).toBeLessThan(bundle.nodes[1].position.y);

    // JSON Export -> Re-import lossless roundtrip
    const exportedJson = exportProjectToSchemaJson(bundle);
    const reimported = validateRoadmapImportJson(exportedJson);
    expect(reimported.ok).toBe(true);
    if (reimported.ok) {
      expect(reimported.preview.nodeCount).toBe(2);
      expect(reimported.preview.subtaskCount).toBe(2);
      expect(reimported.preview.edgeCount).toBe(1);
    }

    // Markdown Export -> Re-import roundtrip
    const md = exportProjectToMarkdown(bundle);
    const mdParsed = parseStructuredMarkdownToImport(md);
    expect(mdParsed.ok).toBe(true);
    if (mdParsed.ok) {
      expect(mdParsed.preview.nodeCount).toBe(2);
      expect(mdParsed.preview.subtaskCount).toBe(2);
      expect(mdParsed.preview.edgeCount).toBe(1);
    }

    // SVG export check
    const svg = exportProjectGraphToSvg(bundle);
    expect(svg).toContain('<svg');
    expect(svg).toContain('Auto Layout Project');

    // Clipboard multi-line task parser
    const tasks = parseClipboardTasksText('- [S] Task One\n- [x] [B] Task Two');
    expect(tasks).toEqual([
      { title: 'Task One', priority: 'S', completed: false },
      { title: 'Task Two', priority: 'B', completed: true },
    ]);
  });

  it('supports full Workspace Store CRUD, Undo/Redo, Hard block guard, and Backup/Restore', async () => {
    const store = useWorkspaceStore.getState();
    await store.initializeWorkspace();

    // Seed project loaded automatically
    expect(useWorkspaceStore.getState().nodeIds).toHaveLength(9);
    expect(useWorkspaceStore.getState().projectProgress.totalSubtasks).toBe(135);

    // Toggle a subtask -> progress updates, then Undo & Redo
    const firstNodeId = useWorkspaceStore.getState().nodeIds[0];
    const firstSubId =
      useWorkspaceStore.getState().subtasksByNodeId[firstNodeId][0].id;

    store.toggleSubtask(firstNodeId, firstSubId);
    expect(useWorkspaceStore.getState().projectProgress.completedSubtasks).toBe(1);

    store.undo();
    expect(useWorkspaceStore.getState().projectProgress.completedSubtasks).toBe(0);

    store.redo();
    expect(useWorkspaceStore.getState().projectProgress.completedSubtasks).toBe(1);

    // Create a second project, test backup & restore
    const p2Id = await store.createProject({
      name: 'Rust Systems Mastery',
      dependencyMode: 'hard',
    });
    expect(useWorkspaceStore.getState().activeProject?.id).toBe(p2Id);

    const n1 = useWorkspaceStore.getState().nodeIds[0];
    const n2 = store.createNode({ title: 'Async Runtime' })!;
    expect(store.addDependencyEdge(n1, n2).ok).toBe(true);
    // Cycle n2 -> n1 rejected!
    expect(store.addDependencyEdge(n2, n1).ok).toBe(false);

    // Hard dependency prevents completing n2 before n1!
    const hardAttempt = store.updateNode(n2, { manualCompleted: true });
    expect(hardAttempt.ok).toBe(false);

    await useWorkspaceStore.getState().flushPendingWrites();

    const backupPayload = await buildWorkspaceBackupPayload(
      (await import('@/features/settings/useSettingsStore')).useSettingsStore.getState().settings,
      p2Id
    );
    const backupJson = JSON.stringify(backupPayload);

    await store.deleteProject(p2Id);
    expect(useWorkspaceStore.getState().projects).toHaveLength(1);

    const restored = await store.restoreWorkspaceFromJson(backupJson);
    expect(restored.ok).toBe(true);
    expect(useWorkspaceStore.getState().projects).toHaveLength(2);

    // Also verify computeDependencyMap sanity
    const depMap = computeDependencyMap([], [], new Set(), 'soft');
    expect(depMap.size).toBe(0);
  });
});
