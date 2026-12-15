import React from 'react';
import {
  BarChart3,
  CheckSquare,
  FolderKanban,
  LayoutDashboard,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  FileInput,
  Search,
  Waypoints,
  Star,
  ChevronDown,
  CheckCircle2,
  Circle,
  CircleDot,
  Lock,
  PauseCircle,
} from 'lucide-react';
import clsx from 'clsx';
import type { AppViewId } from '@/shared/types/domain';
import { NODE_COLOR_TOKENS } from '@/features/theme/themeConfig';
import { useSettingsStore } from '@/features/settings/useSettingsStore';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';

import { useInspectorStore } from '@/features/graph/useInspectorStore';
import { DynamicIcon } from './DynamicIcon';
import { useUIStore } from './useUIStore';

const NAV_ITEMS: Array<{
  id: AppViewId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'roadmap', label: 'Roadmap', icon: Network },
  { id: 'tasks', label: 'Nhiệm vụ', icon: CheckSquare },
  { id: 'projects', label: 'Dự án', icon: FolderKanban },
  { id: 'stats', label: 'Thống kê', icon: BarChart3 },
  { id: 'settings', label: 'Cài đặt', icon: Settings },
];

const OutlineRow = React.memo(function OutlineRow({ id }: { id: string }) {
  const title = useWorkspaceStore((s) => s.nodesById[id]?.title);
  const metric = useWorkspaceStore((s) => s.nodeMetricsById[id]);
  const selected = useInspectorStore((s) => s.selectedNodeId === id);
  const go = useUIStore((s) => s.requestNodeFocus);
  if (!metric || !title) return null;
  const status = metric.effectiveStatus;
  const Icon = metric.isCompleted
    ? CheckCircle2
    : metric.dependency.isHardBlocked
      ? Lock
      : status === 'on_hold'
        ? PauseCircle
        : status === 'in_progress'
          ? CircleDot
          : Circle;
  return (
    <button
      className="ef-outline-row"
      aria-current={selected ? 'location' : undefined}
      title={title + ' · ' + metric.percent + '%'}
      onClick={() => go(id)}
    >
      <Icon
        size={15}
        className={clsx(
          'shrink-0',
          metric.isCompleted
            ? 'text-status-success'
            : metric.dependency.isHardBlocked
              ? 'text-status-warning'
              : status === 'in_progress'
                ? 'text-accent-pink'
                : 'text-content-muted/65'
        )}
      />
      <span className="truncate">{title}</span>
      {metric.percent > 0 && !metric.isCompleted && (
        <span className="ml-auto text-xs tabular-nums text-content-muted">
          {metric.percent}%
        </span>
      )}
    </button>
  );
});

function Outline() {
  const ids = useWorkspaceStore((s) => s.nodeIds);
  const [open, setOpen] = React.useState(true);
  if (!ids.length) return null;
  return (
    <nav className="mt-4 pt-2 border-t border-border/25" aria-label="Mục lục">
      <button className="ef-section" onClick={() => setOpen(!open)} aria-expanded={open}>
        <ChevronDown size={15} className={!open ? ' -rotate-90' : ''} />
        Mục lục <span className="ml-auto tabular-nums">{ids.length}</span>
      </button>
      {open && ids.map((id) => <OutlineRow key={id} id={id} />)}
    </nav>
  );
}

