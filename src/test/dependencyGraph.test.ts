import { describe, it, expect } from 'vitest';
import seed from '@/features/import-export/data/seed-ai-math-roadmap.json';
import {
  materializeImportedProject,
  validateRoadmapImportJson,
  parseStructuredMarkdownToImport,
} from '@/features/import-export/importEngine';
import {
  exportProjectToSchemaJson,
  exportProjectToMarkdown,
} from '@/features/import-export/exportEngine';
import {
  simplifiedEdges,
  focusDependencies,
  validateBundle,
  validateEdgeAddition,
} from '@/features/dependencies/dependencyEngine';
import { computeProjectProgress } from '@/features/progress/progressEngine';
import { routeGraph, crosses } from '@/features/graph/routingEngine';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';
import { IndexedDbAdapter } from '@/features/persistence/indexedDbAdapter';
import { upgradeBundle } from '@/features/persistence/bundleEngine';
import {
  setPersistenceAdapterForTesting,
  validateWorkspaceBackupJson,
} from '@/features/persistence/persistenceService';
import type { ProjectBundle } from '@/shared/types/domain';

function sample() {
  const res = validateRoadmapImportJson(JSON.stringify(seed));
  if (!res.ok) throw Error('seed');
  const bundle = materializeImportedProject(res.payload);
  const tasks = bundle.subtasks.filter((t) => t.nodeId === bundle.nodes[0].id);
  const skipped = tasks.find((t) => t.priority !== 'S')!;
  tasks.forEach((t) => {
    t.completed = t !== skipped;
    t.status = t.completed ? 'done' : 'todo';
  });
  return bundle;
}
function metrics(b: ProjectBundle) {
  return computeProjectProgress(
    b.nodes,
    b.subtasks,
    b.edges,
    b.project.priorities,
    b.project.dependencyMode
  );
}
const state = useWorkspaceStore.getState;
describe('Dependency rules and availability', () => {
  it('keeps progress, S-tier and each outgoing edge independent', () => {
    const b = sample(),
      [a, c] = b.nodes;
    b.edges[4].requirement = 'all';
    const m = metrics(b);
    expect(m.nodeMetrics.get(a.id)).toMatchObject({
      completedSubtasks: 13,
      totalSubtasks: 14,
      percent: 93,
      isCompleted: false,
      effectiveStatus: 'in_progress',
    });
    expect(m.edgeResults.get(b.edges[0].id)?.detail).toContain('S-tier (4/4)');
    expect(m.edgeResults.get(b.edges[4].id)?.satisfied).toBe(false);
    expect(m.nodeMetrics.get(c.id)).toMatchObject({
      effectiveStatus: 'not_started',
      dependency: { isReadyToStart: true },
    });
    for (const e of b.edges.filter((e) => e.sourceNodeId === c.id))
      expect(m.edgeResults.get(e.id)?.satisfied).toBe(false);
    const mle = b.nodes[3],
      ml = b.nodes[5];
    b.subtasks
      .filter((t) => t.nodeId === c.id && t.priority === 'S')
      .forEach((t) => (t.completed = true));
    expect(metrics(b).nodeMetrics.get(mle.id)?.dependency).toMatchObject({
      isReadyToStart: false,
      hasSoftWarning: true,
      isHardBlocked: false,
      unmetPrerequisiteIds: [b.nodes[2].id],
    });
    expect(metrics(b).nodeMetrics.get(ml.id)?.dependency.unmetPrerequisiteIds).toHaveLength(3);
  });
  it('uses exact thresholds and falls back from missing S to required, all and explicit manual completion', () => {
    const b = sample(),
      e = b.edges[0],
      tasks = b.subtasks.slice(0, 14);
    const met = () => metrics(b).edgeResults.get(e.id)?.satisfied;
    e.requirement = 'threshold';
    e.threshold = 93;
    expect(met()).toBe(false);
    e.threshold = 92;
    expect(met()).toBe(true);
    e.requirement = 's-tier';
    e.threshold = null;
    tasks.forEach((t) => (t.priority = 'A'));
    expect(met()).toBe(false);
    const t = tasks.find((t) => t.completed)!;
    t.required = true;
    expect(met()).toBe(true);
    e.requirement = 'required';
    t.completed = false;
    expect(met()).toBe(false);
    b.subtasks = b.subtasks.slice(14);
    expect(met()).toBe(false);
    b.nodes[0].manualCompleted = true;
    expect(met()).toBe(true);
  });
  it('allows soft early progress, hard blocks the last task in all entry points and reacts to unchecking', async () => {
    const adapter = new IndexedDbAdapter('mixed-' + crypto.randomUUID());
    setPersistenceAdapterForTesting(adapter);
    await state().initializeWorkspace();
    const [a, b] = state().nodeIds,
      e = state().edges[0];
    const tasks = state().subtasksByNodeId[b].map((t) => t.id);
    expect(state().bulkSetSubtasksCompleted(b, tasks, true).ok).toBe(true);
    state().toggleSubtask(b, tasks[0]);
    state().updateDependencyEdge(e.id, { dependencyType: 'hard', requirement: 'required' });
    expect(state().nodeMetricsById[b]).toMatchObject({
      effectiveStatus: 'in_progress',
      dependency: { isHardBlocked: true },
    });
    expect(state().toggleSubtask(b, tasks[0]).ok).toBe(false);
    expect(state().bulkSetSubtasksCompleted(b, tasks, true).ok).toBe(false);
    state().updateSubtask(b, tasks[0], { status: 'done' });
    expect(state().nodeMetricsById[b].remainingSubtasks).toBe(1);
    const required = state().subtasksByNodeId[a][0];
    state().updateSubtask(a, required.id, { required: true });
    state().toggleSubtask(a, required.id);
    expect(state().nodeMetricsById[b].dependency.isHardBlocked).toBe(false);
    expect(state().toggleSubtask(b, tasks[0]).ok).toBe(true);
    state().toggleSubtask(a, required.id);
    expect(state().nodeMetricsById[b].isCompleted).toBe(false);
    state().undo();
    expect(state().nodeMetricsById[b].isCompleted).toBe(true);
    state().redo();
    expect(state().nodeMetricsById[b].dependency.hardMissingIds).toEqual([a]);
    await state().flushPendingWrites();
  });
});
describe('Graph projections and integrity', () => {
  it('hides only equivalent soft shortcuts and keeps direct prerequisites for availability and focus', () => {
    const b = sample(),
      edges = b.edges;
    expect(edges).toHaveLength(12);
    expect(simplifiedEdges(edges, 'soft')).toEqual(
      edges.filter((_, i) => ![4, 9, 10].includes(i))
    );
    expect(simplifiedEdges(edges, 'hard')).toHaveLength(12);
    const m = metrics(b);
    expect(focusDependencies(edges, b.nodes[5].id, 'direct', m.nodeMetrics).nodes.size).toBe(3);
    expect(focusDependencies(edges, b.nodes[8].id, 'ancestors', m.nodeMetrics).nodes.size).toBe(
      7
    );
    edges[4].dependencyType = 'hard';
    edges[9].requirement = 'all';
    edges[10].requirement = 'threshold';
    edges[10].threshold = 80;
    expect(simplifiedEdges(edges, 'soft')).toEqual(edges);
  });
  it('routes around stationary cards, keeps endpoints on different ports after drag and consumes ELK bends', () => {
    const { nodes, edges } = sample(),
      boxes = nodes.map((n) => ({ id: n.id, ...n.position, width: 286, height: 136 }));
    const original = structuredClone(edges);
    const first = routeGraph(boxes, edges);
    boxes[1].x -= 120;
    const moved = routeGraph(boxes, edges, undefined, first);
    for (const e of edges) {
      const { points } = moved.routes.get(e.id)!;
      for (const [i, p] of points.entries())
        if (i) {
          const prev = points[i - 1];
          expect(prev.x === p.x || prev.y === p.y).toBe(true);
          expect(boxes.some((b) => crosses(prev, p, b, 0))).toBe(false);
        }
      for (const view of [first, moved]) {
        expect(view.ports.get(e.sourceNodeId)?.some((p) => p.id === e.sourceHandle)).toBe(true);
        expect(view.ports.get(e.targetNodeId)?.some((p) => p.id === e.targetHandle)).toBe(true);
      }
    }
    const path = [
      { x: 180, y: 176 },
      { x: 180, y: 218 },
      { x: 128, y: 218 },
      { x: 128, y: 250 },
    ];
    const auto = routeGraph(boxes, [edges[0]], {
      boxes: new Map(boxes.map((b) => [b.id, b])),
      paths: new Map([[edges[0].id, path]]),
      horizontal: false,
    });
    expect(auto.routes.get(edges[0].id)?.points).toEqual(path);
    expect(edges).toEqual(original);
  });
  it('rejects reversed handles, cross-project, dangling, cycle, duplicate, and malformed backups', () => {
    const b = sample(),
      e = b.edges[0],
      a = e.sourceNodeId,
      c = e.targetNodeId;
    expect(
      validateEdgeAddition(b.nodes, [], a, c, { sourceHandle: 'in', targetHandle: 'out' }).valid
    ).toBe(false);
    for (const [s, t] of [
      [c, a],
      [a, c],
      [a, a],
      ['missing', c],
    ])
      expect(validateEdgeAddition(b.nodes, b.edges, s, t).valid).toBe(false);
    for (const patch of [
      { projectId: 'other' },
      { sourceHandle: 'in:' + e.id },
      { requirement: 'threshold', threshold: 101 },
    ]) {
      const bad = structuredClone(b);
      Object.assign(bad.edges[0], patch);
      expect(() => validateBundle(bad)).toThrow();
      expect(
        validateWorkspaceBackupJson(
          JSON.stringify({
            appName: 'Elnope Flow',
            backupVersion: '1.0',
            settings: {},
            exportedAt: 'now',
            projects: [bad],
          })
        ).ok
      ).toBe(false);
    }
    const raw = JSON.parse(exportProjectToSchemaJson(b));
    raw.edges[0].targetHandle = 'out:bad';
    expect(validateRoadmapImportJson(JSON.stringify(raw)).ok).toBe(false);
  });
  it('round-trips mixed rules and required tasks through JSON and Markdown', () => {
    const b = sample();
    Object.assign(b.edges[0], {
      dependencyType: 'hard',
      requirement: 'threshold',
      threshold: 84,
    });
    b.subtasks[0].required = true;
    for (const r of [
      validateRoadmapImportJson(exportProjectToSchemaJson(b)),
      parseStructuredMarkdownToImport(exportProjectToMarkdown(b)),
    ]) {
      if (!r.ok) throw Error(JSON.stringify(r.issues));
      const imported = materializeImportedProject(r.payload);
      expect(imported.edges[0]).toMatchObject({
        dependencyType: 'hard',
        requirement: 'threshold',
        threshold: 84,
      });
      expect(imported.subtasks[0].required).toBe(true);
      expect(imported.edges).toHaveLength(12);
      validateBundle(imported);
    }
  });
  it('migrates only original v1 sample edges, keeps all 135 tasks on restart and does not write projections', async () => {
    const b = sample();
    b.edges.forEach((e) => {
      delete e.sourceHandle;
      delete e.targetHandle;
      delete e.requirement;
    });
    const other = structuredClone(b);
    other.project.name = 'Custom';
    expect(upgradeBundle(other).edges.every((e) => e.requirement === 'all')).toBe(true);
    other.project.name = b.project.name;
    other.edges[0].createdAt = 'later';
    expect(upgradeBundle(other).edges[0].requirement).toBe('all');
    const name = 'restart-' + crypto.randomUUID(),
      adapter = new IndexedDbAdapter(name);
    await adapter.saveProjectBundle(b);
    const loaded = await adapter.loadProject(b.project.id, false);
    expect(simplifiedEdges(loaded.edges, 'soft')).toHaveLength(9);
    const reloaded = await new IndexedDbAdapter(name).loadProject(b.project.id, false);
    expect(reloaded).toEqual(loaded);
    expect(reloaded.edges).toHaveLength(12);
    expect(metrics(reloaded)).toMatchObject({ completedSubtasks: 13, totalSubtasks: 135 });
  });
});
