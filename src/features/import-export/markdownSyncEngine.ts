import type {
  ProjectBundle,
  ProjectRecord,
  RoadmapNodeRecord as Node,
  SubtaskRecord as Task,
  DependencyEdgeRecord as Edge,
} from '@/shared/types/domain';
import { validateFullGraphDAG, edgeHandles } from '@/features/dependencies/dependencyEngine';
import type { GraphSnapshot } from '@/features/projects/useWorkspaceStore';

type Item = { title: string; anchorId?: string };
type DraftTask = Item & {
  priority: string;
  tagged: boolean;
  completed?: boolean;
  required: boolean;
};
type Draft = Item & {
  id: string;
  notes: string;
  referencesText: string;
  references: Node['references'];
  subtasks: DraftTask[];
};
type Rule = Pick<
  Edge,
  'id' | 'sourceNodeId' | 'targetNodeId' | 'requirement' | 'threshold' | 'dependencyType'
>;
export const normalizeTitle = (title: string) =>
  title.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
function check(nodes: Draft[] | Node[], edges: Rule[]) {
  const result = validateFullGraphDAG(nodes, edges);
  if (!result.valid) throw Error(result.errors.join('\n'));
}
export function parseEditableMarkdown(rawMd: string) {
  const nodes: Draft[] = [],
    edges: Rule[] = [],
    arrows: string[] = [];
  let current: Draft | undefined,
    dependencies = false;
  const seen = new Set<string>();
  const raw = rawMd
    .trim()
    .replace(/^\x60{3}(?:md|markdown)?\s*\r?\n([\s\S]*)\r?\n\x60{3}$/i, '$1');
  for (const source of raw.split(/\r?\n/)) {
    let line = source.trim();
    if (!line) continue;
    if (current && line.startsWith('>') && !line.startsWith('> Tài liệu: ')) {
      current.notes += (current.notes ? '\n' : '') + source.replace(/^> ?/, '');
      continue;
    }
    const anchor =
      /\s*<!--\s*ef-(node|sub):\s*([^\s<>]+)(\s+required)?\s*-->\s*(?:<!-- required -->)?$/i.exec(
        line
      );
    const anchorId = anchor?.[2],
      required = /\brequired\s*-->$/i.test(line);
    if (!anchor && /<!--\s*ef-(node|sub):/i.test(line))
      throw Error('Mã định danh không hợp lệ: ' + line);
    if (anchor) {
      if (seen.has(anchorId!)) throw Error('Trùng mã định danh ' + anchorId);
      seen.add(anchorId!);
      line = line.slice(0, anchor.index).trim();
      if (
        anchor[1].toLowerCase() === 'node'
          ? !/^## /.test(line)
          : !/^([-*+•]|\d+[.)])\s/.test(line)
      )
        throw Error('Sai vị trí mã ' + anchorId);
    }
    if (/^##\s+/.test(line)) {
      const title = line.slice(2).trim();
      dependencies = !anchorId && /^(dependencies|phụ thuộc):?$/i.test(title);
      current = undefined;
      if (!dependencies) {
        current = {
          id: 'md_' + nodes.length,
          title,
          anchorId,
          notes: '',
          referencesText: '',
          references: [],
          subtasks: [],
        };
        nodes.push(current);
      }
      continue;
    }
    if (dependencies) {
      arrows.push(line);
      continue;
    }
    if (!current) continue;
    if (/^> Tài liệu: /.test(line)) {
      current.referencesText += '\n' + line.slice('> Tài liệu: '.length);
      continue;
    }
    if (/^(tài liệu|references?)\s*:/i.test(line)) {
      const text = line
        .replace(/^[^:]+:/, '')
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi, (_, title, url) => {
          current!.references.push({
            id: 'ref_' + current!.references.length,
            title,
            url,
            note: '',
          });
          return '';
        })
        .replace(/^[\s,;|]+|[\s,;|]+$/g, '');
      if (text) current.referencesText += (current.referencesText ? '\n' : '') + text;
    } else if (/^([-*+•]|\d+[.)])\s+/.test(line)) {
      let title = line
        .replace(/^(\S+)\s+/, '')
        .replace(/\s*<!-- required -->$/, '')
        .trim();
      let completed: boolean | undefined, tag: string | undefined;
      for (let i = 0; i < 2; i++) {
        const token = /^\[([^\]]{1,12})\]\s+/.exec(title);
        if (!token) break;
        if (/^[x ]$/i.test(token[1]) && completed === undefined) completed = token[1] !== ' ';
        else if (!tag) tag = token[1];
        else break;
        title = title.slice(token[0].length).trim();
      }
      if (!title) throw Error('Nhiệm vụ thiếu tên');
      current.subtasks.push({
        title,
        anchorId,
        completed,
        required,
        priority: tag ?? 'A',
        tagged: !!tag,
      });
    } else current.notes += (current.notes ? '\n' : '') + line.replace(/^> ?/, '');
  }
  if (!nodes.length) throw Error('Cần ít nhất một tiêu đề ## Tên mục.');
  function resolve(name: string) {
    const candidates = nodes.filter(
      (n) => normalizeTitle(n.title) === normalizeTitle(name) || n.anchorId === name
    );
    if (candidates.length > 1)
      throw Error('Tên trùng, hãy dùng mã định danh cho kết nối ' + name);
    const n = candidates[0] ?? nodes[Number(name) - 1];
    if (!n) throw Error('Không tìm thấy mục ' + name);
    return n.id;
  }
  for (const arrow of arrows) {
    const meta = /\s*<!--\s*ef:\s*(\S+)\s+(\S+)(?:\s+(\d+))?\s*-->$/.exec(arrow);
    if (!meta && arrow.includes('<!--')) throw Error('Sai quy tắc ' + arrow);
    const match = /^(?:[-*+]\s+)?(.+?)\s*(?:→|->)\s*(.+)$/.exec(
      arrow.slice(0, meta?.index).trim()
    );
    if (!match) throw Error('Sai kết nối ' + arrow);
    edges.push({
      id: 'edge_' + edges.length,
      sourceNodeId: resolve(match[1]),
      targetNodeId: resolve(match[2]),
      dependencyType: meta?.[1] as Edge['dependencyType'],
      requirement: meta?.[2] as Edge['requirement'],
      threshold: meta?.[3] ? Number(meta[3]) : null,
    });
  }
  check(nodes, edges);
  return { nodes, edges };
}

