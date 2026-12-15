import React from 'react';
import clsx from 'clsx';
import { NODE_COLOR_TOKENS, NODE_STATUS_META } from '@/features/theme/themeConfig';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';
import { useInspectorStore } from '@/features/graph/useInspectorStore';
import { useUIStore } from '@/features/ui/useUIStore';

export const StatsView: React.FC = () => {
  const activeProject = useWorkspaceStore((s) => s.activeProject);
  const nodeIds = useWorkspaceStore((s) => s.nodeIds);
  const nodesById = useWorkspaceStore((s) => s.nodesById);
  const nodeMetricsById = useWorkspaceStore((s) => s.nodeMetricsById);
  const progress = useWorkspaceStore((s) => s.projectProgress);

  const selectNode = useInspectorStore((s) => s.selectNode);
  const setActiveView = useUIStore((s) => s.setActiveView);

  if (!activeProject) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-xs text-content-muted">
        Chưa có dự án nào đang mở.
      </div>
    );
  }

  const activeTiers = progress.tiers.filter((t) => t.total > 0);

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6">
      <div>
        <h1 className="text-[24px] font-semibold tracking-tight text-content-primary">
          Thống kê
        </h1>
        <p className="text-sm text-content-muted mt-0.5">
          Theo dõi tiến độ và số lượng nhiệm vụ theo mức ưu tiên.
        </p>
      </div>

      {/* Side-by-Side: Actual Completion Progress vs Priority Composition */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-9">
        {/* Card 1: TRUE COMPLETION PROGRESS */}
        <div className="border-t border-border/30 pt-5 space-y-4">
          <div>
            <h2 className="text-[17px] font-semibold text-content-primary">
              Tiến độ hoàn thành
            </h2>
            <p className="text-xs text-content-muted mt-0.5">
              Tỷ lệ nhiệm vụ đã xong trên tổng số nhiệm vụ của dự án.
            </p>
          </div>

          <div className="pt-1 space-y-2">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-content-secondary font-medium">Đã hoàn thành</span>
              <span className="text-xl font-bold text-content-primary tabular-nums">
                {progress.totalSubtasks
                  ? progress.completedSubtasks + '/' + progress.totalSubtasks
                  : progress.completedNodes + '/' + progress.totalNodes + ' node'}{' '}
                ({progress.percent}%)
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-border/30 overflow-hidden">
              <div
                className={clsx(
                  'h-full rounded-full transition-[width] duration-normal',
                  progress.percent === 100 ? 'bg-status-success' : 'ef-gradient-primary'
                )}
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="text-xs font-semibold text-content-secondary">
              Tiến độ theo mức ưu tiên
            </div>
            {activeTiers.map((tier) => (
              <div key={tier.code} className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-content-primary">
                    {tier.label} — {tier.description}
                  </span>
                  <span className="tabular-nums text-content-secondary">
                    {tier.completed}/{tier.total} đã xong ({tier.completionPercent}%)
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-canvas overflow-hidden">
                  <div
                    className="h-full rounded-full transition-[width] duration-normal"
                    style={{
                      width: `${tier.completionPercent}%`,
                      backgroundColor: tier.colorToken,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Card 2: PRIORITY COMPOSITION RATIO */}
        <div className="border-t border-border/30 pt-5 space-y-4">
          <div>
            <h2 className="text-[17px] font-semibold text-content-primary">Phân bổ nhiệm vụ</h2>
            <p className="text-xs text-content-muted mt-0.5">
              Tỷ lệ nhiệm vụ của từng nhóm trong toàn dự án.
            </p>
          </div>

          {/* Stacked Composition Bar */}
          <div className="space-y-2">
            <div className="h-4 w-full rounded-full bg-canvas overflow-hidden flex">
              {activeTiers.map((tier) => (
                <div
                  key={tier.code}
                  style={{
                    width: `${(tier.total / Math.max(1, progress.totalSubtasks)) * 100}%`,
                    backgroundColor: tier.colorToken,
                  }}
                  title={`${tier.label}: ${tier.total} tasks (${tier.compositionPercent}%)`}
                />
              ))}
            </div>

            <div className="pt-2">
              {activeTiers.map((tier) => (
                <div
                  key={tier.code}
                  className="border-b border-border/20 py-3 flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: tier.colorToken }}
                    />
                    <div>
                      <div className="text-xs font-semibold text-content-primary">
                        {tier.label}
                      </div>
                      <div className="text-xs text-content-muted">{tier.description}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-content-primary tabular-nums">
                      {tier.total}
                    </div>
                    <div className="text-xs text-content-muted tabular-nums">
                      {tier.compositionPercent}% tổng số
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Per-Node Progress Breakdown Table */}
      <div className="border-t border-border/30 pt-5 space-y-3">
        <h2 className="text-[17px] font-semibold text-content-primary">
          Tiến độ theo node ({nodeIds.length})
        </h2>

        <div className="text-sm">
          {nodeIds.map((id) => {
            const n = nodesById[id];
            const m = nodeMetricsById[id];
            if (!n || !m) return null;
            const cMeta = NODE_COLOR_TOKENS[n.color] ?? NODE_COLOR_TOKENS.purple;

            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  selectNode(id, true);
                  setActiveView('roadmap');
                }}
                title="Mở trên Roadmap"
                className="w-full hover:bg-elevated/55 border-b border-border/25 px-4 py-3 flex items-center justify-between gap-4 text-left transition-colors duration-fast"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: cMeta.borderVar }}
                  />
                  <span className="text-base font-medium text-content-primary truncate">
                    {n.title}
                  </span>
                  <span className="px-2 py-0.5 text-xs text-content-secondary shrink-0">
                    {NODE_STATUS_META[m.effectiveStatus]?.labelVi}
                  </span>
                </div>

                <div className="flex items-center gap-3 w-[32%] shrink-0">
                  <div className="flex-1 h-2 rounded-full bg-border/30 overflow-hidden">
                    <div
                      className={clsx(
                        'h-full rounded-full',
                        m.effectiveStatus === 'completed'
                          ? 'bg-status-success'
                          : 'ef-gradient-primary'
                      )}
                      style={{ width: `${m.percent}%` }}
                    />
                  </div>
                  <span className="text-xs font-semibold text-content-primary tabular-nums min-w-[100px] text-right">
                    {m.completedSubtasks}/{m.totalSubtasks} ({m.percent}%)
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
