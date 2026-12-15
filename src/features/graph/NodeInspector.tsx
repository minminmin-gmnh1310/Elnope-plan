import { searchKey } from '@/features/ui/searchEngine';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CircleDashed,
  ListFilter,
  Ellipsis,
  Calendar,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Clock,
  CopyPlus,
  ExternalLink,
  GripVertical,
  Link2,
  SlidersHorizontal,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { ruleNames } from '@/features/dependencies/dependencyEngine';
import type {
  NodeStatus,
  SubtaskRecord,
  DependencyEdgeRecord,
  DependencyMode,
  CompletionRequirement,
} from '@/shared/types/domain';
import {
  CURATED_ICON_NAMES,
  NODE_COLOR_LIST,
  NODE_COLOR_TOKENS,
  NODE_STATUS_META,
} from '@/features/theme/themeConfig';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';
import { useSettingsStore } from '@/features/settings/useSettingsStore';
import { useUIStore } from '@/features/ui/useUIStore';
import { DynamicIcon } from '@/features/ui/DynamicIcon';
import { VirtualList } from '@/features/ui/VirtualList';
import { useInspectorStore } from './useInspectorStore';

const EMPTY_SUBTASKS: SubtaskRecord[] = [];

interface NodeInspectorProps {
  onFocusNode?: (nodeId: string) => void;
}

