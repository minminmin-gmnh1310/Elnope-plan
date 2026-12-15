import { searchKey } from '@/features/ui/searchEngine';
import React from 'react';
import type { Port } from './routingEngine';
import {
  Handle,
  Position,
  useStore,
  useUpdateNodeInternals,
  type NodeProps,
} from '@xyflow/react';
import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  CircleDot,
  Clock,
  Lock,
  PauseCircle,
} from 'lucide-react';
import clsx from 'clsx';
import { NODE_COLOR_TOKENS, NODE_STATUS_META } from '@/features/theme/themeConfig';
import { ROADMAP_NODE_WIDTH } from './layoutEngine';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';
import { useUIStore } from '@/features/ui/useUIStore';
import { DynamicIcon } from '@/features/ui/DynamicIcon';

export const RoadmapNodeComponent: React.FC<NodeProps> = ({ id, selected, data }) => {
  const update = useUpdateNodeInternals();
  const ports = data.ports as Port[];
  React.useLayoutEffect(() => {
    update(id);
  }, [id, ports, update]);
  // Granular Zustand selectors: ONLY re-renders when THIS specific node or its metric changes!
  const node = useWorkspaceStore((s) => s.nodesById[id]);
  const metric = useWorkspaceStore((s) => s.nodeMetricsById[id]);
  const updateNode = useWorkspaceStore((s) => s.updateNode);
  const searchQuery = useUIStore((s) => s.canvasSearchQuery);
  const pushToast = useUIStore((s) => s.pushToast);

  const density = useStore((s) =>
    s.transform[2] < 0.53 ? 'tiny' : s.transform[2] < 0.8 ? 'overview' : 'detail'
  );
  const overview = density !== 'detail';
  const tiny = density === 'tiny';
  if (!node || !metric) return null;

  const colorMeta = NODE_COLOR_TOKENS[node.color] ?? NODE_COLOR_TOKENS.purple;
  const status = metric.effectiveStatus;
  const statusLabel = NODE_STATUS_META[status]?.shortVi ?? status;

  const isSearchActive = searchQuery.trim().length > 0;
  const isSearchMatch =
    isSearchActive && searchKey(node.title).includes(searchKey(searchQuery));

  const nonZeroTiers = metric.tiers.filter((t) => t.total > 0);

  const blocked = metric.dependency.isHardBlocked || status === 'blocked';
  const warning = metric.dependency.hasSoftWarning && !blocked;
  const ready = status === 'not_started' && metric.dependency.isReadyToStart;
  const StateIcon =
    status === 'completed'
      ? CheckCircle2
      : blocked
        ? Lock
        : warning
          ? AlertTriangle
          : status === 'on_hold'
            ? PauseCircle
            : status === 'in_progress'
              ? CircleDot
              : CircleDashed;
  const label =
    status === 'completed'
      ? statusLabel
      : blocked
        ? 'Bị chặn'
        : warning
          ? 'Thiếu tiên quyết'
          : ready
            ? 'Sẵn sàng'
            : statusLabel;
  const handleManualToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextManual = !metric.isCompleted;
    const res = updateNode(id, {
      manualCompleted: nextManual,
      status: nextManual ? 'completed' : 'not_started',
    });
    if (!res.ok && res.messageVi) {
      pushToast({
        kind: 'warning',
        title: 'Chưa đạt điều kiện tiên quyết',
        description: res.messageVi,
      });
    }
  };

  return (
    <div
      style={{ width: ROADMAP_NODE_WIDTH, minHeight: 142 }}
      aria-current={selected}
      title={
        node.title +
        ' · ' +
        statusLabel +
        (warning ? ' · Chưa đủ tiên quyết, vẫn có thể học' : '')
      }
      className={clsx(
        'ef-card flex flex-col justify-between gap-[8px] px-[15px] py-[13px] relative',
        isSearchActive && !isSearchMatch && 'opacity-35',
        isSearchMatch && 'ring-2 ring-status-success'
      )}
      data-testid={`roadmap-node-${id}`}
    >
      {ports.map((p) => (
        <Handle
          key={p.id}
          type={p.type}
          isConnectableStart={p.type === 'source'}
          isConnectableEnd={p.type === 'target'}
          position={p.side as Position}
          id={p.id}
          style={{
            [p.side === 'top' || p.side === 'bottom' ? 'left' : 'top']: p.offset * 100 + '%',
          }}
        />
      ))}

      <div className="flex items-center flex-1 gap-[10px]">
        <div
          className={clsx(
            'ef-symbol w-[26px] h-[30px] place-items-center shrink-0',
            tiny ? 'hidden' : 'grid'
          )}
          style={{ '--ef-symbol': colorMeta.borderVar } as React.CSSProperties}
        >
          <DynamicIcon name={node.icon} className="w-[23px] h-[23px]" />
        </div>
        <h3
          className={clsx(
            'font-semibold leading-[1.15] break-words',
            tiny
              ? 'text-[25px] line-clamp-2'
              : overview
                ? 'text-[21px] line-clamp-3'
                : 'text-[17px] line-clamp-2'
          )}
        >
          {node.title}
        </h3>
      </div>
      <div>
        <div
          className={clsx(
            'flex justify-between gap-1 items-center font-medium tabular-nums',
            tiny ? 'text-[20px]' : overview ? 'text-[17px]' : 'text-[14px]'
          )}
        >
          <span
            className={clsx(
              'inline-flex items-center gap-[5px] min-w-0',
              status === 'completed'
                ? 'text-status-success'
                : blocked || warning
                  ? 'text-status-warning'
                  : status === 'in_progress'
                    ? 'text-accent-pink'
                    : 'text-content-secondary'
            )}
          >
            <StateIcon size={overview ? 17 : 15} className="shrink-0" />
            <span className="truncate">{label}</span>
          </span>
          {metric.isManualRule ? (
            <button
              type="button"
              className="nodrag nopan text-[13px] rounded-md bg-elevated-hover px-2 py-1 hover:text-accent-pink"
              onClick={handleManualToggle}
            >
              {metric.isCompleted ? 'Mở lại' : 'Đánh dấu xong'}
            </button>
          ) : (
            <span className="shrink-0 text-content-secondary">
              {!tiny && (
                <>
                  {metric.completedSubtasks}/{metric.totalSubtasks} ·{' '}
                </>
              )}
              <b className="font-semibold text-content-primary">{metric.percent}%</b>
            </span>
          )}
        </div>
        <div
          className="mt-[10px] h-[5px] rounded-full bg-border/30 overflow-hidden"
          role="progressbar"
          aria-label={node.title}
          aria-valuenow={metric.percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={clsx(
              'h-full rounded-full',
              metric.isCompleted ? 'bg-status-success' : 'bg-accent-pink'
            )}
            style={{ width: metric.percent + '%' }}
          />
        </div>
      </div>
      {!overview && (nonZeroTiers.length > 0 || node.deadline) && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 items-center text-content-secondary text-[12px] leading-[16px] tabular-nums">
          {nonZeroTiers.map((tier) => (
            <span key={tier.code} title={tier.description} className="flex items-center gap-1">
              <b className="font-semibold">{tier.code}</b>
              {tier.completed}/{tier.total}
            </span>
          ))}
          {node.deadline && (
            <span className="ml-auto inline-flex items-center gap-1">
              <Clock size={13} />
              {node.deadline}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
export const RoadmapNode = React.memo(RoadmapNodeComponent);
RoadmapNode.displayName = 'RoadmapNode';
