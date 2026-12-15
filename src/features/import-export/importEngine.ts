import type {
  DependencyEdgeRecord,
  NodeColorKey,
  PriorityDefinition,
  ProjectBundle,
  RoadmapNodeRecord,
  SubtaskRecord,
} from '@/shared/types/domain';
import { DEFAULT_PRIORITIES } from '@/features/theme/themeConfig';
import { edgeHandles, validateFullGraphDAG } from '@/features/dependencies/dependencyEngine';
import { computeAutoLayoutPositions } from '@/features/graph/layoutEngine';
import { createId, nowIso } from '@/shared/utils/id';
import {
  AI_IMPORT_SCHEMA_VERSION,
  MAX_IMPORT_JSON_BYTES,
  MAX_IMPORT_SUBTASKS,
  RoadmapImportPayloadSchema,
  type RoadmapImportPayload,
} from './schema';

export interface ImportValidationIssue {
  path: string;
  message: string;
}

export interface ImportPreviewSummary {
  projectName: string;
  projectDescription: string;
  dependencyMode: 'soft' | 'hard';
  nodeCount: number;
  subtaskCount: number;
  edgeCount: number;
  autoLayoutApplied: boolean;
  tierBreakdown: Record<string, number>;
  nodesPreview: Array<{
    id: string;
    title: string;
    color: NodeColorKey;
    subtaskCount: number;
  }>;
}

export type ImportValidationResult =
  | {
      ok: true;
      payload: RoadmapImportPayload;
      preview: ImportPreviewSummary;
    }
  | {
      ok: false;
      issues: ImportValidationIssue[];
    };

/**
 * Extracts raw JSON safely even if an AI wrapped it inside ```json ... ``` fences.
 * Never executes code or uses eval.
 */
export function extractJsonText(rawInput: string): string {
  const trimmed = rawInput.trim();
  const fencedMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }
  return trimmed;
}

export function validateRoadmapImportJson(rawInput: string): ImportValidationResult {
  const byteLength = new TextEncoder().encode(rawInput).length;
  if (byteLength > MAX_IMPORT_JSON_BYTES) {
    return {
      ok: false,
      issues: [
        {
          path: 'root',
          message: `Dữ liệu nhập vượt quá giới hạn an toàn (${Math.round(MAX_IMPORT_JSON_BYTES / 1024 / 1024)} MB).`,
        },
      ],
    };
  }

  const cleaned = extractJsonText(rawInput);
  if (!cleaned) {
    return {
      ok: false,
      issues: [{ path: 'root', message: 'Nội dung JSON đang trống.' }],
    };
  }

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(cleaned);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Cú pháp JSON không hợp lệ';
    return {
      ok: false,
      issues: [{ path: 'json', message: `Lỗi cú pháp JSON: ${msg}` }],
    };
  }

  if (
    typeof parsedUnknown !== 'object' ||
    parsedUnknown === null ||
    Array.isArray(parsedUnknown)
  ) {
    return {
      ok: false,
      issues: [{ path: 'root', message: 'Dữ liệu gốc phải là một đối tượng JSON.' }],
    };
  }

  const zodResult = RoadmapImportPayloadSchema.safeParse(parsedUnknown);
  if (!zodResult.success) {
    return {
      ok: false,
      issues: zodResult.error.issues.map((issue) => ({
        path: issue.path.length > 0 ? issue.path.join('.') : 'root',
        message: issue.message,
      })),
    };
  }

  const data = zodResult.data;
  const issues: ImportValidationIssue[] = [];

  if (data.schemaVersion !== AI_IMPORT_SCHEMA_VERSION) {
    issues.push({
      path: 'schemaVersion',
      message: `Phiên bản schema "${data.schemaVersion}" không được hỗ trợ. Yêu cầu schemaVersion "${AI_IMPORT_SCHEMA_VERSION}".`,
    });
  }

  const allowedPriorities = new Set<string>(
    (data.project.priorities ?? DEFAULT_PRIORITIES).map((p) => p.code)
  );

  const seenNodeIds = new Set<string>();
  const seenSubtaskIds = new Set<string>();
  let totalSubtasks = 0;
  let missingPositions = false;
  const tierBreakdown: Record<string, number> = {};

  data.nodes.forEach((node, nIdx) => {
    if (seenNodeIds.has(node.id)) {
      issues.push({
        path: `nodes[${nIdx}].id`,
        message: `Trùng lặp ID node: "${node.id}".`,
      });
    }
    seenNodeIds.add(node.id);

    if (!node.position) {
      missingPositions = true;
    }

    node.subtasks.forEach((sub, sIdx) => {
      totalSubtasks += 1;
      if (sub.id) {
        if (seenSubtaskIds.has(sub.id)) {
          issues.push({
            path: `nodes[${nIdx}].subtasks[${sIdx}].id`,
            message: `Trùng lặp ID subtask: "${sub.id}".`,
          });
        }
        seenSubtaskIds.add(sub.id);
      }

      if (!allowedPriorities.has(sub.priority)) {
        issues.push({
          path: `nodes[${nIdx}].subtasks[${sIdx}].priority`,
          message: `Priority "${sub.priority}" không hợp lệ. Các giá trị cho phép: ${Array.from(allowedPriorities).join(', ')}.`,
        });
      } else {
        tierBreakdown[sub.priority] = (tierBreakdown[sub.priority] ?? 0) + 1;
      }
    });
  });

  if (totalSubtasks > MAX_IMPORT_SUBTASKS) {
    issues.push({
      path: 'nodes',
      message: `Tổng số subtasks (${totalSubtasks}) vượt quá giới hạn an toàn (${MAX_IMPORT_SUBTASKS}).`,
    });
  }

  const dagEdges = data.edges.map((e, idx) => ({
    ...e,
    id: e.id ?? `edge_idx_${idx}`,
    sourceNodeId: e.source,
    targetNodeId: e.target,
  }));

  const dagCheck = validateFullGraphDAG(
    data.nodes.map((n) => ({ id: n.id, title: n.title })),
    dagEdges
  );
  if (!dagCheck.valid) {
    for (const errMsg of dagCheck.errors) {
      issues.push({
        path: 'edges',
        message: errMsg,
      });
    }
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  return {
    ok: true,
    payload: data,
    preview: {
      projectName: data.project.name,
      projectDescription: data.project.description,
      dependencyMode: data.project.dependencyMode,
      nodeCount: data.nodes.length,
      subtaskCount: totalSubtasks,
      edgeCount: data.edges.length,
      autoLayoutApplied: missingPositions,
      tierBreakdown,
      nodesPreview: data.nodes.map((n) => ({
        id: n.id,
        title: n.title,
        color: n.color,
        subtaskCount: n.subtasks.length,
      })),
    },
  };
}

