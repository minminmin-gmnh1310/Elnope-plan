import { routeGraph, roundedPath } from '@/features/graph/routingEngine';
import type { ProjectBundle } from '@/shared/types/domain';
import { computeProjectProgress } from '@/features/progress/progressEngine';
import { ROADMAP_NODE_HEIGHT, ROADMAP_NODE_WIDTH } from '@/features/graph/layoutEngine';
import { AI_IMPORT_SCHEMA_VERSION, type RoadmapImportPayload } from './schema';

const HEX_BY_COLOR_KEY: Record<string, { border: string; fill: string }> = {
  blue: { border: '#4C8DF6', fill: '#1F2947' },
  purple: { border: '#B66DFF', fill: '#301A47' },
  orange: { border: '#F2934B', fill: '#3C232A' },
  yellow: { border: '#EBC14D', fill: '#3A2C29' },
  red: { border: '#F26378', fill: '#3D1B33' },
  green: { border: '#48D6A1', fill: '#1D3338' },
  pink: { border: '#F04491', fill: '#3E183D' },
  teal: { border: '#36C9C6', fill: '#1B333E' },
  indigo: { border: '#7C7EFF', fill: '#262149' },
};

/**
 * Exports a full ProjectBundle to the official Elnope Flow JSON Schema v1.0
 * for 100% lossless round-trip export & re-import.
 */
