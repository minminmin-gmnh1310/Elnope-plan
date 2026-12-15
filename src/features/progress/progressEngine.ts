import type {
  DependencyEdgeRecord,
  DependencyMode,
  NodeStatus,
  PriorityDefinition,
  RoadmapNodeRecord,
  SubtaskRecord,
} from '@/shared/types/domain';
import {
  computeDependencyMap,
  evaluateEdge,
  taskCounts,
  type EdgeResult,
  type NodeDependencyInfo,
} from '@/features/dependencies/dependencyEngine';

export interface TierProgressMetric {
  code: string;
  label: string;
  description: string;
  colorToken: string;
  total: number;
  completed: number;
  remaining: number;
  /** Actual completion progress percentage (completed / total * 100) */
  completionPercent: number;
  /** Composition ratio percentage (totalInTier / totalAllSubtasks * 100) — distinct from completion! */
  compositionPercent: number;
}

export interface ComputedNodeProgress {
  nodeId: string;
  totalSubtasks: number;
  completedSubtasks: number;
  remainingSubtasks: number;
  /** True completion percentage (0..100) */
  percent: number;
  /** True when node has 0 subtasks and uses explicit manualCompleted rule */
  isManualRule: boolean;
  isCompleted: boolean;
  effectiveStatus: NodeStatus;
  dependency: NodeDependencyInfo;
  tiers: TierProgressMetric[];
}

export interface ComputedProjectProgress {
  edgeResults: Map<string, EdgeResult>;
  totalNodes: number;
  completedNodes: number;
  inProgressNodes: number;
  blockedNodes: number;
  readyNodes: number;
  onHoldNodes: number;
  totalSubtasks: number;
  completedSubtasks: number;
  remainingSubtasks: number;
  /**
   * STRICT RULE: totalCompletedSubtasks / totalProjectSubtasks * 100.
   * NEVER the average of node percentages!
   */
  percent: number;
  usesManualNodeFallback: boolean;
  tiers: TierProgressMetric[];
  nodeMetrics: Map<string, ComputedNodeProgress>;
}

/**
 * Determines whether a single node counts as raw-completed before hard-block override.
 */
export function isNodeRawCompleted(
  node: RoadmapNodeRecord,
  nodeSubtasks: SubtaskRecord[]
): boolean {
  if (nodeSubtasks.length === 0) {
    return node.manualCompleted || node.status === 'completed';
  }
  let completedCount = 0;
  for (const t of nodeSubtasks) {
    if (t.completed) completedCount++;
  }
  return completedCount === nodeSubtasks.length;
}

export function buildTierMetrics(
  subtasks: SubtaskRecord[],
  priorities: PriorityDefinition[]
): TierProgressMetric[] {
  const totalAll = subtasks.length;
  const counts = new Map<string, { total: number; completed: number }>();

  for (const p of priorities) {
    counts.set(p.code, { total: 0, completed: 0 });
  }

  for (const task of subtasks) {
    let bucket = counts.get(task.priority);
    if (!bucket) {
      bucket = { total: 0, completed: 0 };
      counts.set(task.priority, bucket);
    }
    bucket.total += 1;
    if (task.completed) bucket.completed += 1;
  }

  const orderedPriorities = [...priorities].sort((a, b) => a.order - b.order);
  const knownCodes = new Set(orderedPriorities.map((p) => p.code));

  for (const code of counts.keys()) {
    if (!knownCodes.has(code)) {
      orderedPriorities.push({
        code,
        label: `${code}-tier`,
        description: 'Tùy chỉnh',
        colorToken: 'var(--ef-tier-c)',
        order: 99,
      });
    }
  }

  return orderedPriorities.map((p) => {
    const bucket = counts.get(p.code) ?? { total: 0, completed: 0 };
    const completionPercent =
      bucket.total > 0 ? Math.round((bucket.completed / bucket.total) * 100) : 0;
    const compositionPercent = totalAll > 0 ? Math.round((bucket.total / totalAll) * 100) : 0;

    return {
      code: p.code,
      label: p.label,
      description: p.description,
      colorToken: p.colorToken,
      total: bucket.total,
      completed: bucket.completed,
      remaining: bucket.total - bucket.completed,
      completionPercent,
      compositionPercent,
    };
  });
}

/**
 * Computes all node and project progress metrics in a single O(N + S + E) pass.
 */
