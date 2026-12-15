import type {
  DependencyEdgeRecord,
  DependencyMode,
  SubtaskRecord,
  ProjectBundle,
  RoadmapNodeRecord,
} from '@/shared/types/domain';

export interface EdgeValidationResult {
  valid: boolean;
  reason?: 'invalid_handle' | 'self_loop' | 'duplicate' | 'missing_node' | 'cycle';
  messageVi?: string;
  cyclePathIds?: string[];
}

export interface NodeDependencyInfo {
  nodeId: string;
  prerequisiteIds: string[];
  dependentIds: string[];
  unmetPrerequisiteIds: string[];
  hardMissingIds: string[];
  isReadyToStart: boolean;
  isHardBlocked: boolean;
  hasSoftWarning: boolean;
}

/**
 * Validates adding a directed prerequisite edge: sourceNodeId -> targetNodeId
 * (sourceNodeId must be completed before targetNodeId).
 */
export function validateEdgeAddition(
  nodes: (Pick<RoadmapNodeRecord, 'id' | 'title'> & { projectId?: string })[],
  edges: Pick<DependencyEdgeRecord, 'sourceNodeId' | 'targetNodeId'>[],
  sourceNodeId: string,
  targetNodeId: string,
  handles?: { sourceHandle: string | null; targetHandle: string | null }
): EdgeValidationResult {
  if (handles && !validConnectionHandles(edges, sourceNodeId, targetNodeId, handles)) {
    return { valid: false, reason: 'invalid_handle', messageVi: 'Điểm nối không hợp lệ.' };
  }
  if (
    nodes.find((n) => n.id === sourceNodeId)?.projectId !==
    nodes.find((n) => n.id === targetNodeId)?.projectId
  ) {
    return { valid: false, reason: 'missing_node', messageVi: 'Hai node phải cùng dự án.' };
  }
  if (sourceNodeId === targetNodeId) {
    return {
      valid: false,
      reason: 'self_loop',
      messageVi: 'Không thể kết nối một node với chính nó (self-loop).',
    };
  }

  const nodeMap = new Map(nodes.map((n) => [n.id, n.title]));
  if (!nodeMap.has(sourceNodeId) || !nodeMap.has(targetNodeId)) {
    return {
      valid: false,
      reason: 'missing_node',
      messageVi: 'Dependency tham chiếu tới node không tồn tại.',
    };
  }

  const isDuplicate = edges.some(
    (e) => e.sourceNodeId === sourceNodeId && e.targetNodeId === targetNodeId
  );
  if (isDuplicate) {
    return {
      valid: false,
      reason: 'duplicate',
      messageVi: 'Kết nối phụ thuộc này đã tồn tại.',
    };
  }

  // Adding source -> target creates a cycle iff source is already reachable from target!
  const adjacency = new Map<string, string[]>();
  for (const e of edges) {
    const list = adjacency.get(e.sourceNodeId);
    if (list) list.push(e.targetNodeId);
    else adjacency.set(e.sourceNodeId, [e.targetNodeId]);
  }

  const parentPointer = new Map<string, string | null>();
  const queue: string[] = [targetNodeId];
  parentPointer.set(targetNodeId, null);

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === sourceNodeId) {
      // Reconstruct exact cycle path: source -> target -> ... -> source
      const reversed: string[] = [];
      let cursor: string | null = sourceNodeId;
      while (cursor !== null) {
        reversed.push(cursor);
        cursor = parentPointer.get(cursor) ?? null;
      }
      const pathFromTargetToSource = reversed.reverse();
      const fullCycleIds = [sourceNodeId, ...pathFromTargetToSource];
      const readableCycle = fullCycleIds.map((id) => nodeMap.get(id) ?? id).join(' → ');
      return {
        valid: false,
        reason: 'cycle',
        cyclePathIds: fullCycleIds,
        messageVi: `Không thể tạo vòng lặp phụ thuộc (Circular Dependency): ${readableCycle}`,
      };
    }

    const neighbors = adjacency.get(current) ?? [];
    for (const next of neighbors) {
      if (!parentPointer.has(next)) {
        parentPointer.set(next, current);
        queue.push(next);
      }
    }
  }

  return { valid: true };
}

/**
 * Validates an entire graph (used during AI JSON import and project restore).
 */
