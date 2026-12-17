import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime } from '@/features/persistence/persistenceService';
import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Pencil,
  ArrowDown,
  ArrowRight,
  Download,
  FolderOpen,
  GitFork,
  Plus,
  Redo2,
  Save,
  Search,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react';

import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';
import { useSettingsStore } from '@/features/settings/useSettingsStore';
import {
  exportProjectGraphToPngBlob,
  exportProjectGraphToSvg,
  exportProjectToMarkdown,
  exportProjectToSchemaJson,
  triggerBrowserDownload,
} from '@/features/import-export/exportEngine';
import { useUIStore } from './useUIStore';

export const TopToolbar: React.FC = () => {
  const activeProject = useWorkspaceStore((s) => s.activeProject);
  const progress = useWorkspaceStore((s) => s.projectProgress);
  const canUndo = useWorkspaceStore((s) => s.past.length > 0);
  const canRedo = useWorkspaceStore((s) => s.future.length > 0);
  const saveStatus = useWorkspaceStore((s) => s.saveStatus);

  const undo = useWorkspaceStore((s) => s.undo);
  const redo = useWorkspaceStore((s) => s.redo);
  const createNode = useWorkspaceStore((s) => s.createNode);
  const applyAutoLayout = useWorkspaceStore((s) => s.applyAutoLayout);
  const renameProject = useWorkspaceStore((s) => s.renameProject);
  const updateActiveProjectMeta = useWorkspaceStore((s) => s.updateActiveProjectMeta);
  const exportActiveBundle = useWorkspaceStore((s) => s.exportActiveBundle);
  const saveNow = useWorkspaceStore((s) => s.saveNow);

  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const activeView = useUIStore((s) => s.activeView);
  const setActiveView = useUIStore((s) => s.setActiveView);
  const setCanvasSearchOpen = useUIStore((s) => s.setCanvasSearchOpen);
  const openImport = useUIStore((s) => s.setAiImportModalOpen);
  const pushToast = useUIStore((s) => s.pushToast);

  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [menu, setMenu] = useState<'layout' | 'options' | null>(null);
  const canvasMenuOpen = menu !== null;
  useEffect(() => {
    setMenu(null);
    setEditingTitle(false);
  }, [activeProject?.id, activeView]);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!canvasMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setMenu(null);
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMenu(null);
      }
    };
    document.addEventListener('keydown', key, true);
    document.addEventListener('mousedown', onDocClick);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', key, true);
    };
  }, [canvasMenuOpen]);

  const handleStartRename = () => {
    if (!activeProject) return;
    setDraftTitle(activeProject.name);
    setEditingTitle(true);
  };

  const handleCommitRename = () => {
    if (activeProject && draftTitle.trim()) {
      void renameProject(activeProject.id, draftTitle.trim());
    }
    setEditingTitle(false);
  };

  const handleCreateNode = () => {
    if (!activeProject) return;
    if (activeView !== 'roadmap') setActiveView('roadmap');
    createNode();
  };

  const handleAutoLayout = async (dir: 'TB' | 'LR') => {
    if (!activeProject) return;
    if (activeView !== 'roadmap') setActiveView('roadmap');
    setMenu(null);
    if (!(await applyAutoLayout(dir))) return;
    pushToast({
      kind: 'info',
      title:
        dir === 'TB' ? 'Đã bố trí đồ thị từ trên xuống' : 'Đã bố trí đồ thị từ trái sang phải',
    });
  };

  const handleExport = async (format: 'json' | 'md' | 'svg' | 'png', editable = false) => {
    const bundle = exportActiveBundle();
    if (!bundle) return;
    let path: string | undefined;
    const saveExport = async (name: string, content: string | Blob, mime?: string) => {
      if (!isTauriRuntime()) return triggerBrowserDownload(name, content, mime);
      const bytes = Array.from(new Uint8Array(await new Blob([content]).arrayBuffer()));
      path = await invoke<string>('save_plan_export', { name, bytes });
    };
    const slug =
      bundle.project.name
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-|-$/g, '') || 'roadmap';

    try {
      if (format === 'json') {
        await saveExport(`${slug}.elnope.json`, exportProjectToSchemaJson(bundle));
      } else if (format === 'md') {
        await saveExport(
          `${slug}${editable ? '-sync' : ''}.md`,
          exportProjectToMarkdown(bundle, { includeAnchors: editable }),
          'text/markdown;charset=utf-8'
        );
      } else if (format === 'svg') {
        await saveExport(
          `${slug}.svg`,
          exportProjectGraphToSvg(bundle),
          'image/svg+xml;charset=utf-8'
        );
      } else if (format === 'png') {
        const blob = await exportProjectGraphToPngBlob(bundle);
        await saveExport(`${slug}.png`, blob, 'image/png');
      }
      pushToast({
        kind: 'success',
        title: `Đã xuất tệp ${format.toUpperCase()} thành công`,
        description: path,
      });
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Xuất tệp thất bại',
        description: err instanceof Error ? err.message : String(err),
      });
    }
    setMenu(null);
  };

  const roadmap = activeView === 'roadmap';
  return (
    <header className="h-[64px] px-5 bg-main border-b border-border/30 flex items-center gap-3 shrink-0">
      {activeProject ? (
        <>
          <div className="min-w-0 flex-1">
            {editingTitle ? (
              <input
                autoFocus
                className="bg-canvas rounded px-2 py-1 w-full max-w-lg"
                aria-label="Tên dự án"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onBlur={handleCommitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') setEditingTitle(false);
                }}
              />
            ) : (
              <button
                className="group flex items-center gap-2 max-w-full text-[16px] font-semibold"
                onClick={handleStartRename}
                title={activeProject.name + ' · Đổi tên dự án'}
              >
                <span className="truncate">{activeProject.name}</span>
                <Pencil
                  size={14}
                  className="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 text-content-muted shrink-0"
                />
              </button>
            )}
            <button
              onClick={() => setActiveView('stats')}
              title="Xem thống kê"
              data-testid="toolbar-progress"
              className="flex items-center gap-2 mt-1 text-xs tabular-nums text-content-muted hover:text-content-primary"
            >
              <div
                role="progressbar"
                aria-label="Tiến độ dự án"
                aria-valuenow={progress.percent}
                className="w-[92px] shrink-0 rounded-full h-[5px] bg-border/30 overflow-hidden"
              >
                <div
                  className={
                    progress.percent === 100
                      ? 'bg-status-success h-full'
                      : 'bg-accent-pink h-full'
                  }
                  style={{ width: progress.percent + '%' }}
                />
              </div>
              <span className="truncate">
                {progress.totalSubtasks > 0
                  ? progress.completedSubtasks + '/' + progress.totalSubtasks + ' nhiệm vụ'
                  : 'Tiến độ'}{' '}
                · {progress.percent}%
              </span>
            </button>
          </div>
          <div className="flex items-center gap-1 text-sm">
            {((!settings.autoSave && saveStatus === 'unsaved') || saveStatus === 'error') && (
              <button className="ef-tool" title="Lưu ngay" onClick={() => void saveNow()}>
                <Save size={17} />
                Lưu
              </button>
            )}
            <button
              aria-label="Hoàn tác"
              className="ef-tool"
              title="Hoàn tác (Ctrl+Z)"
              disabled={!canUndo}
              onClick={undo}
            >
              <Undo2 size={18} />
            </button>
            <button
              aria-label="Làm lại"
              className="ef-tool"
              title="Làm lại (Ctrl+Shift+Z)"
              disabled={!canRedo}
              onClick={redo}
            >
              <Redo2 size={18} />
            </button>
            <span className="ef-divider" />
            {roadmap && (
              <button
                className="ef-tool"
                aria-label="Tìm node"
                title="Tìm node (Ctrl+F)"
                onClick={() => setCanvasSearchOpen(true)}
              >
                <Search size={17} />
                <span className="ef-action-label">Tìm node</span>
              </button>
            )}
            <div ref={popoverRef} className="flex items-center gap-1">
              {roadmap && (
                <div className="relative">
                  <button
                    className="ef-tool"
                    aria-label="Bố trí"
                    title="Bố trí tự động"
                    aria-expanded={menu === 'layout'}
                    onClick={() => setMenu(menu === 'layout' ? null : 'layout')}
                  >
                    <GitFork size={17} />
                    <span className="ef-action-label">Bố trí</span>
                    <ChevronDown size={14} />
                  </button>
                  {menu === 'layout' && (
                    <div className="ef-popover w-[195px]">
                      <button
                        className="ef-tool w-full"
                        onClick={() => void handleAutoLayout('TB')}
                      >
                        <ArrowDown size={16} />
                        Từ trên xuống
                      </button>
                      <button
                        className="ef-tool w-full"
                        onClick={() => void handleAutoLayout('LR')}
                      >
                        <ArrowRight size={16} />
                        Từ trái sang phải
                      </button>
                    </div>
                  )}
                </div>
              )}
              <div className="relative">
                <button
                  className="ef-tool"
                  aria-label="Tùy chọn và xuất tệp"
                  title="Tùy chọn và xuất tệp"
                  aria-expanded={menu === 'options'}
                  onClick={() => setMenu(menu === 'options' ? null : 'options')}
                >
                  <SlidersHorizontal size={18} />
                </button>
                {menu === 'options' && (
                  <div className="ef-popover w-[306px] max-h-[75vh] overflow-y-auto">
                    <button
                      className="ef-tool w-full"
                      onClick={() => {
                        setMenu(null);
                        openImport(true, true);
                      }}
                    >
                      Sửa bằng AI / Markdown
                    </button>
                    <div className="px-2 py-1 space-y-2 text-content-secondary">
                      <label className="flex justify-between items-center">
                        Phụ thuộc mặc định
                        <select
                          className="rounded-md p-2 bg-elevated"
                          value={activeProject.dependencyMode}
                          onChange={(e) =>
                            void updateActiveProjectMeta({
                              dependencyMode: e.target.value === 'hard' ? 'hard' : 'soft',
                            })
                          }
                        >
                          <option value="soft">Khuyến nghị</option>
                          <option value="hard">Bắt buộc</option>
                        </select>
                      </label>
                      <p className="text-xs text-content-muted">
                        Các liên kết đã đặt riêng giữ nguyên quy tắc.
                      </p>
                      <label className="flex justify-between items-center">
                        Đường nối
                        <select
                          className="rounded-md p-2 bg-elevated"
                          value={settings.edgeStyle}
                          onChange={(e) =>
                            updateSettings({
                              edgeStyle: e.target.value as typeof settings.edgeStyle,
                            })
                          }
                        >
                          <option value="smoothstep">Gấp khúc</option>
                          <option value="bezier">Cong</option>
                          <option value="straight">Thẳng</option>
                        </select>
                      </label>
                      <label className="flex justify-between py-1.5 cursor-pointer">
                        Lưới chấm
                        <input
                          type="checkbox"
                          checked={settings.canvasGrid}
                          onChange={(e) => updateSettings({ canvasGrid: e.target.checked })}
                        />
                      </label>
                      <label className="flex justify-between py-1.5 cursor-pointer">
                        Bản đồ nhỏ
                        <input
                          type="checkbox"
                          checked={settings.showMinimap}
                          onChange={(e) => updateSettings({ showMinimap: e.target.checked })}
                        />
                      </label>
                    </div>
                    <div className="flex items-center gap-2 p-2 mt-1 border-t border-border/35 font-medium">
                      <Download size={16} />
                      Xuất dự án
                    </div>
                    <div className="grid grid-cols-2">
                      {(['json', 'md', 'png', 'svg'] as const).map((fmt) => (
                        <button
                          key={fmt}
                          className="ef-tool"
                          onClick={() => void handleExport(fmt)}
                        >
                          {fmt === 'md' ? 'Markdown' : fmt.toUpperCase()}
                        </button>
                      ))}
                    </div>
                    <button
                      className="ef-tool w-full"
                      onClick={() => void handleExport('md', true)}
                    >
                      Markdown có mã định danh
                    </button>
                    {isTauriRuntime() && (
                      <button
                        className="ef-tool w-full"
                        onClick={() => {
                          setMenu(null);
                          void invoke('open_plan_exports').catch(() =>
                            pushToast({ kind: 'error', title: 'Không mở được thư mục xuất' })
                          );
                        }}
                      >
                        <FolderOpen size={16} />
                        Mở thư mục đã xuất
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
            {(roadmap || activeView === 'dashboard') && (
              <button className="ef-primary ml-2" onClick={handleCreateNode}>
                <Plus size={18} />
                Thêm node
              </button>
            )}
          </div>
        </>
      ) : (
        <span className="text-content-secondary">Chọn dự án để bắt đầu</span>
      )}
    </header>
  );
};