export function computeProjectProgress(
  nodes: RoadmapNodeRecord[],
  subtasks: SubtaskRecord[],
  edges: DependencyEdgeRecord[],
  priorities: PriorityDefinition[],
  dependencyMode: DependencyMode
): ComputedProjectProgress {
  const subtasksByNode = new Map<string, SubtaskRecord[]>();
  for (const n of nodes) {
    subtasksByNode.set(n.id, []);
  }

  let projectTotalSubtasks = 0;
  let projectCompletedSubtasks = 0;

  for (const s of subtasks) {
    const list = subtasksByNode.get(s.nodeId);
    if (list) {
      list.push(s);
      projectTotalSubtasks += 1;
      if (s.completed) projectCompletedSubtasks += 1;
    }
  }

  const rawCompletedIds = new Set<string>();
  const counts = new Map<string, ReturnType<typeof taskCounts>>();
  for (const n of nodes) {
    const tasks = subtasksByNode.get(n.id)!;
    counts.set(n.id, taskCounts(tasks));
    if (n.status !== 'on_hold' && isNodeRawCompleted(n, tasks)) rawCompletedIds.add(n.id);
  }
  const edgeResults = new Map<string, EdgeResult>();
  for (const e of edges) {
    const source = counts.get(e.sourceNodeId);
    if (source)
      edgeResults.set(
        e.id,
        evaluateEdge(e, source, rawCompletedIds.has(e.sourceNodeId), dependencyMode)
      );
  }
  const depMap = computeDependencyMap(
    nodes,
    edges,
    rawCompletedIds,
    dependencyMode,
    edgeResults
  );

  const nodeMetrics = new Map<string, ComputedNodeProgress>();
  let completedNodes = 0;
  let inProgressNodes = 0;
  let blockedNodes = 0;
  let readyNodes = 0;
  let onHoldNodes = 0;

  for (const n of nodes) {
    const list = subtasksByNode.get(n.id) ?? [];
    const total = list.length;
    let completed = 0;
    for (const s of list) {
      if (s.completed) completed += 1;
    }

    const isManualRule = total === 0;
    const isEffectivelyCompleted =
      rawCompletedIds.has(n.id) && !depMap.get(n.id)!.isHardBlocked;
    const percent = isManualRule
      ? isEffectivelyCompleted
        ? 100
        : 0
      : Math.round((completed / total) * 100);

    const dep = depMap.get(n.id)!;

    let effectiveStatus: NodeStatus;
    if (n.status === 'on_hold') {
      effectiveStatus = 'on_hold';
      onHoldNodes += 1;
    } else if (isEffectivelyCompleted) {
      effectiveStatus = 'completed';
      completedNodes += 1;
    } else if (completed > 0 || n.status === 'in_progress') {
      effectiveStatus = 'in_progress';
      inProgressNodes += 1;
    } else {
      effectiveStatus = dep.isHardBlocked ? 'blocked' : 'not_started';
    }

    if (dep.isHardBlocked) blockedNodes++;
    if (dep.isReadyToStart) {
      readyNodes += 1;
    }

    nodeMetrics.set(n.id, {
      nodeId: n.id,
      totalSubtasks: total,
      completedSubtasks: completed,
      remainingSubtasks: total - completed,
      percent,
      isManualRule,
      isCompleted: isEffectivelyCompleted,
      effectiveStatus,
      dependency: dep,
      tiers: buildTierMetrics(list, priorities),
    });
  }

  const usesManualNodeFallback = projectTotalSubtasks === 0 && nodes.length > 0;
  const projectPercent =
    projectTotalSubtasks > 0
      ? Math.round((projectCompletedSubtasks / projectTotalSubtasks) * 100)
      : usesManualNodeFallback
        ? Math.round((completedNodes / nodes.length) * 100)
        : 0;

  return {
    edgeResults,
    totalNodes: nodes.length,
    completedNodes,
    inProgressNodes,
    blockedNodes,
    readyNodes,
    onHoldNodes,
    totalSubtasks: projectTotalSubtasks,
    completedSubtasks: projectCompletedSubtasks,
    remainingSubtasks: projectTotalSubtasks - projectCompletedSubtasks,
    percent: projectPercent,
    usesManualNodeFallback,
    tiers: buildTierMetrics(subtasks, priorities),
    nodeMetrics,
  };
}