const DEFAULT_TIER_TOKEN_BY_CODE: Record<string, string> = {
  S: 'var(--ef-tier-s)',
  A: 'var(--ef-tier-a)',
  B: 'var(--ef-tier-b)',
  C: 'var(--ef-tier-c)',
};

/**
 * Converts a validated RoadmapImportPayload into a collision-free ProjectBundle
 * ready for atomic database insertion.
 */
export function materializeImportedProject(
  payload: RoadmapImportPayload,
  options?: { overrideName?: string; isTemplate?: boolean }
): ProjectBundle {
  const timestamp = nowIso();
  const projectId = createId('proj');

  const priorities: PriorityDefinition[] = payload.project.priorities
    ? payload.project.priorities.map((p, idx) => ({
        code: p.code,
        label: p.label,
        description: p.description ?? '',
        colorToken: p.colorToken ?? DEFAULT_TIER_TOKEN_BY_CODE[p.code] ?? 'var(--ef-tier-c)',
        order: p.order ?? idx,
      }))
    : DEFAULT_PRIORITIES.map((p) => ({ ...p }));

  const nodeIdMap = new Map<string, string>();
  for (const n of payload.nodes) {
    nodeIdMap.set(n.id, createId('node'));
  }

  const edges: DependencyEdgeRecord[] = payload.edges.map((e) => {
    const id = createId('edge');
    return {
      id,
      ...edgeHandles(id),
      dependencyType: e.dependencyType ?? null,
      requirement: e.requirement ?? 'all',
      threshold: e.threshold ?? null,
      projectId,
      sourceNodeId: nodeIdMap.get(e.source)!,
      targetNodeId: nodeIdMap.get(e.target)!,
      label: e.label ?? '',
      createdAt: timestamp,
    };
  });

  const anyMissingPosition = payload.nodes.some((n) => !n.position);
  const autoPositions = anyMissingPosition
    ? computeAutoLayoutPositions(
        payload.nodes.map((n) => ({ id: nodeIdMap.get(n.id)! })),
        edges,
        'TB'
      )
    : null;

  const nodes: RoadmapNodeRecord[] = [];
  const subtasks: SubtaskRecord[] = [];

  payload.nodes.forEach((n, nIdx) => {
    const internalNodeId = nodeIdMap.get(n.id)!;
    const pos = n.position ??
      autoPositions?.get(internalNodeId) ?? {
        x: (nIdx % 3) * 340,
        y: Math.floor(nIdx / 3) * 200,
      };

    nodes.push({
      id: internalNodeId,
      projectId,
      title: n.title,
      description: n.description ?? '',
      icon: n.icon ?? 'BookOpen',
      color: n.color ?? 'purple',
      status: n.status ?? 'not_started',
      manualCompleted: n.manualCompleted ?? false,
      position: { x: pos.x, y: pos.y },
      referencesText: n.referencesText ?? '',
      references: (n.references ?? []).map((ref) => ({
        id: createId('ref'),
        title: ref.title,
        url: ref.url ?? '',
        note: ref.note ?? '',
      })),
      notes: n.notes ?? '',
      deadline: n.deadline ?? null,
      sortOrder: nIdx,
      createdAt: timestamp,
      updatedAt: timestamp,
    });

    n.subtasks.forEach((s, sIdx) => {
      const isDone = Boolean(s.completed) || s.status === 'done';
      subtasks.push({
        id: createId('sub'),
        projectId,
        nodeId: internalNodeId,
        title: s.title,
        description: s.description ?? '',
        required: s.required ?? false,
        completed: isDone,
        status: isDone ? 'done' : (s.status ?? 'todo'),
        priority: s.priority ?? 'A',
        notes: s.notes ?? '',
        referenceUrl: s.referenceUrl ?? '',
        deadline: s.deadline ?? null,
        estimatedMinutes: s.estimatedMinutes ?? null,
        sortOrder: sIdx,
        completedAt: isDone ? timestamp : null,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    });
  });

  return {
    project: {
      id: projectId,
      name: options?.overrideName?.trim() || payload.project.name,
      description: payload.project.description ?? '',
      icon: payload.project.icon ?? 'Network',
      color: payload.project.color ?? 'purple',
      isFavorite: false,
      isArchived: false,
      isTemplate: Boolean(options?.isTemplate),
      dependencyMode: payload.project.dependencyMode ?? 'soft',
      priorities,
      viewport: { x: 40, y: 30, zoom: 0.85 },
      settings: { layoutDirection: 'TB', collapseCompletedTasks: false },
      createdAt: timestamp,
      updatedAt: timestamp,
      lastOpenedAt: timestamp,
    },
    nodes,
    subtasks,
    edges,
  };
}

/**
 * Parses multi-line clipboard text into structured subtask drafts.
 * Supports lines like:
 * - [S] Vector, ma trận
 * - [x] [A] Gradient Descent
 * 1. [B] Optional reading
 */
export function parseClipboardTasksText(
  rawText: string,
  defaultPriority = 'A',
  allowedPriorities?: ReadonlySet<string>
): Array<{ title: string; priority: string; completed: boolean }> {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const parsed: Array<{ title: string; priority: string; completed: boolean }> = [];

  for (const line of lines) {
    let working = line.replace(/^(?:[-*•]|\d+[.)])\s*/, '').trim();
    let completed = false;
    let priority = defaultPriority;

    // Optional checkbox [ ] or [x]
    const checkMatch = /^\[([xX ])\]\s*(.*)$/.exec(working);
    if (checkMatch) {
      completed = checkMatch[1].toLowerCase() === 'x';
      working = checkMatch[2].trim();
    }

    // Optional tier tag [S] / [A] / [B] / [C]
    const tierMatch = /^\[([A-Za-z0-9_-]{1,8})\]\s*(.*)$/.exec(working);
    if (tierMatch && tierMatch[1].toLowerCase() !== 'x') {
      const candidate = tierMatch[1].toUpperCase();
      if (!allowedPriorities || allowedPriorities.has(candidate)) {
        priority = candidate;
        working = tierMatch[2].trim();
      }
    }

    if (working.length > 0) {
      parsed.push({ title: working, priority, completed });
    }
  }

  return parsed;
}

/**
 * Parses structured Markdown into a validated RoadmapImportPayload:
 * # Project Title
 * ## Node 1 Title
 * - [S] Subtask 1
 * - [x] [A] Subtask 2
 * Tài liệu: ...
 */
export function parseStructuredMarkdownToImport(markdown: string): ImportValidationResult {
  const lines = markdown.split(/\r?\n/);
  let projectName = 'Dự án nhập từ Markdown';
  const projectDescLines: string[] = [];

  interface DraftNode {
    id: string;
    title: string;
    referencesText: string;
    notesLines: string[];
    subtasks: Array<{ title: string; priority: string; completed: boolean }>;
  }

  const draftNodes: DraftNode[] = [];
  const draftEdges: Array<{
    source: string;
    target: string;
    dependencyType?: string;
    requirement?: string;
    threshold?: number;
  }> = [];
  const dependencyMode = markdown.match(/^> .*Chế độ phụ thuộc: .(soft|hard)./m)?.[1] ?? 'soft';
  let currentNode: DraftNode | null = null;
  const colors: NodeColorKey[] = [
    'blue',
    'purple',
    'orange',
    'yellow',
    'red',
    'green',
    'pink',
    'teal',
    'indigo',
  ];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('# ') && !line.startsWith('## ')) {
      projectName = line.slice(2).trim() || projectName;
      continue;
    }

    if (line.startsWith('## ')) {
      const heading = line.slice(3).trim();
      if (/^(dependencies|phụ thuộc)/i.test(heading)) {
        currentNode = null;
        continue;
      }
      currentNode = {
        id: `md_node_${draftNodes.length + 1}`,
        title: heading,
        referencesText: '',
        notesLines: [],
        subtasks: [],
      };
      draftNodes.push(currentNode);
      continue;
    }

    // Dependency arrow line e.g. "- 1 -> 2" or "- Node A → Node B"
    const arrowMatch = /^[-*]\s*(.+?)\s*(?:->|→)\s*(.+)$/.exec(line);
    if (arrowMatch && !currentNode) {
      const left = arrowMatch[1].trim();
      const meta = /<!-- ef: (\S+) (\S+)(?: (\d+))? -->$/.exec(arrowMatch[2]);
      const right = (meta ? arrowMatch[2].slice(0, meta.index) : arrowMatch[2]).trim();
      const findNode = (token: string) =>
        draftNodes.find(
          (n, i) =>
            n.title.toLowerCase() === token.toLowerCase() ||
            String(i + 1) === token.replace(/^0+/, '') ||
            `0${i + 1}` === token
        );
      const src = findNode(left);
      const tgt = findNode(right);
      if (!src || !tgt)
        return {
          ok: false,
          issues: [{ path: 'edges', message: 'Không tìm thấy node của kết nối ' + line }],
        };
      draftEdges.push({
        source: src.id,
        target: tgt.id,
        dependencyType: meta?.[1],
        requirement: meta?.[2],
        threshold: meta?.[3] ? Number(meta[3]) : undefined,
      });
      continue;
    }

    if (currentNode) {
      if (/^(tài liệu|references?)\s*:/i.test(line)) {
        currentNode.referencesText = line.replace(/^(tài liệu|references?)\s*:/i, '').trim();
      } else if (/^([-*•]|\d+[.)])\s+/.test(line)) {
        const required = line.endsWith('<!-- required -->');
        const items = parseClipboardTasksText(line.replace(/<!-- required -->$/, '').trim());
        currentNode.subtasks.push(...items.map((t) => ({ ...t, required })));
      } else {
        currentNode.notesLines.push(line);
      }
    } else {
      projectDescLines.push(line);
    }
  }

  if (draftNodes.length === 0) {
    return {
      ok: false,
      issues: [
        {
          path: 'markdown',
          message:
            'Không tìm thấy tiêu đề node nào trong Markdown. Hãy dùng "## Tên Node" cho mỗi node và "- [S] Nhiệm vụ" cho từng subtask.',
        },
      ],
    };
  }

  const jsonCandidate = {
    schemaVersion: AI_IMPORT_SCHEMA_VERSION,
    project: {
      name: projectName,
      description: projectDescLines.join(' ').slice(0, 1000),
      dependencyMode,
    },
    nodes: draftNodes.map((n, idx) => ({
      id: n.id,
      title: n.title,
      color: colors[idx % colors.length],
      referencesText: n.referencesText,
      notes: n.notesLines.join('\n'),
      subtasks: n.subtasks,
    })),
    edges: draftEdges,
  };

  return validateRoadmapImportJson(JSON.stringify(jsonCandidate));
}
