import React, { useMemo } from 'react';
import { ArrowUpRight, Calendar, ArrowRight, CheckCircle2, Clock, Network } from 'lucide-react';

import { NODE_COLOR_TOKENS } from '@/features/theme/themeConfig';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';

import { DynamicIcon } from '@/features/ui/DynamicIcon';
import { useUIStore } from '@/features/ui/useUIStore';

export const DashboardView: React.FC = () => {
  const activeProject = useWorkspaceStore((s) => s.activeProject);
  const nodeIds = useWorkspaceStore((s) => s.nodeIds);
  const nodesById = useWorkspaceStore((s) => s.nodesById);
  const subtasksByNodeId = useWorkspaceStore((s) => s.subtasksByNodeId);
  const nodeMetricsById = useWorkspaceStore((s) => s.nodeMetricsById);
  const progress = useWorkspaceStore((s) => s.projectProgress);
  const toggleSubtask = useWorkspaceStore((s) => s.toggleSubtask);

  const openNodeOnCanvas = useUIStore((s) => s.requestNodeFocus);
  const setActiveView = useUIStore((s) => s.setActiveView);
  const setCreateProjectModalOpen = useUIStore((s) => s.setCreateProjectModalOpen);
  const setAiImportModalOpen = useUIStore((s) => s.setAiImportModalOpen);
  const pushToast = useUIStore((s) => s.pushToast);

  const { work, upcomingDeadlines, recentCompletions } = useMemo(() => {
    const work = nodeIds
      .filter((id) => {
        const m = nodeMetricsById[id];
        return (
          nodesById[id] &&
          m &&
          !m.dependency.isHardBlocked &&
          (m.effectiveStatus === 'in_progress' || m.dependency.isReadyToStart)
        );
      })
      .sort(
        (a, b) =>
          Number(nodeMetricsById[b].effectiveStatus === 'in_progress') -
          Number(nodeMetricsById[a].effectiveStatus === 'in_progress')
      );
    const deadlines: Array<{
      kind: 'node' | 'task';
      nodeId: string;
      title: string;
      parentTitle?: string;
      date: string;
    }> = [];

    const completions: Array<{
      nodeId: string;
      nodeTitle: string;
      taskId: string;
      title: string;
      priority: string;
      completedAt: string;
    }> = [];

    for (const id of nodeIds) {
      const n = nodesById[id];
      const m = nodeMetricsById[id];
      if (!n || !m) continue;

      if (n.deadline && !m.isCompleted) {
        deadlines.push({
          kind: 'node',
          nodeId: id,
          title: n.title,
          date: n.deadline,
        });
      }

      const list = subtasksByNodeId[id] ?? [];
      for (const s of list) {
        if (!s.completed && s.deadline) {
          deadlines.push({
            kind: 'task',
            nodeId: id,
            title: s.title,
            parentTitle: n.title,
            date: s.deadline,
          });
        }
        if (s.completed && s.completedAt) {
          completions.push({
            nodeId: id,
            nodeTitle: n.title,
            taskId: s.id,
            title: s.title,
            priority: s.priority,
            completedAt: s.completedAt,
          });
        }
      }
    }

    deadlines.sort((a, b) => a.date.localeCompare(b.date));
    completions.sort((a, b) => b.completedAt.localeCompare(a.completedAt));

    return {
      work,
      upcomingDeadlines: deadlines.slice(0, 8),
      recentCompletions: completions.slice(0, 10),
    };
  }, [nodeIds, nodesById, subtasksByNodeId, nodeMetricsById]);

  if (!activeProject) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="max-w-md text-center space-y-4 rounded-panel bg-sidebar/90 border border-border/45 p-6">
          <h2 className="text-lg font-semibold text-content-primary">
            Chào mừng đến với Elnope Flow
          </h2>
          <p className="text-xs text-content-secondary">
            Tạo dự án hoặc nhập lộ trình có sẵn từ tệp JSON.
          </p>
          <div className="flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setCreateProjectModalOpen(true)}
              className="px-4 py-2 rounded-control ef-gradient-primary text-xs font-semibold text-white"
            >
              Tạo dự án mới
            </button>
            <button
              type="button"
              onClick={() => setAiImportModalOpen(true)}
              className="px-4 py-2 rounded-control bg-canvas border border-border/50 text-xs font-medium text-content-primary"
            >
              Nhập JSON
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ef-overview flex-1 min-w-0 overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-8 py-7">
        <header className="flex justify-between items-start gap-6 pb-6 border-b border-border/30">
          <div className="min-w-0">
            <h1 className="text-[24px] font-semibold tracking-tight">Tổng quan</h1>
            {activeProject.description && (
              <p className="mt-1 max-w-3xl leading-relaxed text-content-secondary break-words">
                {activeProject.description}
              </p>
            )}
          </div>
          <button
            className="ef-tool border border-border/40 shrink-0"
            onClick={() => setActiveView('roadmap')}
          >
            <Network size={17} />
            Mở Roadmap
          </button>
        </header>
        <div className="ef-overview-grid">
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2>Việc tiếp theo</h2>
              <button className="ef-tool text-sm" onClick={() => setActiveView('tasks')}>
                Tất cả nhiệm vụ <ArrowRight size={15} />
              </button>
            </div>
            {work.length === 0 && (
              <p className="text-content-muted py-6">
                {progress.totalNodes > 0 && progress.completedNodes === progress.totalNodes
                  ? 'Bạn đã hoàn thành toàn bộ lộ trình.'
                  : 'Chưa có node sẵn sàng. Mở Roadmap để xem các điều kiện tiên quyết.'}
              </p>
            )}
            {work.map((id) => {
              const node = nodesById[id];
              const metric = nodeMetricsById[id];
              const color = NODE_COLOR_TOKENS[node.color] ?? NODE_COLOR_TOKENS.purple;
              const tasks = (subtasksByNodeId[id] ?? []).filter((t) => !t.completed);
              return (
                <article key={id} className="mb-6">
                  <button
                    onClick={() => openNodeOnCanvas(id, true)}
                    className="ef-group-title"
                    title={'Mở ' + node.title}
                  >
                    <span style={{ color: color.borderVar }}>
                      <DynamicIcon name={node.icon} className="w-5 h-5" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-left font-semibold">
                      {node.title}
                    </span>
                    <span className="text-sm text-content-muted tabular-nums">
                      {metric.totalSubtasks
                        ? metric.completedSubtasks + '/' + metric.totalSubtasks
                        : 'Thủ công'}
                    </span>
                    <ArrowUpRight size={16} />
                  </button>
                  {tasks.slice(0, 4).map((t) => (
                    <div key={t.id} className="ef-next-task">
                      <button
                        className="ef-check rounded-[5px] border border-content-muted/70 hover:border-accent-pink shrink-0"
                        aria-label={'Hoàn thành ' + t.title}
                        title="Đánh dấu hoàn thành"
                        onClick={() => {
                          const result = toggleSubtask(id, t.id);
                          if (!result.ok)
                            pushToast({
                              kind: 'warning',
                              title: 'Chưa thể hoàn thành',
                              description: result.messageVi,
                            });
                        }}
                      />
                      <span className="break-words min-w-0 flex-1">{t.title}</span>
                      {t.deadline && (
                        <span className="text-xs text-content-muted">{t.deadline}</span>
                      )}
                      <span
                        className="text-xs font-semibold text-content-muted"
                        title={'Mức ưu tiên ' + t.priority}
                      >
                        {t.priority}
                      </span>
                    </div>
                  ))}
                  {tasks.length > 4 && (
                    <button
                      className="ef-tool text-sm mt-1"
                      onClick={() => openNodeOnCanvas(id, true)}
                    >
                      Xem thêm {tasks.length - 4} nhiệm vụ <ArrowRight size={14} />
                    </button>
                  )}
                </article>
              );
            })}
          </section>
          <aside className="min-w-0">
            <section className="pb-5">
              <div className="flex items-center justify-between min-h-[36px]">
                <h2>Tiến độ</h2>
                <button className="ef-tool text-sm" onClick={() => setActiveView('stats')}>
                  Chi tiết
                  <ArrowUpRight size={15} />
                </button>
              </div>
              <div className="flex items-baseline gap-3 mt-3">
                <b className="text-[34px] font-semibold tracking-tight">{progress.percent}%</b>
                <span className="text-content-secondary text-sm">
                  {progress.totalSubtasks
                    ? progress.completedSubtasks + ' / ' + progress.totalSubtasks + ' nhiệm vụ'
                    : progress.completedNodes + ' / ' + progress.totalNodes + ' node'}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Hoàn thành"
                aria-valuenow={progress.percent}
                className="rounded-full h-[6px] overflow-hidden bg-border/30 mt-2 mb-5"
              >
                <div
                  className="bg-accent-pink h-full"
                  style={{ width: progress.percent + '%' }}
                />
              </div>
              <dl className="text-content-secondary space-y-2">
                {(
                  [
                    ['Node hoàn thành', progress.completedNodes + ' / ' + progress.totalNodes],
                    ['Đang thực hiện', progress.inProgressNodes],
                    ['Đủ điều kiện', progress.readyNodes],
                    ['Bị chặn', progress.blockedNodes],
                  ] as const
                ).map(([label, count]) => (
                  <div key={label} className="flex justify-between">
                    <dt>{label}</dt>
                    <dd className="tabular-nums font-medium">{count}</dd>
                  </div>
                ))}
              </dl>
            </section>
            <section className="py-5 border-y border-border/30">
              <h2>
                <Calendar size={17} />
                Hạn chót
              </h2>
              {!upcomingDeadlines.length && (
                <p className="text-content-muted mt-3">Chưa có hạn chót.</p>
              )}
              {upcomingDeadlines.map((d, index) => (
                <button
                  key={index}
                  className="ef-activity"
                  title={d.parentTitle ?? d.title}
                  onClick={() => openNodeOnCanvas(d.nodeId)}
                >
                  <span className="truncate flex-1">{d.title}</span>
                  <span className="text-content-muted text-xs">{d.date}</span>
                </button>
              ))}
            </section>
            <section className="py-5">
              <h2 className="mb-2">
                <Clock size={17} />
                Gần đây
              </h2>
              {!recentCompletions.length && (
                <p className="text-content-muted mt-3">Chưa hoàn thành nhiệm vụ nào.</p>
              )}
              {recentCompletions.map((c) => (
                <button
                  className="ef-activity"
                  key={c.taskId}
                  onClick={() => openNodeOnCanvas(c.nodeId)}
                  title={c.title + ' · ' + c.nodeTitle}
                >
                  <CheckCircle2 size={16} className="text-status-success shrink-0" />
                  <span className="min-w-0">
                    <span className="truncate block">{c.title}</span>
                    <span className="text-content-muted text-xs truncate block">
                      {c.nodeTitle}
                    </span>
                  </span>
                </button>
              ))}
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
};