export const Sidebar: React.FC = () => {
  const savedCollapsed = useSettingsStore((s) => s.settings.sidebarCollapsed);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const activeView = useUIStore((s) => s.activeView);
  const inspectorOpen = useInspectorStore((s) => s.isOpen);
  const [narrow, setNarrow] = React.useState(() => window.innerWidth <= 1100);
  const [keepOpen, setKeepOpen] = React.useState(false);
  React.useEffect(() => {
    const resize = () => setNarrow(window.innerWidth <= 1100);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const compact = narrow && activeView === 'roadmap' && inspectorOpen;
  React.useEffect(() => {
    if (!compact) setKeepOpen(false);
  }, [compact]);
  const collapsed = savedCollapsed || (compact && !keepOpen);
  const toggleSidebar = () => {
    if (compact) {
      setKeepOpen(collapsed);
      if (savedCollapsed) updateSettings({ sidebarCollapsed: false });
    } else updateSettings({ sidebarCollapsed: !savedCollapsed });
  };
  const setActiveView = useUIStore((s) => s.setActiveView);
  const setCreateProjectModalOpen = useUIStore((s) => s.setCreateProjectModalOpen);
  const setAiImportModalOpen = useUIStore((s) => s.setAiImportModalOpen);

  const projects = useWorkspaceStore((s) => s.projects);
  const activeProjectId = useWorkspaceStore((s) => s.activeProject?.id ?? null);
  const switchProject = useWorkspaceStore((s) => s.switchProject);
  const saveStatus = useWorkspaceStore((s) => s.saveStatus);
  const backendName = useWorkspaceStore((s) => s.backendName);

  const recentProjects = React.useMemo(
    () => projects.filter((p) => !p.isArchived && !p.isTemplate).slice(0, 6),
    [projects]
  );

  const [showRecent, setShowRecent] = React.useState(false);
  const [hideRecent, setHideRecent] = React.useState(false);
  const outline = activeView === 'roadmap' && !collapsed;
  const openCommands = useUIStore((s) => s.setCommandPaletteOpen);
  const status = {
    saved: 'Đã lưu trên máy',
    saving: 'Đang lưu…',
    unsaved: 'Chưa lưu',
    error: 'Lỗi lưu dữ liệu',
  }[saveStatus];
  const navigation = ({ id, label, icon: Icon }: (typeof NAV_ITEMS)[number]) => (
    <button
      key={id}
      className="ef-nav"
      title={label}
      aria-label={label}
      aria-current={activeView === id ? 'page' : undefined}
      onClick={() => setActiveView(id)}
    >
      <Icon className="w-[18px] h-[18px]" />
      <span>{label}</span>
    </button>
  );
  const toggle = collapsed ? 'Mở thanh bên' : 'Thu gọn thanh bên';
  return (
    <aside
      className={clsx(
        'flex flex-col shrink-0 h-full bg-sidebar border-r border-border/25',
        collapsed ? 'ef-rail w-[62px] px-2' : 'w-[242px] px-3'
      )}
    >
      <div className="h-[64px] shrink-0 flex items-center justify-between px-1">
        {!collapsed && (
          <div className="flex items-center gap-2.5 font-semibold text-[18px] tracking-tight">
            <Waypoints className="text-accent-pink" size={25} />
            Elnope Flow
          </div>
        )}
        <button className="ef-tool" title={toggle} aria-label={toggle} onClick={toggleSidebar}>
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto pb-2">
        <button
          className="ef-nav bg-elevated/45 text-sm mb-3"
          aria-label="Tìm nhanh"
          title="Tìm nhanh (Ctrl+K)"
          onClick={() => openCommands(true)}
        >
          <Search size={17} />
          <span>Tìm nhanh</span>
          {!collapsed && (
            <kbd className="ml-auto font-sans text-content-muted text-xs">Ctrl K</kbd>
          )}
        </button>
        <nav className="space-y-0.5" aria-label="Điều hướng">
          {NAV_ITEMS.filter((item) => item.id !== 'settings').map(navigation)}
        </nav>
        {outline && <Outline />}
        <div className="border-t border-border/25 mt-4 pt-2">
          {!collapsed && recentProjects.length > 0 && (
            <button
              className="ef-section"
              aria-expanded={outline ? showRecent : !hideRecent}
              onClick={() =>
                outline ? setShowRecent(!showRecent) : setHideRecent(!hideRecent)
              }
            >
              <ChevronDown
                size={15}
                className={(outline ? showRecent : !hideRecent) ? '' : '-rotate-90'}
              />
              Dự án gần đây
            </button>
          )}
          {(collapsed || (outline ? showRecent : !hideRecent)) &&
            recentProjects.map((proj) => {
              const color = NODE_COLOR_TOKENS[proj.color] ?? NODE_COLOR_TOKENS.purple;
              const current = proj.id === activeProjectId;
              return (
                <button
                  key={proj.id}
                  title={proj.name}
                  aria-label={proj.name}
                  onClick={async () => {
                    if (!current && !(await switchProject(proj.id))) return;
                    setActiveView('roadmap');
                  }}
                  className={clsx(
                    'flex w-full items-center gap-2.5 rounded-control px-2 py-2.5 text-left text-sm hover:bg-elevated',
                    current && 'bg-elevated/50',
                    collapsed && 'justify-center'
                  )}
                >
                  <span
                    className="p-1.5 rounded-md shrink-0"
                    style={{ color: color.borderVar, background: color.tintVar }}
                  >
                    <DynamicIcon name={proj.icon} className="w-4 h-4" />
                  </span>
                  {!collapsed && (
                    <span className="line-clamp-2 break-words">
                      {proj.isFavorite && (
                        <Star size={12} className="inline mr-1 text-status-warning" />
                      )}
                      {proj.name}
                    </span>
                  )}
                </button>
              );
            })}
          <button
            className="ef-nav text-sm"
            title="Tạo dự án"
            aria-label="Tạo dự án"
            onClick={() => setCreateProjectModalOpen(true)}
          >
            <Plus size={18} />
            <span>Tạo dự án</span>
          </button>
          <button
            className="ef-nav text-sm"
            title="Nhập JSON"
            aria-label="Nhập JSON"
            onClick={() => setAiImportModalOpen(true)}
          >
            <FileInput size={18} />
            <span>Nhập JSON</span>
          </button>
        </div>
      </div>
      <footer className="border-t border-border/25 py-2">
        {NAV_ITEMS.filter((item) => item.id === 'settings').map(navigation)}
        <div
          role="status"
          title={status + ' · ' + backendName}
          className={clsx(
            'flex gap-2.5 items-center text-content-muted text-xs py-2 px-4',
            collapsed && 'justify-center'
          )}
        >
          <span
            className={clsx(
              'h-2 w-2 shrink-0 rounded-full',
              saveStatus === 'saved'
                ? 'bg-status-success'
                : saveStatus === 'error'
                  ? 'bg-status-error'
                  : 'bg-status-warning'
            )}
          />
          <span className={collapsed ? 'sr-only' : ''}>{status}</span>
        </div>
      </footer>
    </aside>
  );
};