export interface MarkdownSyncOptions {
  mode: 'sync' | 'append';
  preserveLocalProgress?: boolean;
  timestamp?: string;
  nonce?: string;
}
type Change = { key: string; label: string } & (
  { kind: 'node'; value: Node } | { kind: 'task'; value: Task } | { kind: 'edge'; value: Edge }
);
export type PlanDiffResult = {
  projectId: string;
  added: Change[];
  updated: Change[];
  removed: Change[];
  warnings: string[];
};
export type Selection = ReadonlySet<string>;
function matchItems<T extends Item & { id: string }, U extends Item>(old: T[], items: U[]) {
  const matched = new Map<U, T>(),
    claimed = new Set<string>();
  for (const item of items)
    if (item.anchorId) {
      const found = old.find((x) => x.id === item.anchorId);
      if (!found) throw Error('Mã không thuộc dự án hiện tại: ' + item.anchorId);
      matched.set(item, found);
      claimed.add(found.id);
    }
  for (const item of items)
    if (!item.anchorId) {
      const candidates = old.filter(
        (x) => !claimed.has(x.id) && normalizeTitle(x.title) === normalizeTitle(item.title)
      );
      if (candidates.length > 1)
        throw Error('Nhiều mục cùng tên, cần mã định danh cho ' + item.title);
      if (candidates.length) {
        matched.set(item, candidates[0]);
        claimed.add(candidates[0].id);
      }
    }
  return matched;
}