export function exportProjectToSchemaJson(bundle: ProjectBundle): string {
  const subtasksByNode = new Map<string, typeof bundle.subtasks>();
  for (const n of bundle.nodes) {
    subtasksByNode.set(n.id, []);
  }
  const sortedSubs = [...bundle.subtasks].sort((a, b) => a.sortOrder - b.sortOrder);
  for (const s of sortedSubs) {
    subtasksByNode.get(s.nodeId)?.push(s);
  }

  const sortedNodes = [...bundle.nodes].sort((a, b) => a.sortOrder - b.sortOrder);

  const payload: RoadmapImportPayload = {
    schemaVersion: AI_IMPORT_SCHEMA_VERSION,
    project: {
      name: bundle.project.name,
      description: bundle.project.description,
      icon: bundle.project.icon,
      color: bundle.project.color,
      dependencyMode: bundle.project.dependencyMode,
      priorities: bundle.project.priorities.map((p) => ({
        code: p.code,
        label: p.label,
        description: p.description,
        colorToken: p.colorToken,
        order: p.order,
      })),
    },
    nodes: sortedNodes.map((n) => ({
      id: n.id,
      title: n.title,
      description: n.description,
      icon: n.icon,
      color: n.color,
      status: n.status,
      manualCompleted: n.manualCompleted,
      position: { x: n.position.x, y: n.position.y },
      referencesText: n.referencesText,
      references: n.references.map((r) => ({
        id: r.id,
        title: r.title,
        url: r.url,
        note: r.note,
      })),
      notes: n.notes,
      deadline: n.deadline,
      subtasks: (subtasksByNode.get(n.id) ?? []).map((s) => ({
        id: s.id,
        title: s.title,
        description: s.description,
        required: s.required ?? false,
        completed: s.completed,
        status: s.status,
        priority: s.priority,
        notes: s.notes,
        referenceUrl: s.referenceUrl,
        deadline: s.deadline,
        estimatedMinutes: s.estimatedMinutes,
      })),
    })),
    edges: bundle.edges.map((e) => ({
      id: e.id,
      source: e.sourceNodeId,
      target: e.targetNodeId,
      label: e.label,
      sourceHandle: e.sourceHandle,
      targetHandle: e.targetHandle,
      dependencyType: e.dependencyType ?? null,
      requirement: e.requirement ?? 'all',
      threshold: e.threshold ?? null,
    })),
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Exports a ProjectBundle into clean, human-readable Markdown that can also be re-imported.
 */
export function exportProjectToMarkdown(
  bundle: ProjectBundle,
  { includeAnchors = false }: { includeAnchors?: boolean } = {}
): string {
  const metrics = computeProjectProgress(
    bundle.project ? bundle.nodes : [],
    bundle.subtasks,
    bundle.edges,
    bundle.project.priorities,
    bundle.project.dependencyMode
  );

  const lines: string[] = [];
  lines.push(`# ${bundle.project.name}`);
  lines.push('');
  if (bundle.project.description) {
    lines.push(
      includeAnchors
        ? bundle.project.description
            .split('\n')
            .map((x) => '> ' + x)
            .join('\n')
        : bundle.project.description
    );
    lines.push('');
  }
  lines.push(
    `> Tiến độ tổng thể: **${metrics.completedSubtasks}/${metrics.totalSubtasks} tasks (${metrics.percent}%)** · Chế độ phụ thuộc: \`${bundle.project.dependencyMode}\``
  );
  lines.push('');

  const nodeTitleMap = new Map(bundle.nodes.map((n) => [n.id, n.title]));
  const subsByNode = new Map<string, typeof bundle.subtasks>();
  for (const n of bundle.nodes) subsByNode.set(n.id, []);
  for (const s of [...bundle.subtasks].sort((a, b) => a.sortOrder - b.sortOrder)) {
    subsByNode.get(s.nodeId)?.push(s);
  }

  for (const node of [...bundle.nodes].sort((a, b) => a.sortOrder - b.sortOrder)) {
    lines.push(`## ${node.title}${includeAnchors ? ' <!-- ef-node: ' + node.id + ' -->' : ''}`);
    lines.push('');
    const list = subsByNode.get(node.id) ?? [];
    for (const sub of list) {
      const box = sub.completed ? 'x' : ' ';
      lines.push(
        `- [${box}] [${sub.priority}] ${sub.title}${includeAnchors ? ' <!-- ef-sub: ' + sub.id + (sub.required ? ' required' : '') + ' -->' : sub.required ? ' <!-- required -->' : ''}`
      );
    }
    if (node.referencesText) {
      lines.push('');
      lines.push(
        `Tài liệu: ${includeAnchors ? node.referencesText.replace(/\n/g, '\n> Tài liệu: ') : node.referencesText}`
      );
    }
    if (node.notes) {
      lines.push('');
      lines.push(
        includeAnchors
          ? node.notes
              .split('\n')
              .map((line) => '> ' + line)
              .join('\n')
          : node.notes
      );
    }
    lines.push('');
  }

  if (bundle.edges.length > 0) {
    lines.push('## Dependencies');
    lines.push('');
    for (const e of bundle.edges) {
      const endpoint = (id: string) => {
        const title = nodeTitleMap.get(id) ?? id;
        if (
          includeAnchors &&
          (/→|->/.test(title) ||
            bundle.nodes.some(
              (n) => n.id !== id && n.title.trim().toLowerCase() === title.trim().toLowerCase()
            ))
        )
          return id;
        return title;
      };
      const src = endpoint(e.sourceNodeId),
        tgt = endpoint(e.targetNodeId);
      const rule = [
        e.dependencyType ?? bundle.project.dependencyMode,
        e.requirement ?? 'all',
        e.threshold,
      ]
        .filter(Boolean)
        .join(' ');
      lines.push(`- ${src} → ${tgt} <!-- ef: ${rule} -->`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates a standalone vector SVG representation of the entire roadmap graph
 * (nodes, titles, completion bars, percentages, and directed dependency curves).
 */
export function exportProjectGraphToSvg(bundle: ProjectBundle): string {
  const nodes = bundle.nodes;
  if (nodes.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200" viewBox="0 0 600 200"><rect width="600" height="200" fill="#38143F"/><text x="300" y="105" fill="#FFF1FC" font-family="Segoe UI, sans-serif" font-size="16" text-anchor="middle">Empty Roadmap</text></svg>`;
  }

  const metrics = computeProjectProgress(
    nodes,
    bundle.subtasks,
    bundle.edges,
    bundle.project.priorities,
    bundle.project.dependencyMode
  );

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const n of nodes) {
    minX = Math.min(minX, n.position.x);
    minY = Math.min(minY, n.position.y);
    maxX = Math.max(maxX, n.position.x + ROADMAP_NODE_WIDTH);
    maxY = Math.max(maxY, n.position.y + ROADMAP_NODE_HEIGHT);
  }

  const pad = 72;
  const headerH = 56;
  const width = Math.max(760, Math.round(maxX - minX + pad * 2));
  const height = Math.max(480, Math.round(maxY - minY + pad * 2 + headerH));
  const offsetX = pad - minX;
  const offsetY = pad + headerH - minY;

  const { routes } = routeGraph(
    nodes.map((n) => ({
      id: n.id,
      x: n.position.x + offsetX,
      y: n.position.y + offsetY,
      width: ROADMAP_NODE_WIDTH,
      height: ROADMAP_NODE_HEIGHT,
    })),
    bundle.edges
  );
  const colors = { done: '#48D6A1', pending: '#B895C5', hard: '#F2B85A' };
  const edgePaths = bundle.edges
    .map((e) => {
      const result = metrics.edgeResults.get(e.id)!;
      const key = result.satisfied ? 'done' : result.mode === 'hard' ? 'hard' : 'pending';
      return (
        '<path d="' +
        roundedPath(routes.get(e.id)!.points) +
        '" fill="none" stroke="' +
        colors[key] +
        '" stroke-width="2" marker-end="url(#ef-arrow-' +
        key +
        ')" />'
      );
    })
    .join('\n');

  const nodeCards = nodes
    .map((n) => {
      const x = Math.round(n.position.x + offsetX);
      const y = Math.round(n.position.y + offsetY);
      const palette = HEX_BY_COLOR_KEY[n.color] ?? HEX_BY_COLOR_KEY.purple;
      const m = metrics.nodeMetrics.get(n.id);
      const pct = m?.percent ?? 0;
      const borderColor = m?.effectiveStatus === 'completed' ? '#48D6A1' : palette.border;
      const barWidth = Math.round(((ROADMAP_NODE_WIDTH - 36) * pct) / 100);
      const countLabel = m?.isManualRule
        ? m.isCompleted
          ? 'Hoàn thành thủ công — 100%'
          : '0 tasks — Thủ công'
        : `${m?.completedSubtasks ?? 0}/${m?.totalSubtasks ?? 0} tasks — ${pct}%`;
      const displayTitle = n.title.length > 30 ? `${n.title.slice(0, 29)}…` : n.title;

      return `<g transform="translate(${x}, ${y})">
      <rect width="${ROADMAP_NODE_WIDTH}" height="${ROADMAP_NODE_HEIGHT}" rx="14" fill="${palette.fill}" stroke="${borderColor}" stroke-width="2" />
      <text x="18" y="38" fill="#FFF1FC" font-family="Segoe UI, sans-serif" font-size="15" font-weight="600">${escapeXml(displayTitle)}</text>
      <text x="18" y="66" fill="#D8ABD7" font-family="Segoe UI, sans-serif" font-size="12.5">${escapeXml(countLabel)}</text>
      <rect x="18" y="88" width="${ROADMAP_NODE_WIDTH - 36}" height="8" rx="4" fill="#23112E" />
      ${barWidth > 0 ? `<rect x="18" y="88" width="${barWidth}" height="8" rx="4" fill="url(#ef-grad)" />` : ''}
      <text x="18" y="120" fill="#A58BAE" font-family="Segoe UI, sans-serif" font-size="11">${escapeXml(m?.effectiveStatus ?? n.status)}</text>
    </g>`;
    })
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="ef-grad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#C82CC4" />
      <stop offset="100%" stop-color="#F04491" />
    </linearGradient>
    ${Object.entries(colors)
      .map(
        ([key, color]) =>
          '<marker id="ef-arrow-' +
          key +
          '" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="' +
          color +
          '"/></marker>'
      )
      .join('')}
  </defs>
  <rect width="${width}" height="${height}" fill="#38143F" />
  <text x="${pad}" y="48" fill="#FFF1FC" font-family="Segoe UI, sans-serif" font-size="20" font-weight="700">${escapeXml(bundle.project.name)}</text>
  <text x="${pad}" y="72" fill="#D8ABD7" font-family="Segoe UI, sans-serif" font-size="13">${metrics.completedSubtasks}/${metrics.totalSubtasks} tasks (${metrics.percent}%) · Elnope Flow</text>
  <g>
    ${edgePaths}
  </g>
  <g>
    ${nodeCards}
  </g>
</svg>`;
}

/**
 * Rasterizes the generated SVG roadmap into a crisp 2x retina PNG Blob in the browser/WebView2.
 */
export async function exportProjectGraphToPngBlob(bundle: ProjectBundle): Promise<Blob> {
  const svgString = exportProjectGraphToSvg(bundle);
  const svgBlob = new Blob([svgString], {
    type: 'image/svg+xml;charset=utf-8',
  });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Không thể render ảnh PNG từ đồ thị SVG.'));
      image.src = url;
    });

    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = img.width * scale;
    canvas.height = img.height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Không khởi tạo được Canvas 2D context.');

    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Không thể xuất dữ liệu PNG.'));
        },
        'image/png',
        1.0
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function triggerBrowserDownload(
  filename: string,
  content: string | Blob,
  mimeType = 'application/json;charset=utf-8'
): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
