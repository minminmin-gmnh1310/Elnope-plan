import React, { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { BaseEdge, getBezierPath, getStraightPath, type EdgeProps } from '@xyflow/react';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';
import { useSettingsStore } from '@/features/settings/useSettingsStore';
import { roundedPath, type Point } from './routingEngine';

export const DependencyEdgeComponent: React.FC<EdgeProps> = ({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
  data,
}) => {
  const style = useSettingsStore((s) => s.settings.edgeStyle);
  const sourceName = useWorkspaceStore((s) => s.nodesById[source]?.title);
  const targetName = useWorkspaceStore((s) => s.nodesById[target]?.title);
  const satisfied = useWorkspaceStore((s) => s.projectProgress.edgeResults.get(id)?.satisfied);
  const mode = useWorkspaceStore((s) => s.projectProgress.edgeResults.get(id)?.mode);
  const detail = useWorkspaceStore((s) => s.projectProgress.edgeResults.get(id)?.detail);
  const rule = useWorkspaceStore((s) => s.projectProgress.edgeResults.get(id)?.rule);
  const marker = useId();
  const [hover, setHover] = useState<Point | null>(null);
  const route = data as { points: Point[]; direct: boolean };
  if (!route) return null;
  const coords = { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition };
  const points = route.points.map((p) => ({ ...p }));
  if (points.length > 2) {
    const first = points[1],
      last = points[points.length - 2];
    if (sourcePosition === 'top' || sourcePosition === 'bottom') first.x = sourceX;
    else first.y = sourceY;
    if (targetPosition === 'top' || targetPosition === 'bottom') last.x = targetX;
    else last.y = targetY;
  }
  const path =
    route.direct && style !== 'smoothstep'
      ? (style === 'bezier' ? getBezierPath(coords) : getStraightPath(coords))[0]
      : roundedPath(
          [{ x: sourceX, y: sourceY }, ...points.slice(1, -1), { x: targetX, y: targetY }],
          style
        );
  const color =
    selected || hover
      ? 'var(--ef-accent-pink)'
      : satisfied
        ? 'var(--ef-success)'
        : mode === 'hard'
          ? 'var(--ef-warning)'
          : 'var(--ef-edge-pending)';
  return (
    <g
      data-satisfied={satisfied}
      onMouseEnter={(e) => setHover({ x: e.clientX, y: e.clientY })}
      onMouseLeave={() => setHover(null)}
    >
      <defs>
        <marker
          id={marker}
          markerUnits="userSpaceOnUse"
          viewBox="0 0 12 12"
          refX="11"
          refY="6"
          markerWidth="13"
          markerHeight="13"
          orient="auto"
        >
          <path d="M0 0 L12 6 L0 12 Z" fill={color} />
        </marker>
      </defs>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={'url(#' + marker + ')'}
        interactionWidth={22}
        style={{
          stroke: color,
          strokeWidth: selected || hover ? 3 : undefined,
          strokeLinejoin: 'round',
          strokeLinecap: 'round',
        }}
      />
      {hover &&
        createPortal(
          <div
            role="tooltip"
            className="fixed z-[100] pointer-events-none w-72 rounded-card border border-border/70 bg-sidebar text-xs text-content-secondary p-3 shadow-lg space-y-1"
            style={{
              left: Math.max(8, Math.min(innerWidth - 302, hover.x + 14)),
              top: Math.max(8, Math.min(innerHeight - 170, hover.y + 14)),
            }}
          >
            <div className="font-semibold text-content-primary">
              {sourceName} → {targetName}
            </div>
            <div>
              {mode === 'hard' ? 'Bắt buộc' : 'Khuyến nghị'} · {rule}
            </div>
            <div className={satisfied ? 'text-status-success' : 'text-status-warning'}>
              {detail}
            </div>
          </div>,
          document.body
        )}
    </g>
  );
};
export const DependencyEdge = React.memo(DependencyEdgeComponent);
DependencyEdge.displayName = 'DependencyEdge';