export function computePlanDiff(
  bundle: ProjectBundle,
  incoming: ReturnType<typeof parseEditableMarkdown>,
  options: MarkdownSyncOptions = { mode: 'sync' }
): PlanDiffResult {
  const { nodes, subtasks, edges, project } = bundle,
    projectId = project.id;
  const result: PlanDiffResult = {
    projectId,
    added: [],
    updated: [],
    removed: [],
    warnings: [],
  };
  const append = options.mode === 'append',
    at = options.timestamp ?? project.updatedAt;
  let counter = 0;
  const occupied = new Set([...nodes, ...subtasks, ...edges].map((x) => x.id));
  const fresh = (kind: string) => {
    let id: string;
    do {
      id =
        kind +
        '_' +
        (options.nonce ?? projectId + '_' + project.updatedAt.replace(/\D/g, '')) +
        '_' +
        counter++;
    } while (occupied.has(id));
    occupied.add(id);
    return id;
  };
  const nodeMap = matchItems(nodes, incoming.nodes),
    ids = new Map<string, string>(),
    used = new Set<string>();
  const titles = new Map(nodes.map((n) => [n.id, n.title]));
  const bottom = nodes.reduce((y, n) => Math.max(y, n.position.y + 300), 100);
  let index = 0;
  const anchored = matchItems(
    subtasks,
    incoming.nodes.flatMap((n) => n.subtasks.filter((t) => t.anchorId))
  );
  const reserved = new Set([...anchored.values()].map((t) => t.id));
  const name = (a: string | undefined, b: string) => (a && a !== b ? a + ' → ' + b : b);
  for (const n of incoming.nodes) {
    const old = nodeMap.get(n),
      id = old?.id ?? fresh('node');
    ids.set(n.id, id);
    used.add(id);
    titles.set(id, n.title);
    const refs = [...(old?.references ?? [])];
    for (const ref of n.references)
      if (!refs.some((r) => r.url === ref.url)) refs.push({ ...ref, id: fresh('ref') });
    const value: Node = {
      ...(old ?? {
        id,
        projectId,
        description: '',
        icon: 'BookOpen',
        color: 'purple',
        status: 'not_started',
        manualCompleted: false,
        position: { x: 100 + (index % 3) * 440, y: bottom + Math.floor(index / 3) * 300 },
        deadline: null,
        sortOrder: nodes.length + index,
        createdAt: at,
      }),
      title: n.title,
      notes: n.notes || old?.notes || '',
      referencesText: n.referencesText || old?.referencesText || '',
      references: refs,
      updatedAt: at,
    };
    if (!old) index++;
    const changes = [
      old?.notes !== value.notes && value.notes ? 'ghi chú ' + value.notes : '',
      old?.referencesText !== value.referencesText && value.referencesText
        ? 'tài liệu ' + value.referencesText
        : '',
      refs.length > (old?.references.length ?? 0)
        ? 'liên kết ' +
          refs
            .slice(old?.references.length ?? 0)
            .map((r) => r.url)
            .join(', ')
        : '',
    ].filter(Boolean);
    if (!old || changes.length || old.title !== value.title)
      result[old ? 'updated' : 'added'].push({
        kind: 'node',
        key: 'n' + id,
        value,
        label: ['Mục ' + name(old?.title, n.title), ...changes].join(' · '),
      });
    const local = subtasks.filter((t) => t.nodeId === id);
    const fallback = matchItems(
      local.filter((t) => !reserved.has(t.id)),
      n.subtasks.filter((t) => !t.anchorId)
    );
    let order = local.reduce((a, t) => Math.max(a, t.sortOrder + 1), 0);
    for (const task of n.subtasks) {
      const prev = anchored.get(task) ?? fallback.get(task);
      const completed =
        !!(prev?.completed && options.preserveLocalProgress !== false) ||
        (task.completed ?? prev?.completed ?? false);
      const priority = task.tagged ? task.priority : (prev?.priority ?? 'A');
      const required = task.required || (!task.anchorId && !!prev?.required);
      const item: Task = {
        ...(prev ?? {
          id: fresh('sub'),
          projectId,
          notes: '',
          referenceUrl: '',
          description: '',
          deadline: null,
          estimatedMinutes: null,
          createdAt: at,
        }),
        nodeId: id,
        title: task.title,
        priority,
        required,
        completed,
        status: completed ? 'done' : prev && !prev.completed ? prev.status : 'todo',
        completedAt: completed ? (prev?.completed ? prev.completedAt : at) : null,
        sortOrder: prev?.nodeId === id ? prev.sortOrder : order++,
        updatedAt: at,
      };
      used.add(item.id);
      if (
        !prev ||
        prev.title !== task.title ||
        prev.nodeId !== id ||
        prev.priority !== priority ||
        !!prev.required !== required ||
        prev.completed !== completed
      )
        result[prev ? 'updated' : 'added'].push({
          kind: 'task',
          key: 't' + item.id,
          value: item,
          label:
            n.title +
            ' / ' +
            name(prev?.title, item.title) +
            ' · ' +
            priority +
            (required ? ' · bắt buộc' : '') +
            (completed ? ' · đã xong' : ' · chưa xong'),
        });
    }
  }
  const edgeLabel = (e: Rule) =>
    titles.get(e.sourceNodeId) + ' → ' + titles.get(e.targetNodeId);
  for (const e of incoming.edges) {
    const sourceNodeId = ids.get(e.sourceNodeId)!,
      targetNodeId = ids.get(e.targetNodeId)!;
    const prev = edges.find(
      (x) => x.sourceNodeId === sourceNodeId && x.targetNodeId === targetNodeId
    );
    const id = prev?.id ?? fresh('edge');
    used.add(id);
    const value: Edge = {
      ...(prev ?? { id, projectId, createdAt: at, label: '', ...edgeHandles(id) }),
      sourceNodeId,
      targetNodeId,
    };
    if (e.dependencyType) {
      if (e.dependencyType !== (prev?.dependencyType ?? project.dependencyMode))
        value.dependencyType = e.dependencyType;
      value.requirement = e.requirement;
      value.threshold = e.threshold;
    }
    if (
      !prev ||
      value.dependencyType !== prev.dependencyType ||
      (value.requirement ?? 'all') !== (prev.requirement ?? 'all') ||
      (value.threshold ?? null) !== (prev.threshold ?? null)
    )
      result[prev ? 'updated' : 'added'].push({
        kind: 'edge',
        key: 'e' + id,
        value,
        label:
          edgeLabel(value) +
          ' · ' +
          ((value.dependencyType ?? project.dependencyMode) === 'hard'
            ? 'bắt buộc'
            : 'khuyến nghị') +
          ' · ' +
          {
            all: 'tất cả',
            required: 'việc bắt buộc',
            's-tier': 'mức S',
            threshold: value.threshold + '%',
          }[value.requirement ?? 'all'],
      });
  }
  if (!append) {
    for (const value of nodes)
      if (!used.has(value.id)) {
        result.removed.push({
          kind: 'node',
          key: 'n' + value.id,
          value,
          label: 'Mục ' + value.title,
        });
        if (value.manualCompleted || subtasks.some((t) => t.nodeId === value.id && t.completed))
          result.warnings.push('Mục có tiến độ sẽ bị xóa: ' + value.title);
      }
    for (const value of subtasks)
      if (!used.has(value.id)) {
        result.removed.push({
          kind: 'task',
          key: 't' + value.id,
          value,
          label: titles.get(value.nodeId) + ' / ' + value.title,
        });
        if (value.completed) result.warnings.push('Nhiệm vụ đã xong sẽ bị xóa: ' + value.title);
      }
    for (const value of edges)
      if (!used.has(value.id))
        result.removed.push({
          kind: 'edge',
          key: 'e' + value.id,
          value,
          label: edgeLabel(value),
        });
  }
  return result;
}
export function applyPlanDiff(
  snapshot: GraphSnapshot,
  project: ProjectRecord,
  diff: PlanDiffResult,
  selection?: Selection
): GraphSnapshot {
  if (project.id !== diff.projectId) throw Error('Dự án đã thay đổi');
  const nodes = new Map(snapshot.nodeIds.map((id) => [id, snapshot.nodesById[id]])),
    tasks = new Map(
      Object.values(snapshot.subtasksByNodeId)
        .flat()
        .map((t) => [t.id, t])
    ),
    edges = new Map(snapshot.edges.map((e) => [e.id, e]));
  for (const change of [...diff.added, ...diff.updated, ...diff.removed]) {
    if (selection && !selection.has(change.key)) continue;
    const remove = diff.removed.includes(change);
    if (change.kind === 'node') {
      if (remove) nodes.delete(change.value.id);
      else nodes.set(change.value.id, change.value);
    }
    if (change.kind === 'task') {
      if (remove) tasks.delete(change.value.id);
      else tasks.set(change.value.id, change.value);
    }
    if (change.kind === 'edge') {
      if (remove) edges.delete(change.value.id);
      else edges.set(change.value.id, change.value);
    }
  }
  const list = [...nodes.values()],
    links = [...edges.values()];
  check(list, links);
  const subtasksByNodeId: GraphSnapshot['subtasksByNodeId'] = Object.fromEntries(
    list.map((n) => [n.id, []])
  );
  for (const task of tasks.values()) {
    if (!nodes.has(task.nodeId))
      throw Error('Hãy chọn cả mục chứa nhiệm vụ hoặc điều chỉnh lựa chọn: ' + task.title);
    subtasksByNodeId[task.nodeId].push(task);
  }
  return {
    nodeIds: [...nodes.keys()],
    nodesById: Object.fromEntries(nodes),
    subtasksByNodeId,
    edges: links,
  };
}