export function validateFullGraphDAG(
  nodes: (Pick<RoadmapNodeRecord, 'id' | 'title'> & { projectId?: string })[],
  edges: (Pick<DependencyEdgeRecord, 'id' | 'sourceNodeId' | 'targetNodeId'> &
    Partial<DependencyEdgeRecord>)[]
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const nodeMap = new Map<string, string>();

  for (const node of nodes) {
    if (nodeMap.has(node.id)) {
      errors.push(`Trùng ID node: "${node.id}".`);
    }
    nodeMap.set(node.id, node.title);
  }

  const seenEdgeKeys = new Set<string>();
  const seenEdgeIds = new Set<string>();
  const projects = new Map(nodes.map((n) => [n.id, n.projectId]));
  const next = new Map<string, string[]>();
  const incoming = new Map(nodes.map((n) => [n.id, 0]));

  for (const edge of edges) {
    if (!validEdgeFields(edge)) errors.push('Điểm nối hoặc điều kiện không hợp lệ: ' + edge.id);
    if (seenEdgeIds.has(edge.id)) {
      errors.push(`Trùng ID edge: "${edge.id}".`);
    }
    seenEdgeIds.add(edge.id);

    if (!nodeMap.has(edge.sourceNodeId)) {
      errors.push(
        `Edge "${edge.id}" tham chiếu tới source node không tồn tại: "${edge.sourceNodeId}".`
      );
      continue;
    }
    if (!nodeMap.has(edge.targetNodeId)) {
      errors.push(
        `Edge "${edge.id}" tham chiếu tới target node không tồn tại: "${edge.targetNodeId}".`
      );
      continue;
    }
    const owner = projects.get(edge.sourceNodeId);
    if (
      owner !== projects.get(edge.targetNodeId) ||
      (edge.projectId !== undefined && owner !== undefined && edge.projectId !== owner)
    ) {
      errors.push('Kết nối khác dự án: ' + edge.id);
    }
    if (edge.sourceNodeId === edge.targetNodeId) {
      errors.push(
        `Edge "${edge.id}" tạo self-loop tại node "${nodeMap.get(edge.sourceNodeId)}".`
      );
      continue;
    }

    const pairKey = JSON.stringify([edge.sourceNodeId, edge.targetNodeId]);
    if (seenEdgeKeys.has(pairKey)) {
      errors.push(
        `Trùng lặp kết nối phụ thuộc: "${nodeMap.get(edge.sourceNodeId)} → ${nodeMap.get(edge.targetNodeId)}".`
      );
      continue;
    }
    seenEdgeKeys.add(pairKey);

    const out = next.get(edge.sourceNodeId) ?? [];
    out.push(edge.targetNodeId);
    next.set(edge.sourceNodeId, out);
    incoming.set(edge.targetNodeId, incoming.get(edge.targetNodeId)! + 1);
  }
  const ready = nodes.filter((n) => !incoming.get(n.id)).map((n) => n.id);
  for (const id of ready)
    for (const target of next.get(id) ?? []) {
      const count = incoming.get(target)! - 1;
      incoming.set(target, count);
      if (!count) ready.push(target);
    }
  if (!errors.length && ready.length !== nodes.length) {
    // Follow remaining incoming arcs backwards to recover an actual cycle.
    const parent = new Map<string, string>();
    for (const edge of edges)
      if (incoming.get(edge.sourceNodeId)) parent.set(edge.targetNodeId, edge.sourceNodeId);
    const path: string[] = [];
    let id = parent.keys().next().value!;
    const seen = new Set<string>();
    while (!seen.has(id)) {
      seen.add(id);
      path.push(id);
      id = parent.get(id)!;
    }
    const loop = [...path.slice(path.indexOf(id)), id]
      .reverse()
      .map((n) => nodeMap.get(n))
      .join(' → ');
    errors.push('Phát hiện vòng lặp phụ thuộc (cycle): ' + loop);
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

function validConnectionHandles(
  edges: (Pick<DependencyEdgeRecord, 'sourceNodeId' | 'targetNodeId'> &
    Partial<DependencyEdgeRecord>)[],
  source: string,
  target: string,
  h: { sourceHandle: string | null; targetHandle: string | null }
) {
  return (
    (h.sourceHandle === 'out' ||
      edges.some((e) => e.sourceNodeId === source && e.sourceHandle === h.sourceHandle)) &&
    (h.targetHandle === 'in' ||
      edges.some((e) => e.targetNodeId === target && e.targetHandle === h.targetHandle))
  );
}
export function edgeHandles(id: string) {
  return { sourceHandle: 'out:' + id, targetHandle: 'in:' + id };
}

export function validEdgeFields(e: Partial<DependencyEdgeRecord> & { id: string }) {
  const h = edgeHandles(e.id);
  return (
    !!e.id &&
    ((e.sourceHandle === undefined && e.targetHandle === undefined) ||
      (e.sourceHandle === h.sourceHandle && e.targetHandle === h.targetHandle)) &&
    (e.dependencyType == null || e.dependencyType === 'soft' || e.dependencyType === 'hard') &&
    (e.requirement === undefined ||
      ['all', 'required', 's-tier', 'threshold'].includes(e.requirement)) &&
    (e.requirement === 'threshold'
      ? typeof e.threshold === 'number' &&
        Number.isInteger(e.threshold) &&
        e.threshold >= 1 &&
        e.threshold <= 100
      : e.threshold == null)
  );
}

export function validateBundle(bundle: ProjectBundle) {
  const { project, nodes, edges, subtasks } = bundle;
  const ids = new Set(nodes.map((n) => n.id));
  if (
    ![...nodes, ...edges, ...subtasks].every((v) => v.projectId === project.id) ||
    subtasks.some(
      (t) => !ids.has(t.nodeId) || (t.required !== undefined && typeof t.required !== 'boolean')
    ) ||
    !['soft', 'hard'].includes(project.dependencyMode)
  )
    throw Error('Dữ liệu không thuộc cùng dự án hoặc không hợp lệ.');
  const result = validateFullGraphDAG(nodes, edges);
  if (!result.valid) throw Error(result.errors[0]);
}

export function edgeMode(e: DependencyEdgeRecord, mode: DependencyMode) {
  return e.dependencyType ?? mode;
}

export const ruleNames = {
  all: 'Tất cả nhiệm vụ',
  required: 'Nhiệm vụ bắt buộc',
  's-tier': 'S-tier',
  threshold: 'Ngưỡng hoàn thành',
};
export function taskCounts(tasks: SubtaskRecord[]) {
  const count = (list: SubtaskRecord[]) => ({
    total: list.length,
    done: list.filter((t) => t.completed).length,
  });
  return {
    all: count(tasks),
    required: count(tasks.filter((t) => t.required)),
    's-tier': count(tasks.filter((t) => t.priority === 'S')),
  };
}

export function evaluateEdge(
  e: DependencyEdgeRecord,
  counts: ReturnType<typeof taskCounts>,
  manual: boolean,
  mode: DependencyMode
) {
  const requirement = e.requirement ?? 'all';
  let group = requirement === 'threshold' ? ('all' as const) : requirement;
  if (group === 's-tier' && !counts[group].total) group = 'required';
  if (group === 'required' && !counts[group].total) group = 'all';
  const { done, total } = counts[group];
  const needed =
    requirement === 'threshold' ? Math.ceil((total * (e.threshold ?? 100)) / 100) : total;
  const satisfied = total > 0 ? done >= needed : manual;
  const rule =
    ruleNames[requirement] +
    (requirement === 'threshold'
      ? ' ' + e.threshold + '%'
      : group !== requirement
        ? ' → ' + ruleNames[group]
        : '');
  const detail =
    total === 0
      ? manual
        ? 'Đã hoàn thành thủ công'
        : 'Cần đánh dấu hoàn thành thủ công'
      : (satisfied ? 'Đã đạt' : 'Chưa đạt') +
        ' điều kiện tiên quyết ' +
        rule +
        ' (' +
        done +
        '/' +
        total +
        ').' +
        (satisfied ? '' : ' Còn thiếu ' + (needed - done) + ' nhiệm vụ.');
  return { satisfied, mode: edgeMode(e, mode), rule, detail };
}
export type EdgeResult = ReturnType<typeof evaluateEdge>;

export function computeDependencyMap(
  nodes: RoadmapNodeRecord[],
  edges: DependencyEdgeRecord[],
  completedNodeIds: ReadonlySet<string>,
  dependencyMode: DependencyMode,
  results?: ReadonlyMap<string, EdgeResult>
): Map<string, NodeDependencyInfo> {
  const result = new Map<string, NodeDependencyInfo>();
  for (const n of nodes)
    result.set(n.id, {
      nodeId: n.id,
      prerequisiteIds: [],
      dependentIds: [],
      unmetPrerequisiteIds: [],
      hardMissingIds: [],
      isReadyToStart: false,
      isHardBlocked: false,
      hasSoftWarning: false,
    });
  for (const e of edges) {
    const source = result.get(e.sourceNodeId),
      target = result.get(e.targetNodeId);
    if (!source || !target) continue;
    source.dependentIds.push(e.targetNodeId);
    target.prerequisiteIds.push(e.sourceNodeId);
    if (results?.get(e.id)?.satisfied ?? completedNodeIds.has(e.sourceNodeId)) continue;
    target.unmetPrerequisiteIds.push(e.sourceNodeId);
    if (edgeMode(e, dependencyMode) === 'hard') {
      target.isHardBlocked = true;
      target.hardMissingIds.push(e.sourceNodeId);
    } else target.hasSoftWarning = true;
  }
  for (const n of nodes) {
    const info = result.get(n.id)!;
    info.isReadyToStart =
      !info.unmetPrerequisiteIds.length &&
      !completedNodeIds.has(n.id) &&
      n.status !== 'on_hold';
  }
  return result;
}

// A shortcut can only be omitted if another path has the same soft rule on every hop.
export function simplifiedEdges(edges: DependencyEdgeRecord[], mode: DependencyMode) {
  const groups = new Map<string, Map<string, DependencyEdgeRecord[]>>();
  for (const e of edges) {
    if (edgeMode(e, mode) === 'hard' || e.label) continue;
    const key = (e.requirement ?? 'all') + ':' + (e.threshold ?? '');
    const graph = groups.get(key) ?? new Map<string, DependencyEdgeRecord[]>();
    const out = graph.get(e.sourceNodeId) ?? [];
    out.push(e);
    graph.set(e.sourceNodeId, out);
    groups.set(key, graph);
  }
  const hidden = new Set<string>();
  for (const graph of groups.values())
    for (const out of graph.values()) {
      if (out.length < 2) continue;
      const queue = out.map((e) => e.targetNodeId),
        seen = new Set<string>();
      for (let i = 0; i < queue.length; i++)
        for (const next of graph.get(queue[i]) ?? []) {
          if (!seen.has(next.targetNodeId)) {
            seen.add(next.targetNodeId);
            queue.push(next.targetNodeId);
          }
        }
      for (const e of out) if (seen.has(e.targetNodeId)) hidden.add(e.id);
    }
  return edges.filter((e) => !hidden.has(e.id));
}

/**
 * Returns topological layers (0..k) for DAG visualization or ordered analysis.
 */
export function computeTopologicalRanks(
  nodes: Pick<RoadmapNodeRecord, 'id'>[],
  edges: Pick<DependencyEdgeRecord, 'sourceNodeId' | 'targetNodeId'>[]
): Map<string, number> {
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  const ranks = new Map<string, number>();

  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
    ranks.set(n.id, 0);
  }

  for (const e of edges) {
    if (inDegree.has(e.targetNodeId) && adj.has(e.sourceNodeId)) {
      inDegree.set(e.targetNodeId, (inDegree.get(e.targetNodeId) ?? 0) + 1);
      adj.get(e.sourceNodeId)!.push(e.targetNodeId);
    }
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  while (queue.length > 0) {
    const u = queue.shift()!;
    const uRank = ranks.get(u) ?? 0;
    for (const v of adj.get(u) ?? []) {
      ranks.set(v, Math.max(ranks.get(v) ?? 0, uRank + 1));
      const nextDeg = (inDegree.get(v) ?? 1) - 1;
      inDegree.set(v, nextDeg);
      if (nextDeg === 0) queue.push(v);
    }
  }

  return ranks;
}

export function getConnectedEdgeSets(
  edges: DependencyEdgeRecord[],
  selectedNodeId: string | null
): { incomingEdgeIds: Set<string>; outgoingEdgeIds: Set<string> } {
  const incomingEdgeIds = new Set<string>();
  const outgoingEdgeIds = new Set<string>();
  if (!selectedNodeId) return { incomingEdgeIds, outgoingEdgeIds };

  for (const e of edges) {
    if (e.targetNodeId === selectedNodeId) incomingEdgeIds.add(e.id);
    if (e.sourceNodeId === selectedNodeId) outgoingEdgeIds.add(e.id);
  }
  return { incomingEdgeIds, outgoingEdgeIds };
}

export type FocusMode = 'neighbors' | 'direct' | 'ancestors' | 'unlocks';
export function focusDependencies(
  edges: DependencyEdgeRecord[],
  selected: string | null,
  mode: FocusMode,
  metrics: ReadonlyMap<
    string,
    { dependency: NodeDependencyInfo; isCompleted: boolean; effectiveStatus: string }
  >
) {
  const nodes = new Set<string>(),
    links = new Set<string>();
  if (selected) {
    const pending = new Set([selected]);
    for (const id of pending) {
      for (const e of edges) {
        if (e.targetNodeId === id && mode !== 'unlocks') {
          nodes.add(e.sourceNodeId);
          links.add(e.id);
          if (mode === 'ancestors') pending.add(e.sourceNodeId);
        }
        if (e.sourceNodeId === id && (mode === 'neighbors' || mode === 'unlocks')) {
          const target = metrics.get(e.targetNodeId);
          const unmet = target?.dependency.unmetPrerequisiteIds;
          if (
            mode === 'unlocks' &&
            (!target ||
              target.isCompleted ||
              target.effectiveStatus === 'on_hold' ||
              unmet?.length !== 1 ||
              unmet[0] !== id)
          )
            continue;
          nodes.add(e.targetNodeId);
          links.add(e.id);
        }
      }
    }
  }
  return { nodes, links };
}
