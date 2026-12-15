import { searchKey } from '@/features/ui/searchEngine';
import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCheck,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import type { SubtaskRecord } from '@/shared/types/domain';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';

import { VirtualList } from '@/features/ui/VirtualList';
import { useUIStore } from '@/features/ui/useUIStore';

import { Modal } from '@/features/ui/Modal';
interface FlattenedTaskItem {
  task: SubtaskRecord;
  nodeTitle: string;
}

export const TasksView: React.FC = () => {
  const activeProject = useWorkspaceStore((s) => s.activeProject);
  const nodeIds = useWorkspaceStore((s) => s.nodeIds);
  const nodesById = useWorkspaceStore((s) => s.nodesById);
  const subtasksByNodeId = useWorkspaceStore((s) => s.subtasksByNodeId);

  const addSubtask = useWorkspaceStore((s) => s.addSubtask);
  const pasteMultipleSubtasks = useWorkspaceStore((s) => s.pasteMultipleSubtasks);
  const toggleSubtask = useWorkspaceStore((s) => s.toggleSubtask);
  const updateSubtask = useWorkspaceStore((s) => s.updateSubtask);
  const deleteSubtask = useWorkspaceStore((s) => s.deleteSubtask);
  const moveSubtaskToNode = useWorkspaceStore((s) => s.moveSubtaskToNode);
  const bulkSetSubtasksCompleted = useWorkspaceStore((s) => s.bulkSetSubtasksCompleted);

  const requestNodeFocus = useUIStore((s) => s.requestNodeFocus);
  const [adding, setAdding] = useState(false);
  const setActiveView = useUIStore((s) => s.setActiveView);
  const pushToast = useUIStore((s) => s.pushToast);

  const [confirmBulk, setConfirmBulk] = useState<boolean | null>(null);
  const [query, setQuery] = useState('');
  const [nodeFilter, setNodeFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'DONE'>('ALL');
  const [targetNodeForAdd, setTargetNodeForAdd] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState('S');

  const effectiveAddNodeId = nodesById[targetNodeForAdd] ? targetNodeForAdd : nodeIds[0] || '';
  const filtering =
    !!query || nodeFilter !== 'ALL' || priorityFilter !== 'ALL' || statusFilter !== 'ALL';
  const clearFilters = () => {
    setQuery('');
    setNodeFilter('ALL');
    setPriorityFilter('ALL');
    setStatusFilter('ALL');
  };
  const priorities = activeProject?.priorities ?? [];

  const filteredItems: FlattenedTaskItem[] = useMemo(() => {
    const q = searchKey(query);
    const out: FlattenedTaskItem[] = [];

    for (const nId of nodeIds) {
      if (nodeFilter !== 'ALL' && nId !== nodeFilter) continue;
      const nTitle = nodesById[nId]?.title ?? nId;
      const subs = subtasksByNodeId[nId] ?? [];
      for (const s of subs) {
        if (priorityFilter !== 'ALL' && s.priority !== priorityFilter) continue;
        if (statusFilter === 'PENDING' && s.completed) continue;
        if (statusFilter === 'DONE' && !s.completed) continue;
        if (q && !searchKey(s.title).includes(q) && !searchKey(nTitle).includes(q)) {
          continue;
        }
        out.push({ task: s, nodeTitle: nTitle });
      }
    }
    return out;
  }, [nodeIds, nodesById, subtasksByNodeId, nodeFilter, priorityFilter, statusFilter, query]);

  if (!activeProject) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-xs text-content-muted">
        Chưa có dự án nào đang mở.
      </div>
    );
  }

  const handleAdd = () => {
    if (!effectiveAddNodeId || !newTaskTitle.trim()) return;
    addSubtask(effectiveAddNodeId, {
      title: newTaskTitle.trim(),
      priority: newTaskPriority,
    });
    setNewTaskTitle('');
  };

  const handleBulkAction = (completed: boolean) => {
    const byNode = new Map<string, string[]>();
    for (const item of filteredItems) {
      if (item.task.completed === completed) continue;
      const list = byNode.get(item.task.nodeId) ?? [];
      list.push(item.task.id);
      byNode.set(item.task.nodeId, list);
    }
    for (const [nId, ids] of byNode.entries()) {
      const res = bulkSetSubtasksCompleted(nId, ids, completed);
      if (!res.ok && res.messageVi) {
        pushToast({
          kind: 'warning',
          title: 'Phụ thuộc bắt buộc',
          description: res.messageVi,
        });
      }
    }
  };

  const done = filteredItems.filter((item) => item.task.completed).length;
  const pending = filteredItems.length - done;
  return (
    <div className="ef-tasks min-w-0 flex-1 flex flex-col min-h-0 p-6 space-y-4">
      <div className="flex items-center justify-between gap-4 flex-wrap shrink-0">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-content-primary">
            Nhiệm vụ
          </h1>
          <p className="text-sm text-content-muted mt-0.5">
            {pending} chưa xong · {done} đã xong
          </p>
        </div>

        <div className="flex items-center gap-2 text-sm">
          <button
            type="button"
            disabled={!pending}
            onClick={() => setConfirmBulk(true)}
            className="ef-tool"
          >
            <CheckCheck className="w-3.5 h-3.5 text-status-success" />
            <span>Hoàn thành ({pending})</span>
          </button>
          <button
            type="button"
            disabled={!done}
            onClick={() => setConfirmBulk(false)}
            className="ef-tool"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Mở lại ({done})</span>
          </button>
          {nodeIds.length > 0 && (
            <button
              className={adding ? 'ef-tool ml-2' : 'ef-primary ml-2'}
              aria-expanded={adding}
              onClick={() => {
                if (!adding && nodeFilter !== 'ALL') setTargetNodeForAdd(nodeFilter);
                setAdding(!adding);
              }}
            >
              {adding ? <X size={16} /> : <Plus size={16} />}
              {adding ? 'Thu gọn' : 'Thêm nhiệm vụ'}
            </button>
          )}
        </div>
      </div>

      <Modal
        title="Cập nhật hàng loạt"
        open={confirmBulk !== null}
        onClose={() => setConfirmBulk(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button autoFocus className="ef-tool" onClick={() => setConfirmBulk(null)}>
              Hủy
            </button>
            <button
              className="ef-primary"
              onClick={() => {
                if (confirmBulk !== null) handleBulkAction(confirmBulk);
                setConfirmBulk(null);
              }}
            >
              Xác nhận
            </button>
          </>
        }
      >
        {confirmBulk ? 'Đánh dấu hoàn thành ' + pending : 'Mở lại ' + done} nhiệm vụ trong danh
        sách hiện tại?
      </Modal>
      {/* Quick Add Bar + Filters */}
      <div className="space-y-3 shrink-0 text-sm">
        {adding && nodeIds.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Node nhận nhiệm vụ"
              value={effectiveAddNodeId}
              onChange={(e) => setTargetNodeForAdd(e.target.value)}
              className="rounded-control bg-canvas border border-border/45 px-2.5 py-1.5 text-content-primary max-w-[220px]"
            >
              {nodeIds.map((id) => (
                <option key={id} value={id}>
                  Node: {nodesById[id]?.title}
                </option>
              ))}
            </select>

            <select
              aria-label="Mức ưu tiên mới"
              value={newTaskPriority}
              onChange={(e) => setNewTaskPriority(e.target.value)}
              className="rounded-control bg-canvas border border-border/45 px-2.5 py-1.5 font-semibold text-content-primary"
            >
              {priorities.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>

            <input
              type="text"
              autoFocus
              aria-label="Tên nhiệm vụ mới"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              onPaste={(e) => {
                const text = e.clipboardData.getData('text');
                if (text && /\r?\n/.test(text.trim()) && effectiveAddNodeId) {
                  e.preventDefault();
                  const count = pasteMultipleSubtasks(
                    effectiveAddNodeId,
                    text,
                    newTaskPriority
                  );
                  if (count > 0) {
                    pushToast({
                      kind: 'success',
                      title: `Đã tạo ${count} nhiệm vụ từ clipboard`,
                    });
                  }
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setAdding(false);
                }
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAdd();
                }
              }}
              placeholder="Nhập tên hoặc dán nhiều dòng"
              className="flex-1 min-w-[220px] rounded-control bg-canvas border border-border/45 px-3 py-1.5 text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent-pink"
            />

            <button
              type="button"
              disabled={!effectiveAddNodeId || !newTaskTitle.trim()}
              onClick={handleAdd}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-control ef-gradient-primary text-white font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm</span>
            </button>
          </div>
        )}

        {/* Filter Row */}
        <div className="grid grid-cols-[1.5fr_1.2fr_1fr_1fr_auto] gap-2">
          <div className="relative sm:col-span-1">
            <Search className="w-3.5 h-3.5 text-content-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Tìm nhiệm vụ"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm nhiệm vụ hoặc node"
              className="w-full rounded-control bg-canvas border border-border/40 pl-8 pr-2.5 py-1.5 text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent-pink"
            />
          </div>

          <select
            aria-label="Lọc theo node"
            value={nodeFilter}
            onChange={(e) => {
              setNodeFilter(e.target.value);
              if (e.target.value !== 'ALL') setTargetNodeForAdd(e.target.value);
            }}
            className="rounded-control bg-canvas border border-border/40 px-2.5 py-1.5 text-content-secondary"
          >
            <option value="ALL">Tất cả node ({nodeIds.length})</option>
            {nodeIds.map((id) => (
              <option key={id} value={id}>
                {nodesById[id]?.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo ưu tiên"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="rounded-control bg-canvas border border-border/40 px-2.5 py-1.5 text-content-secondary"
          >
            <option value="ALL">Mọi mức ưu tiên</option>
            {priorities.map((p) => (
              <option key={p.code} value={p.code}>
                {p.label} ({p.description})
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'PENDING' | 'DONE')}
            className="rounded-control bg-canvas border border-border/40 px-2.5 py-1.5 text-content-secondary"
          >
            <option value="ALL">Mọi trạng thái</option>
            <option value="PENDING">Chưa hoàn thành</option>
            <option value="DONE">Đã hoàn thành</option>
          </select>
          {filtering && (
            <button
              title="Xóa bộ lọc"
              aria-label="Xóa bộ lọc"
              className="ef-tool"
              onClick={clearFilters}
            >
              <X size={17} />
            </button>
          )}
        </div>
      </div>

      {/* Virtualized Tasks Table */}
      <div className="flex-1 min-h-0 border-t border-border/35 overflow-hidden flex flex-col">
        {filteredItems.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs text-content-muted">
            {filtering ? (
              <div>
                Không có kết quả.{' '}
                <button className="ef-tool" onClick={clearFilters}>
                  Xóa bộ lọc
                </button>
              </div>
            ) : nodeIds.length ? (
              'Chưa có nhiệm vụ.'
            ) : (
              <button className="ef-tool" onClick={() => setActiveView('roadmap')}>
                Mở Roadmap để tạo node đầu tiên
              </button>
            )}
          </div>
        ) : (
          <VirtualList
            items={filteredItems}
            rowHeight={48}
            maxHeight={620}
            getKey={(item) => item.task.id}
            key={JSON.stringify([nodeFilter, priorityFilter, statusFilter, query])}
            className="flex-1 overflow-y-auto pr-1"
            renderRow={({ task }) => {
              const pDef = priorities.find((p) => p.code === task.priority);
              const tierColor = pDef?.colorToken ?? 'var(--ef-tier-c)';
              return (
                <div className="border-b border-border/25 hover:bg-elevated/60 h-[48px] px-3 flex items-center justify-between gap-3 text-base">
                  <div className="flex items-center gap-2.5 flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        const res = toggleSubtask(task.nodeId, task.id);
                        if (!res.ok && res.messageVi) {
                          pushToast({
                            kind: 'warning',
                            title: 'Phụ thuộc bắt buộc',
                            description: res.messageVi,
                          });
                        }
                      }}
                      aria-label={'Đánh dấu ' + task.title}
                      aria-pressed={task.completed}
                      className={clsx(
                        'ef-check rounded-[5px] flex items-center justify-center border shrink-0',
                        task.completed
                          ? 'ef-gradient-primary border-transparent text-white'
                          : 'bg-sidebar border-border/65 hover:border-accent-pink'
                      )}
                    >
                      {task.completed && <Check className="w-3 h-3" />}
                    </button>

                    <span
                      style={{ color: tierColor }}
                      title={pDef?.description}
                      className="text-xs w-5 text-center font-semibold shrink-0"
                    >
                      {task.priority}
                    </span>

                    <input
                      type="text"
                      value={task.title}
                      title={task.title}
                      aria-label="Tên nhiệm vụ"
                      onChange={(e) =>
                        updateSubtask(task.nodeId, task.id, {
                          title: e.target.value,
                        })
                      }
                      className={clsx(
                        'flex-1 min-w-0 bg-transparent focus:outline-none focus:bg-sidebar/75 px-1.5 py-0.5 rounded',
                        task.completed
                          ? 'line-through text-content-muted'
                          : 'text-content-primary'
                      )}
                    />
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={task.nodeId}
                      onChange={(e) => moveSubtaskToNode(task.nodeId, task.id, e.target.value)}
                      title="Đổi node chứa nhiệm vụ này"
                      className="rounded-md bg-transparent hover:bg-elevated-hover px-2 text-sm text-content-secondary w-[180px]"
                    >
                      {nodeIds.map((id) => (
                        <option key={id} value={id}>
                          {nodesById[id]?.title}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      title="Mở node trên Roadmap"
                      onClick={() => {
                        requestNodeFocus(task.nodeId);
                      }}
                      className="p-2 rounded hover:bg-elevated/60 text-content-muted hover:text-accent-pink"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      title="Xóa nhiệm vụ"
                      onClick={() => deleteSubtask(task.nodeId, task.id)}
                      className="p-2 rounded hover:bg-status-error/20 text-content-muted hover:text-status-error"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            }}
          />
        )}
      </div>
    </div>
  );
};
