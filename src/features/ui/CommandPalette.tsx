import { searchKey } from '@/features/ui/searchEngine';
import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CheckSquare,
  FolderKanban,
  GitFork,
  LayoutDashboard,
  Maximize2,
  Network,
  Plus,
  Search,
  Settings,
  Sparkles,
} from 'lucide-react';
import clsx from 'clsx';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';

import { useUIStore } from './useUIStore';

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  action: () => void;
}

export const CommandPalette: React.FC = () => {
  const open = useUIStore((s) => s.commandPaletteOpen);
  const setOpen = useUIStore((s) => s.setCommandPaletteOpen);
  const setActiveView = useUIStore((s) => s.setActiveView);
  const setCreateProjectModalOpen = useUIStore((s) => s.setCreateProjectModalOpen);
  const setAiImportModalOpen = useUIStore((s) => s.setAiImportModalOpen);
  const requestFitView = useUIStore((s) => s.requestFitView);

  const projects = useWorkspaceStore((s) => s.projects);
  const nodeIds = useWorkspaceStore((s) => s.nodeIds);
  const nodesById = useWorkspaceStore((s) => s.nodesById);
  const createNode = useWorkspaceStore((s) => s.createNode);
  const applyAutoLayout = useWorkspaceStore((s) => s.applyAutoLayout);
  const switchProject = useWorkspaceStore((s) => s.switchProject);

  const requestNodeFocus = useUIStore((s) => s.requestNodeFocus);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  const commands: CommandItem[] = useMemo(() => {
    const list: CommandItem[] = [
      {
        id: 'cmd-new-node',
        group: 'Thao tác nhanh',
        label: 'Tạo Node mới trên Roadmap',
        hint: 'Ctrl+N',
        icon: Plus,
        action: () => {
          setActiveView('roadmap');
          createNode();
        },
      },
      {
        id: 'cmd-sync',
        group: 'Thao tác nhanh',
        label: 'Sửa bằng AI / Markdown',
        icon: Sparkles,
        action: () => setAiImportModalOpen(true, true),
      },
      {
        id: 'cmd-ai-import',
        group: 'Thao tác nhanh',
        label: 'AI Import JSON / Markdown Roadmap',
        icon: Sparkles,
        action: () => setAiImportModalOpen(true),
      },
      {
        id: 'cmd-new-project',
        group: 'Thao tác nhanh',
        label: 'Tạo dự án mới / Chọn từ Template',
        icon: FolderKanban,
        action: () => setCreateProjectModalOpen(true),
      },
      {
        id: 'cmd-auto-layout',
        group: 'Thao tác nhanh',
        label: 'Auto Layout đồ thị (Từ trên xuống)',
        icon: GitFork,
        action: () => {
          setActiveView('roadmap');
          applyAutoLayout('TB');
        },
      },
      {
        id: 'cmd-fit-view',
        group: 'Thao tác nhanh',
        label: 'Thu phóng vừa khung hình (Zoom to Fit)',
        icon: Maximize2,
        action: () => {
          setActiveView('roadmap');
          requestFitView();
        },
      },
      {
        id: 'nav-dashboard',
        group: 'Điều hướng',
        label: 'Mở màn hình Tổng quan',
        icon: LayoutDashboard,
        action: () => setActiveView('dashboard'),
      },
      {
        id: 'nav-roadmap',
        group: 'Điều hướng',
        label: 'Mở màn hình Roadmap Canvas',
        icon: Network,
        action: () => setActiveView('roadmap'),
      },
      {
        id: 'nav-tasks',
        group: 'Điều hướng',
        label: 'Mở danh sách Nhiệm vụ',
        icon: CheckSquare,
        action: () => setActiveView('tasks'),
      },
      {
        id: 'nav-stats',
        group: 'Điều hướng',
        label: 'Mở màn hình Thống kê',
        icon: BarChart3,
        action: () => setActiveView('stats'),
      },
      {
        id: 'nav-settings',
        group: 'Điều hướng',
        label: 'Mở Cài đặt & Sao lưu',
        icon: Settings,
        action: () => setActiveView('settings'),
      },
    ];

    for (const id of nodeIds) {
      const n = nodesById[id];
      if (!n) continue;
      list.push({
        id: `node-${id}`,
        group: 'Node trong dự án',
        label: n.title,
        hint: 'Xem chi tiết',
        icon: Network,
        action: () => {
          requestNodeFocus(id);
        },
      });
    }

    for (const p of projects.filter((x) => !x.isArchived && !x.isTemplate)) {
      list.push({
        id: `proj-${p.id}`,
        group: 'Chuyển dự án',
        label: p.name,
        hint: `${p.completedSubtasks}/${p.totalSubtasks}`,
        icon: FolderKanban,
        action: async () => {
          if (!(await switchProject(p.id))) return;
          setActiveView('roadmap');
        },
      });
    }

    const q = searchKey(query);
    if (!q) return list.slice(0, 18);
    return list.filter((c) => searchKey(c.label).includes(q) || searchKey(c.group).includes(q));
  }, [
    query,
    nodeIds,
    nodesById,
    projects,
    createNode,
    applyAutoLayout,
    switchProject,
    requestNodeFocus,
    setActiveView,
    setAiImportModalOpen,
    setCreateProjectModalOpen,
    requestFitView,
  ]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] bg-black/55 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
    >
      <div className="w-full max-w-xl rounded-panel bg-sidebar border border-border/60 overflow-hidden">
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-border/35">
          <Search className="w-4 h-4 text-accent-pink shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setOpen(false);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => (commands.length > 0 ? (i + 1) % commands.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) =>
                  commands.length > 0 ? (i - 1 + commands.length) % commands.length : 0
                );
              } else if (e.key === 'Enter' && commands[activeIndex]) {
                e.preventDefault();
                commands[activeIndex].action();
                setOpen(false);
              }
            }}
            placeholder="Tìm lệnh, node, dự án hoặc điều hướng..."
            className="flex-1 bg-transparent text-sm text-content-primary placeholder:text-content-muted focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 rounded bg-canvas border border-border/45 font-mono text-[10.5px] text-content-muted">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-0.5 text-xs">
          {commands.length === 0 ? (
            <div className="py-6 text-center text-content-muted">
              Không tìm thấy lệnh hoặc đối tượng phù hợp.
            </div>
          ) : (
            commands.map((cmd, idx) => {
              const Icon = cmd.icon;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    cmd.action();
                    setOpen(false);
                  }}
                  className={clsx(
                    'w-full px-3 py-2 rounded-control flex items-center justify-between gap-3 text-left transition-colors duration-fast',
                    idx === activeIndex
                      ? 'bg-elevated text-content-primary'
                      : 'text-content-secondary hover:bg-elevated/45'
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 text-accent-pink shrink-0" />
                    <span className="truncate font-medium">{cmd.label}</span>
                  </div>
                  <span className="text-[11px] text-content-muted shrink-0">
                    {cmd.hint ?? cmd.group}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