export const NodeInspector: React.FC<NodeInspectorProps> = ({ onFocusNode }) => {
  const selectedNodeId = useInspectorStore((s) => s.selectedNodeId);
  const isOpen = useInspectorStore((s) => s.isOpen);
  const activeTab = useInspectorStore((s) => s.activeTab);
  const subtaskSearch = useInspectorStore((s) => s.subtaskSearch);
  const priorityFilter = useInspectorStore((s) => s.priorityFilter);
  const statusFilter = useInspectorStore((s) => s.statusFilter);
  const expandedSubtaskId = useInspectorStore((s) => s.expandedSubtaskId);

  const closeInspector = useInspectorStore((s) => s.closeInspector);
  const setActiveTab = useInspectorStore((s) => s.setActiveTab);
  const setSubtaskSearch = useInspectorStore((s) => s.setSubtaskSearch);
  const setPriorityFilter = useInspectorStore((s) => s.setPriorityFilter);
  const setStatusFilter = useInspectorStore((s) => s.setStatusFilter);
  const setExpandedSubtaskId = useInspectorStore((s) => s.setExpandedSubtaskId);

  const inspectorWidth = useSettingsStore((s) => s.settings.inspectorWidth);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const activeProject = useWorkspaceStore((s) => s.activeProject);
  const node = useWorkspaceStore((s) =>
    selectedNodeId ? s.nodesById[selectedNodeId] : undefined
  );
  const metric = useWorkspaceStore((s) =>
    selectedNodeId ? s.nodeMetricsById[selectedNodeId] : undefined
  );
  const subtasks = useWorkspaceStore((s) =>
    selectedNodeId ? (s.subtasksByNodeId[selectedNodeId] ?? EMPTY_SUBTASKS) : EMPTY_SUBTASKS
  );
  const nodesById = useWorkspaceStore((s) => s.nodesById);
  const nodeIds = useWorkspaceStore((s) => s.nodeIds);
  const edges = useWorkspaceStore((s) => s.edges);

  const updateNode = useWorkspaceStore((s) => s.updateNode);
  const duplicateNodes = useWorkspaceStore((s) => s.duplicateNodes);
  const deleteElements = useWorkspaceStore((s) => s.deleteElements);
  const addSubtask = useWorkspaceStore((s) => s.addSubtask);
  const pasteMultipleSubtasks = useWorkspaceStore((s) => s.pasteMultipleSubtasks);
  const toggleSubtask = useWorkspaceStore((s) => s.toggleSubtask);
  const updateSubtask = useWorkspaceStore((s) => s.updateSubtask);
  const reorderSubtasks = useWorkspaceStore((s) => s.reorderSubtasks);
  const duplicateSubtask = useWorkspaceStore((s) => s.duplicateSubtask);
  const deleteSubtask = useWorkspaceStore((s) => s.deleteSubtask);
  const moveSubtaskToNode = useWorkspaceStore((s) => s.moveSubtaskToNode);
  const bulkSetSubtasksCompleted = useWorkspaceStore((s) => s.bulkSetSubtasksCompleted);
  const addDependencyEdge = useWorkspaceStore((s) => s.addDependencyEdge);

  const addNodeReferenceLink = useWorkspaceStore((s) => s.addNodeReferenceLink);
  const removeNodeReferenceLink = useWorkspaceStore((s) => s.removeNodeReferenceLink);
  const updateActiveProjectMeta = useWorkspaceStore((s) => s.updateActiveProjectMeta);

  const pushToast = useUIStore((s) => s.pushToast);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState('S');
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [newRefTitle, setNewRefTitle] = useState('');
  const [newRefUrl, setNewRefUrl] = useState('');
  const [newRefNote, setNewRefNote] = useState('');
  const [prereqCandidate, setPrereqCandidate] = useState('');
  const [depCandidate, setDepCandidate] = useState('');

  const [details, setDetails] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [bulk, setBulk] = useState(false);
  useEffect(() => {
    setShowAll(false);
    setFiltersOpen(false);
    setAppearanceOpen(false);
    setDetails(false);
    setConfirmDelete(false);
    setBulk(false);
    setNewTaskTitle('');
    setPrereqCandidate('');
    setDepCandidate('');
  }, [selectedNodeId]);
  const isResizingRef = useRef(false);

  // Drag resize logic on left border
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!isResizingRef.current) return;
      const desired = Math.min(660, Math.max(340, window.innerWidth - e.clientX));
      updateSettings({ inspectorWidth: desired });
    };
    const onMouseUp = () => {
      isResizingRef.current = false;
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [updateSettings]);

  const priorities = activeProject?.priorities ?? [];
  const hideByDefault = Boolean(activeProject?.settings?.collapseCompletedTasks);
  const collapseCompleted = hideByDefault && !showAll;

  const filteredSubtasks = useMemo(() => {
    const q = searchKey(subtaskSearch);
    return subtasks.filter((t) => {
      if (collapseCompleted && t.completed && statusFilter !== 'DONE') {
        return false;
      }
      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) {
        return false;
      }
      if (statusFilter === 'PENDING' && t.completed) return false;
      if (statusFilter === 'DONE' && !t.completed) return false;
      if (q && !searchKey(t.title).includes(q)) return false;
      return true;
    });
  }, [subtasks, subtaskSearch, priorityFilter, statusFilter, collapseCompleted]);

  if (!isOpen || !selectedNodeId || !node || !metric || !activeProject) {
    return null;
  }

  const colorMeta = NODE_COLOR_TOKENS[node.color] ?? NODE_COLOR_TOKENS.purple;

  const incomingEdges = edges.filter((e) => e.targetNodeId === node.id);
  const outgoingEdges = edges.filter((e) => e.sourceNodeId === node.id);
  const otherNodes = nodeIds
    .filter((id) => id !== node.id)
    .map((id) => nodesById[id])
    .filter(Boolean);

  const hasFilter =
    !!subtaskSearch.trim() || priorityFilter !== 'ALL' || statusFilter === 'DONE';
  const pendingOnly = !hasFilter && (statusFilter === 'PENDING' || collapseCompleted);
  const resetFilters = () => {
    setShowAll(true);
    setSubtaskSearch('');
    setPriorityFilter('ALL');
    setStatusFilter('ALL');
  };
  const handleQuickAddSubtask = () => {
    const trimmed = newTaskTitle.trim();
    if (!trimmed) return;
    addSubtask(node.id, { title: trimmed, priority: newTaskPriority });
    if (hasFilter) resetFilters();
    setNewTaskTitle('');
  };

  const handlePasteInAddInput = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (pasted && /\r?\n/.test(pasted.trim())) {
      e.preventDefault();
      const count = pasteMultipleSubtasks(node.id, pasted, newTaskPriority);
      if (count > 0) {
        if (hasFilter) resetFilters();
        pushToast({
          kind: 'success',
          title: `Đã tạo ${count} nhiệm vụ từ clipboard`,
        });
      }
    }
  };

  const cyclePriority = (currentCode: string): string => {
    if (priorities.length === 0) return 'A';
    const idx = priorities.findIndex((p) => p.code === currentCode);
    const nextIdx = (idx + 1) % priorities.length;
    return priorities[nextIdx].code;
  };

  return (
    <aside
      style={{ width: inspectorWidth, maxWidth: 'max(340px, 49%)' }}
      className="ef-inspector h-full bg-main border-l border-border/45 flex flex-col shrink-0 relative z-20"
      aria-label="Chi tiết node"
    >
      {/* Drag Resize Handle */}
      <div
        onMouseDown={(e) => {
          e.preventDefault();
          isResizingRef.current = true;
        }}
        className="absolute left-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-accent-pink/50 transition-colors z-30"
        title="Kéo để đổi chiều rộng"
      />

      {/* Top Header */}
      <div className="px-4 pt-3 border-b border-border/35 space-y-2.5 shrink-0 max-h-[52%] overflow-y-auto">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <button
              type="button"
              aria-expanded={appearanceOpen}
              onClick={() => {
                setAppearanceOpen((v) => !v);
                setDetails(false);
                setConfirmDelete(false);
              }}
              title="Đổi biểu tượng và màu"
              className="w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 border hover:opacity-90 transition-opacity"
              style={{
                backgroundColor: colorMeta.tintVar,
                borderColor: colorMeta.borderVar,
                color: colorMeta.borderVar,
              }}
            >
              <DynamicIcon name={node.icon} className="w-4 h-4" />
            </button>

            <textarea
              rows={1}
              value={node.title}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
              onChange={(e) => updateNode(node.id, { title: e.target.value })}
              aria-label="Tên node"
              className="flex-1 min-w-0 bg-transparent ef-title text-[17px] font-semibold text-content-primary focus:outline-none focus:bg-canvas/70 px-1.5 py-0.5 rounded-[6px] border border-transparent focus:border-border/50"
            />
          </div>

          <div className="flex items-center shrink-0">
            <button
              className="ef-tool"
              title="Thông tin và thao tác"
              aria-label="Thông tin và thao tác"
              aria-expanded={details}
              onClick={() => {
                setAppearanceOpen(false);
                setDetails(!details);
                setConfirmDelete(false);
              }}
            >
              <SlidersHorizontal size={17} />
            </button>
            <button
              className="ef-tool"
              onClick={closeInspector}
              title="Đóng (Esc)"
              aria-label="Đóng chi tiết"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Color & Icon Picker Drawer */}
        {appearanceOpen && (
          <div className="rounded-card bg-canvas/90 border border-border/45 p-3 space-y-2.5 text-xs">
            <div>
              <div className="text-[11px] font-medium text-content-secondary mb-1.5">
                Màu sắc node
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {NODE_COLOR_LIST.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    title={c.labelVi}
                    onClick={() => updateNode(node.id, { color: c.key })}
                    className={clsx(
                      'w-5 h-5 rounded-full border transition-transform',
                      node.color === c.key
                        ? 'scale-110 ring-2 ring-white'
                        : 'border-white/25 hover:scale-105'
                    )}
                    style={{ backgroundColor: c.borderVar }}
                  />
                ))}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-content-secondary mb-1.5">
                Biểu tượng (Lucide Icons)
              </div>
              <div className="grid grid-cols-8 gap-1">
                {CURATED_ICON_NAMES.map((iconName) => (
                  <button
                    key={iconName}
                    type="button"
                    title={iconName}
                    onClick={() => updateNode(node.id, { icon: iconName })}
                    className={clsx(
                      'p-1.5 rounded-[7px] flex items-center justify-center border transition-colors duration-fast',
                      node.icon === iconName
                        ? 'bg-elevated border-accent-pink text-content-primary'
                        : 'bg-sidebar/70 border-border/30 text-content-secondary hover:text-content-primary'
                    )}
                  >
                    <DynamicIcon name={iconName} className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {details && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              {confirmDelete ? (
                <>
                  <span>Xóa node này?</span>
                  <button className="ef-tool" onClick={() => setConfirmDelete(false)}>
                    Hủy
                  </button>
                  <button
                    className="ef-tool !text-status-error"
                    onClick={() => deleteElements([node.id])}
                  >
                    Xác nhận xóa
                  </button>
                </>
              ) : (
                <>
                  <button className="ef-tool" onClick={() => duplicateNodes([node.id])}>
                    <CopyPlus size={16} />
                    Nhân bản
                  </button>
                  <button
                    className="ef-tool !text-status-error"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={16} />
                    Xóa node
                  </button>
                </>
              )}
            </div>
            <textarea
              rows={2}
              value={node.description}
              onChange={(e) => updateNode(node.id, { description: e.target.value })}
              placeholder="Thêm mô tả mục tiêu của node này..."
              className="w-full rounded-control bg-canvas/75 border border-border/35 px-2.5 py-1.5 text-xs text-content-secondary placeholder:text-content-muted focus:outline-none focus:border-accent-pink resize-none"
            />

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="text-[10.5px] text-content-muted block mb-1">
                  Trạng thái
                </label>
                <select
                  value={metric.effectiveStatus}
                  onChange={(e) => {
                    const nextStatus = e.target.value as NodeStatus;
                    const res = updateNode(node.id, { status: nextStatus });
                    if (!res.ok && res.messageVi) {
                      pushToast({
                        kind: 'warning',
                        title: 'Chưa thể hoàn thành',
                        description: res.messageVi,
                      });
                    }
                  }}
                  className="w-full rounded-control bg-canvas border border-border/40 px-2 py-1 text-xs text-content-primary focus:outline-none focus:border-accent-pink"
                >
                  {Object.entries(NODE_STATUS_META).map(([k, v]) => (
                    <option
                      key={k}
                      value={k}
                      disabled={
                        k === 'blocked' || (k === 'completed' && metric.remainingSubtasks > 0)
                      }
                    >
                      {v.labelVi}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10.5px] text-content-muted block mb-1">
                  Hạn hoàn thành (Deadline)
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="date"
                    value={node.deadline ?? ''}
                    onChange={(e) =>
                      updateNode(node.id, {
                        deadline: e.target.value || null,
                      })
                    }
                    className="flex-1 min-w-0 rounded-control bg-canvas border border-border/40 px-2 py-1 text-xs text-content-primary focus:outline-none focus:border-accent-pink"
                  />
                  {node.deadline && (
                    <button
                      type="button"
                      onClick={() => updateNode(node.id, { deadline: null })}
                      className="p-1 text-content-muted hover:text-content-primary"
                      title="Xóa hạn chót"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
        {!details && node.deadline && (
          <button
            className="ef-tool text-xs"
            onClick={() => {
              setAppearanceOpen(false);
              setDetails(true);
            }}
          >
            <Calendar size={14} />
            Hạn chót {node.deadline}
          </button>
        )}
        {/* Soft / Hard Prerequisite Warning Banner */}
        {metric.dependency.unmetPrerequisiteIds.length > 0 && (
          <div className="rounded-control bg-status-warning/12 border border-status-warning/40 px-2.5 py-1.5 flex items-start gap-2 text-[11px] text-status-warning">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">
                {metric.dependency.isHardBlocked
                  ? 'Chưa thể hoàn thành vì thiếu tiên quyết bắt buộc. '
                  : 'Vẫn có thể học trước. '}
              </span>
              <span>
                Chưa đạt yêu cầu của{' '}
                {(metric.dependency.isHardBlocked
                  ? metric.dependency.hardMissingIds
                  : metric.dependency.unmetPrerequisiteIds
                )
                  .map((id) => nodesById[id]?.title ?? id)
                  .join(', ')}
                .
              </span>
            </div>
          </div>
        )}

        {/* Real Node Progress Bar + Distinct Tier Summary */}
        <div className="space-y-2 px-1 py-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-content-secondary font-medium">
              {metric.isManualRule
                ? 'Hoàn thành thủ công'
                : `${metric.completedSubtasks}/${metric.totalSubtasks} nhiệm vụ`}
            </span>
            <span className="font-semibold text-content-primary tabular-nums">
              {metric.percent}%
            </span>
          </div>
          <div
            className="h-2 w-full rounded-full bg-border/30 overflow-hidden"
            role="progressbar"
            aria-label="Tiến độ node"
            aria-valuenow={metric.percent}
          >
            <div
              className={clsx(
                'h-full rounded-full transition-[width] duration-normal',
                metric.effectiveStatus === 'completed'
                  ? 'bg-status-success'
                  : 'ef-gradient-primary'
              )}
              style={{ width: `${metric.percent}%` }}
            />
          </div>

          {metric.isManualRule ? (
            <label className="flex items-center justify-between pt-1 text-[11.5px] text-content-secondary cursor-pointer">
              <span>Đánh dấu node này đã hoàn thành thủ công</span>
              <input
                type="checkbox"
                checked={metric.isCompleted}
                onChange={(e) => {
                  const res = updateNode(node.id, {
                    manualCompleted: e.target.checked,
                    status: e.target.checked ? 'completed' : 'not_started',
                  });
                  if (!res.ok && res.messageVi) {
                    pushToast({
                      kind: 'warning',
                      title: 'Chưa thể hoàn thành',
                      description: res.messageVi,
                    });
                  }
                }}
                className="accent-accent-pink"
              />
            </label>
          ) : (
            <div className="flex items-center gap-4 flex-wrap pt-0.5">
              {metric.tiers
                .filter((t) => t.total > 0)
                .map((t) => (
                  <span
                    key={t.code}
                    title={t.description + ' · ' + t.completionPercent + '%'}
                    className="inline-flex items-center gap-1 text-xs text-content-secondary"
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: t.colorToken }}
                    />
                    <span className="font-medium text-content-secondary">{t.code}</span>
                    <span className="tabular-nums">
                      {t.completed}/{t.total}
                    </span>
                  </span>
                ))}
            </div>
          )}
        </div>

        <div className="flex justify-between gap-1 text-sm">
          {(
            [
              ['tasks', 'Nhiệm vụ (' + subtasks.length + ')'],
              [
                'dependencies',
                'Phụ thuộc (' + (incomingEdges.length + outgoingEdges.length) + ')',
              ],
              ['docs', 'Tài liệu'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              aria-pressed={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={clsx(
                'min-h-[39px] font-medium px-1 border-b-2',
                activeTab === id
                  ? 'border-accent-pink text-content-primary'
                  : 'border-transparent text-content-muted hover:text-content-primary'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: SUBTASKS */}
      {activeTab === 'tasks' && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Quick Add & Filter Controls */}
          <div className="ef-task-actions px-4 py-3 border-b border-border/30 space-y-2 shrink-0 max-h-[40%] overflow-y-auto">
            <div className="flex items-center gap-1.5">
              <select
                value={newTaskPriority}
                onChange={(e) => setNewTaskPriority(e.target.value)}
                aria-label="Ưu tiên của nhiệm vụ mới"
                className="rounded-control bg-canvas border border-border/45 px-2 py-1.5 text-xs font-semibold text-content-primary focus:outline-none focus:border-accent-pink"
              >
                {priorities.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.code}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                onPaste={handlePasteInAddInput}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleQuickAddSubtask();
                  }
                }}
                aria-label="Tên nhiệm vụ mới"
                placeholder="Thêm nhiệm vụ (Enter)"
                title="Dán nhiều dòng để thêm nhiều nhiệm vụ"
                className="flex-1 min-w-0 rounded-control bg-canvas border border-border/45 px-2.5 py-1.5 text-xs text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent-pink"
              />
              <button
                type="button"
                onClick={handleQuickAddSubtask}
                title="Thêm nhiệm vụ"
                aria-label="Thêm nhiệm vụ"
                disabled={!newTaskTitle.trim()}
                className="ef-primary !px-2 shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {subtasks.length > 0 && (
              <div className="space-y-2 text-sm">
                <div className="flex gap-1 items-center">
                  <button
                    className="ef-tool"
                    aria-pressed={pendingOnly}
                    onClick={() => {
                      setShowAll(pendingOnly);
                      setStatusFilter(pendingOnly ? 'ALL' : 'PENDING');
                      setSubtaskSearch('');
                      setPriorityFilter('ALL');
                    }}
                    title={pendingOnly ? 'Hiện tất cả nhiệm vụ' : 'Chỉ hiện nhiệm vụ chưa xong'}
                  >
                    <CircleDashed size={15} />
                    Còn {metric.totalSubtasks - metric.completedSubtasks}
                  </button>
                  <button
                    className="ef-tool ml-auto"
                    aria-expanded={filtersOpen}
                    onClick={() => {
                      setFiltersOpen(!filtersOpen);
                      setBulk(false);
                    }}
                  >
                    <ListFilter size={15} />
                    Lọc{hasFilter ? ' · ' + filteredSubtasks.length : ''}
                  </button>
                  <button
                    className="ef-tool"
                    aria-expanded={bulk}
                    title="Thao tác hàng loạt"
                    aria-label="Thao tác hàng loạt"
                    onClick={() => {
                      setBulk(!bulk);
                      setFiltersOpen(false);
                    }}
                  >
                    <Ellipsis size={18} />
                  </button>
                </div>
                {filtersOpen && (
                  <>
                    {/* Search & Priority/Status Filters */}
                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1 min-w-0">
                        <Search className="w-3.5 h-3.5 text-content-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          aria-label="Lọc nhiệm vụ"
                          value={subtaskSearch}
                          onChange={(e) => setSubtaskSearch(e.target.value)}
                          placeholder="Lọc nhiệm vụ..."
                          className="w-full rounded-control bg-canvas/75 border border-border/35 pl-7 pr-2 py-1 text-[11.5px] text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent-pink"
                        />
                      </div>

                      <select
                        value={priorityFilter}
                        onChange={(e) => setPriorityFilter(e.target.value)}
                        aria-label="Lọc theo mức ưu tiên"
                        className="rounded-control bg-canvas/75 border border-border/35 px-2 py-1 text-[11.5px] text-content-secondary focus:outline-none"
                      >
                        <option value="ALL">Ưu tiên</option>
                        {priorities.map((p) => (
                          <option key={p.code} value={p.code}>
                            {p.label}
                          </option>
                        ))}
                      </select>

                      <select
                        value={statusFilter}
                        onChange={(e) => {
                          setShowAll(true);
                          setStatusFilter(e.target.value as 'ALL' | 'PENDING' | 'DONE');
                        }}
                        aria-label="Lọc theo trạng thái"
                        className="rounded-control bg-canvas/75 border border-border/35 px-2 py-1 text-[11.5px] text-content-secondary focus:outline-none"
                      >
                        <option value="ALL">Tất cả</option>
                        <option value="PENDING">Chưa xong</option>
                        <option value="DONE">Đã xong</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-between text-xs text-content-secondary">
                      {' '}
                      <label className="inline-flex items-center gap-1.5 cursor-pointer hover:text-content-secondary">
                        <input
                          type="checkbox"
                          checked={hideByDefault}
                          onChange={(e) => {
                            setShowAll(false);
                            setStatusFilter('ALL');
                            void updateActiveProjectMeta({
                              settings: {
                                ...activeProject.settings,
                                collapseCompletedTasks: e.target.checked,
                              },
                            });
                          }}
                          className="accent-accent-pink"
                        />
                        <span>Mặc định ẩn việc đã xong</span>
                      </label>
                      <button className="ef-tool" onClick={resetFilters}>
                        Xóa lọc
                      </button>
                    </div>
                  </>
                )}
                {bulk && (
                  <div className="w-full flex items-center justify-between pt-1 gap-2">
                    <button
                      type="button"
                      disabled={!filteredSubtasks.some((t) => !t.completed)}
                      onClick={() => {
                        setBulk(false);
                        const res = bulkSetSubtasksCompleted(
                          node.id,
                          filteredSubtasks.map((t) => t.id),
                          true
                        );
                        if (!res.ok && res.messageVi) {
                          pushToast({
                            kind: 'warning',
                            title: 'Phụ thuộc bắt buộc',
                            description: res.messageVi,
                          });
                        }
                      }}
                      className="ef-tool"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>
                        Hoàn thành ({filteredSubtasks.filter((t) => !t.completed).length})
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={!filteredSubtasks.some((t) => t.completed)}
                      onClick={() => {
                        setBulk(false);
                        bulkSetSubtasksCompleted(
                          node.id,
                          filteredSubtasks.map((t) => t.id),
                          false
                        );
                      }}
                      className="ef-tool"
                    >
                      <RotateCcw size={14} />
                      <span>Mở lại ({filteredSubtasks.filter((t) => t.completed).length})</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Subtask List (Virtualized for large task counts, Drag-and-Drop reorderable) */}
          <div
            key={node.id + statusFilter + priorityFilter + subtaskSearch}
            className="flex-1 overflow-y-auto px-3 py-1"
          >
            {filteredSubtasks.length === 0 ? (
              <div className="text-center py-8 px-4 text-xs text-content-muted">
                {subtasks.length === 0 ? (
                  'Node này chưa có nhiệm vụ nhỏ. Nhập tên nhiệm vụ ở trên và nhấn Enter để thêm.'
                ) : (
                  <div>
                    {pendingOnly
                      ? 'Đã xong tất cả nhiệm vụ.'
                      : 'Không có nhiệm vụ khớp với bộ lọc.'}
                    <button
                      className="ef-tool mt-2 mx-auto !flex"
                      onClick={() => {
                        resetFilters();
                      }}
                    >
                      Hiện tất cả
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <VirtualList
                items={filteredSubtasks}
                rowHeight={44}
                maxHeight={520}
                getKey={(item) => item.id}
                className="divide-y divide-border/25"
                renderRow={(task, idx) => {
                  const isExpanded = expandedSubtaskId === task.id;
                  const pDef = priorities.find((p) => p.code === task.priority);
                  const tierColor = pDef?.colorToken ?? 'var(--ef-tier-c)';

                  return (
                    <div
                      draggable={
                        subtaskSearch === '' &&
                        priorityFilter === 'ALL' &&
                        statusFilter === 'ALL' &&
                        !collapseCompleted
                      }
                      onDragStart={() => setDragIndex(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIndex !== null && dragIndex !== idx) {
                          reorderSubtasks(node.id, dragIndex, idx);
                        }
                        setDragIndex(null);
                      }}
                      className="px-1 py-1.5 hover:bg-elevated/55 rounded-md"
                    >
                      <div className="flex items-center gap-2">
                        <GripVertical className="w-3.5 h-3.5 text-content-muted/60 cursor-grab shrink-0" />

                        {/* Checkbox */}
                        <button
                          type="button"
                          onClick={() => {
                            const res = toggleSubtask(node.id, task.id);
                            if (!res.ok && res.messageVi) {
                              pushToast({
                                kind: 'warning',
                                title: 'Chưa đạt tiên quyết',
                                description: res.messageVi,
                              });
                            }
                          }}
                          aria-pressed={task.completed}
                          aria-label={`Đánh dấu ${task.title}`}
                          className={clsx(
                            'ef-check rounded-[5px] flex items-center justify-center border shrink-0 transition-colors duration-fast',
                            task.completed
                              ? 'ef-gradient-primary border-transparent text-white'
                              : 'bg-sidebar border-border/65 hover:border-accent-pink'
                          )}
                        >
                          {task.completed && <Check className="w-3 h-3" />}
                        </button>

                        {/* Priority Tier Badge (Click to cycle) */}
                        <button
                          type="button"
                          onClick={() =>
                            updateSubtask(node.id, task.id, {
                              priority: cyclePriority(task.priority),
                            })
                          }
                          title="Đổi mức ưu tiên"
                          style={{
                            borderColor: tierColor,
                            color: tierColor,
                          }}
                          className="h-[26px] min-w-[26px] rounded-md border text-xs font-bold leading-none shrink-0 bg-sidebar/80"
                        >
                          {task.priority}
                        </button>

                        {/* Inline Editable Title */}
                        <textarea
                          rows={1}
                          value={task.title}
                          aria-label="Tên nhiệm vụ"
                          title={task.title}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              e.currentTarget.blur();
                            }
                          }}
                          onChange={(e) =>
                            updateSubtask(node.id, task.id, {
                              title: e.target.value,
                            })
                          }
                          className={clsx(
                            'ef-title flex-1 min-w-0 bg-transparent text-sm focus:outline-none focus:bg-sidebar/70 px-1 py-0.5 rounded',
                            task.completed
                              ? 'line-through text-content-muted'
                              : 'text-content-primary'
                          )}
                        />

                        {/* Expand Detail Toggle */}
                        <button
                          type="button"
                          onClick={() => setExpandedSubtaskId(isExpanded ? null : task.id)}
                          title="Chi tiết nhiệm vụ"
                          aria-expanded={isExpanded}
                          className="ef-tool !min-w-[28px] !min-h-[30px] !px-1 shrink-0"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {/* Expanded Subtask Detail Drawer */}
                      {isExpanded && (
                        <div className="mt-2.5 pt-2.5 border-t border-border/30 space-y-2 text-[11.5px]">
                          <textarea
                            rows={2}
                            value={task.description}
                            onChange={(e) =>
                              updateSubtask(node.id, task.id, {
                                description: e.target.value,
                              })
                            }
                            placeholder="Mô tả chi tiết nhiệm vụ..."
                            className="w-full rounded-control bg-sidebar border border-border/35 px-2 py-1 text-content-secondary placeholder:text-content-muted focus:outline-none focus:border-accent-pink resize-none"
                          />

                          <label className="flex items-center gap-2 text-content-secondary">
                            <input
                              type="checkbox"
                              checked={task.required ?? false}
                              onChange={(e) =>
                                updateSubtask(node.id, task.id, { required: e.target.checked })
                              }
                            />{' '}
                            Nhiệm vụ bắt buộc
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-[10.5px] text-content-muted block mb-0.5">
                                Hạn chót (Deadline)
                              </label>
                              <div className="flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-content-muted shrink-0" />
                                <input
                                  type="date"
                                  value={task.deadline ?? ''}
                                  onChange={(e) =>
                                    updateSubtask(node.id, task.id, {
                                      deadline: e.target.value || null,
                                    })
                                  }
                                  className="w-full rounded bg-sidebar border border-border/35 px-1.5 py-0.5 text-[11px] text-content-primary"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="text-[10.5px] text-content-muted block mb-0.5">
                                Dự kiến (phút)
                              </label>
                              <div className="flex items-center gap-1">
                                <Clock className="w-3 h-3 text-content-muted shrink-0" />
                                <input
                                  type="number"
                                  min={1}
                                  value={task.estimatedMinutes ?? ''}
                                  onChange={(e) =>
                                    updateSubtask(node.id, task.id, {
                                      estimatedMinutes: e.target.value
                                        ? Number(e.target.value)
                                        : null,
                                    })
                                  }
                                  placeholder="45"
                                  className="w-full rounded bg-sidebar border border-border/35 px-1.5 py-0.5 text-[11px] text-content-primary"
                                />
                              </div>
                            </div>
                          </div>

                          <div>
                            <label className="text-[10.5px] text-content-muted block mb-0.5">
                              Link tài liệu
                            </label>
                            <input
                              type="url"
                              value={task.referenceUrl}
                              onChange={(e) =>
                                updateSubtask(node.id, task.id, {
                                  referenceUrl: e.target.value,
                                })
                              }
                              placeholder="https://... hoặc trang tài liệu"
                              className="w-full rounded bg-sidebar border border-border/35 px-2 py-1 text-[11px] text-content-primary"
                            />
                          </div>

                          <div>
                            <label className="text-[10.5px] text-content-muted block mb-0.5">
                              Ghi chú
                            </label>
                            <textarea
                              rows={2}
                              value={task.notes}
                              onChange={(e) =>
                                updateSubtask(node.id, task.id, {
                                  notes: e.target.value,
                                })
                              }
                              placeholder="Công thức, lưu ý, lỗi thường gặp..."
                              className="w-full rounded bg-sidebar border border-border/35 px-2 py-1 text-[11px] text-content-secondary resize-none"
                            />
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1">
                            {otherNodes.length > 0 && (
                              <select
                                defaultValue=""
                                onChange={(e) => {
                                  const dest = e.target.value;
                                  if (dest) {
                                    moveSubtaskToNode(node.id, task.id, dest);
                                    pushToast({
                                      kind: 'info',
                                      title: 'Đã chuyển nhiệm vụ sang node khác',
                                    });
                                  }
                                }}
                                className="rounded bg-sidebar border border-border/40 px-2 py-1 text-[11px] text-content-secondary max-w-[170px]"
                              >
                                <option value="">Chuyển sang node...</option>
                                {otherNodes.map((on) => (
                                  <option key={on.id} value={on.id}>
                                    {on.title}
                                  </option>
                                ))}
                              </select>
                            )}

                            <div className="flex items-center gap-1.5 ml-auto">
                              <button
                                type="button"
                                onClick={() => duplicateSubtask(node.id, task.id)}
                                className="px-2 py-1 rounded bg-elevated/50 hover:bg-elevated text-[11px] text-content-secondary hover:text-content-primary"
                              >
                                Nhân bản
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteSubtask(node.id, task.id)}
                                className="px-2 py-1 rounded bg-status-error/15 hover:bg-status-error/25 text-[11px] text-status-error"
                              >
                                Xóa
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                }}
              />
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DEPENDENCIES (PREREQUISITES & DEPENDENTS) */}
      {activeTab === 'dependencies' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
          {/* Prerequisites */}
          <div className="space-y-2">
            <div className="font-semibold text-content-primary flex items-center justify-between">
              <span>Điều kiện tiên quyết</span>
              <span className="text-content-muted">{incomingEdges.length}</span>
            </div>

            {incomingEdges.length === 0 ? (
              <div className="rounded-control bg-canvas/60 border border-border/30 p-3 text-content-muted">
                Không có điều kiện tiên quyết — có thể bắt đầu ngay.
              </div>
            ) : (
              <div className="space-y-1.5">
                {incomingEdges.map((edge) => (
                  <EdgeEditor
                    key={edge.id}
                    edge={edge}
                    peer={edge.sourceNodeId}
                    onFocus={onFocusNode}
                  />
                ))}
              </div>
            )}

            <div className="flex items-center gap-1.5 pt-1">
              <select
                value={prereqCandidate}
                onChange={(e) => setPrereqCandidate(e.target.value)}
                className="flex-1 min-w-0 rounded-control bg-canvas border border-border/40 px-2 py-1.5 text-xs text-content-primary"
              >
                <option value="">+ Chọn node tiên quyết...</option>
                {otherNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!prereqCandidate}
                onClick={() => {
                  if (!prereqCandidate) return;
                  const res = addDependencyEdge(prereqCandidate, node.id);
                  if (!res.ok) {
                    pushToast({
                      kind: 'error',
                      title: 'Không thể thêm tiên quyết',
                      description: res.messageVi,
                    });
                  } else {
                    setPrereqCandidate('');
                  }
                }}
                className="px-3 py-1.5 rounded-control ef-gradient-primary text-white font-medium disabled:opacity-40"
              >
                Thêm
              </button>
            </div>
          </div>

          {/* Dependents */}
          <div className="space-y-2 pt-3 border-t border-border/30">
            <div className="font-semibold text-content-primary flex items-center justify-between">
              <span>Node phụ thuộc (Mở khóa tiếp theo)</span>
              <span className="text-content-muted">{outgoingEdges.length}</span>
            </div>

            {outgoingEdges.length === 0 ? (
              <div className="rounded-control bg-canvas/60 border border-border/30 p-3 text-content-muted">
                Chưa có nhánh phụ thuộc nào phía sau node này.
              </div>
            ) : (
              <div className="space-y-1.5">
                {outgoingEdges.map((edge) => (
                  <EdgeEditor
                    key={edge.id}
                    edge={edge}
                    peer={edge.targetNodeId}
                    onFocus={onFocusNode}
                  />
                ))}
              </div>
            )}

            <div className="flex items-center gap-1.5 pt-1">
              <select
                value={depCandidate}
                onChange={(e) => setDepCandidate(e.target.value)}
                className="flex-1 min-w-0 rounded-control bg-canvas border border-border/40 px-2 py-1.5 text-xs text-content-primary"
              >
                <option value="">+ Chọn node phụ thuộc...</option>
                {otherNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!depCandidate}
                onClick={() => {
                  if (!depCandidate) return;
                  const res = addDependencyEdge(node.id, depCandidate);
                  if (!res.ok) {
                    pushToast({
                      kind: 'error',
                      title: 'Không thể thêm phụ thuộc',
                      description: res.messageVi,
                    });
                  } else {
                    setDepCandidate('');
                  }
                }}
                className="px-3 py-1.5 rounded-control ef-gradient-primary text-white font-medium disabled:opacity-40"
              >
                Thêm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: REFERENCES & NOTES */}
      {activeTab === 'docs' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          <div className="space-y-1.5">
            <label className="font-semibold text-content-primary block">
              Tài liệu & Chỉ mục trang sách
            </label>
            <textarea
              rows={2}
              value={node.referencesText}
              onChange={(e) => updateNode(node.id, { referencesText: e.target.value })}
              placeholder="Ví dụ: Note Bài 00 trang 11–38; Bài 05 trang 10–37..."
              className="w-full rounded-control bg-canvas/85 border border-border/40 px-3 py-2 text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent-pink resize-none"
            />
          </div>

          {/* Structured Reference Links */}
          <div className="space-y-2">
            <div className="font-semibold text-content-primary flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-accent-pink" />
              <span>Liên kết tài liệu đính kèm</span>
            </div>

            {node.references.length > 0 && (
              <div className="space-y-1.5">
                {node.references.map((ref) => (
                  <div
                    key={ref.id}
                    className="rounded-control bg-canvas/85 border border-border/40 px-2.5 py-2 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-content-primary flex items-center gap-1.5">
                        <span className="truncate">{ref.title}</span>
                        {ref.url && /^https?:\/\//i.test(ref.url) && (
                          <a
                            href={ref.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-accent-pink hover:underline shrink-0"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      {ref.note && (
                        <div className="text-[11px] text-content-secondary mt-0.5">
                          {ref.note}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeNodeReferenceLink(node.id, ref.id)}
                      className="text-content-muted hover:text-status-error p-0.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-card bg-canvas/70 border border-border/35 p-2.5 space-y-1.5">
              <input
                type="text"
                value={newRefTitle}
                onChange={(e) => setNewRefTitle(e.target.value)}
                placeholder="Tên tài liệu / bài giảng..."
                className="w-full rounded bg-sidebar border border-border/35 px-2 py-1 text-content-primary"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={newRefUrl}
                  onChange={(e) => setNewRefUrl(e.target.value)}
                  placeholder="URL (tùy chọn)"
                  className="rounded bg-sidebar border border-border/35 px-2 py-1 text-content-primary"
                />
                <input
                  type="text"
                  value={newRefNote}
                  onChange={(e) => setNewRefNote(e.target.value)}
                  placeholder="Trang / ghi chú ngắn"
                  className="rounded bg-sidebar border border-border/35 px-2 py-1 text-content-primary"
                />
              </div>
              <button
                type="button"
                disabled={!newRefTitle.trim()}
                onClick={() => {
                  addNodeReferenceLink(node.id, {
                    title: newRefTitle,
                    url: newRefUrl,
                    note: newRefNote,
                  });
                  setNewRefTitle('');
                  setNewRefUrl('');
                  setNewRefNote('');
                }}
                className="w-full py-1.5 rounded bg-elevated/75 hover:bg-elevated text-content-primary font-medium disabled:opacity-40"
              >
                + Đính kèm tài liệu
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-content-primary block">
              Ghi chú học tập / Triển khai
            </label>
            <textarea
              rows={8}
              value={node.notes}
              onChange={(e) => updateNode(node.id, { notes: e.target.value })}
              placeholder="Ghi chú kiến thức trọng tâm, công thức, kế hoạch ôn tập..."
              className="w-full rounded-control bg-canvas/85 border border-border/40 px-3 py-2 text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent-pink leading-relaxed"
            />
          </div>
        </div>
      )}
    </aside>
  );
};

function EdgeEditor({
  edge,
  peer,
  onFocus,
}: {
  edge: DependencyEdgeRecord;
  peer: string;
  onFocus?: (id: string) => void;
}) {
  const title = useWorkspaceStore((s) => s.nodesById[peer]?.title);
  const result = useWorkspaceStore((s) => s.projectProgress.edgeResults.get(edge.id));
  const update = useWorkspaceStore((s) => s.updateDependencyEdge);
  const remove = useWorkspaceStore((s) => s.removeDependencyEdge);
  const mode = useWorkspaceStore((s) => s.activeProject?.dependencyMode);
  if (!result) return null;
  return (
    <div className="bg-canvas/85 rounded-control border border-border/40 p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className="truncate font-semibold hover:text-accent-pink"
          onClick={() => onFocus?.(peer)}
        >
          {title}
        </button>
        <button
          type="button"
          title="Gỡ phụ thuộc"
          className="p-1 text-content-muted hover:text-status-error"
          onClick={() => remove(edge.id)}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="flex gap-1 text-[11px] flex-wrap">
        <select
          className="bg-sidebar p-1 rounded flex-1 min-w-0"
          aria-label="Loại phụ thuộc"
          value={edge.dependencyType ?? ''}
          onChange={(e) =>
            update(edge.id, { dependencyType: (e.target.value as DependencyMode) || null })
          }
        >
          <option value="">Theo dự án ({mode === 'soft' ? 'mềm' : 'cứng'})</option>
          <option value="soft">Mềm · Khuyến nghị</option>
          <option value="hard">Cứng · Bắt buộc</option>
        </select>
        <select
          className="bg-sidebar p-1 rounded flex-1 min-w-0"
          aria-label="Điều kiện hoàn thành"
          value={edge.requirement ?? 'all'}
          onChange={(e) =>
            update(edge.id, {
              requirement: e.target.value as CompletionRequirement,
              threshold: 80,
            })
          }
        >
          {Object.entries(ruleNames).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        {edge.requirement === 'threshold' && (
          <label>
            <input
              className="w-12 rounded bg-sidebar p-1"
              aria-label="Ngưỡng phần trăm"
              type="number"
              min={1}
              max={100}
              key={edge.threshold}
              defaultValue={edge.threshold ?? 80}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              onBlur={(e) => {
                if (e.target.validity.valid && e.target.value)
                  update(edge.id, { threshold: e.target.valueAsNumber });
                else e.target.value = String(edge.threshold);
              }}
            />{' '}
            %
          </label>
        )}
      </div>
      <p className={result.satisfied ? 'text-status-success' : 'text-status-warning'}>
        {result.detail}
      </p>
    </div>
  );
}
