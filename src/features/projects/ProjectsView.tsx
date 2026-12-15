import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  BookmarkPlus,
  CopyPlus,
  FolderOpen,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import clsx from 'clsx';
import type { PriorityDefinition, ProjectSummary } from '@/shared/types/domain';
import { NODE_COLOR_TOKENS } from '@/features/theme/themeConfig';
import { BUILTIN_PROJECT_TEMPLATES } from '@/features/import-export/data/projectTemplates';
import { useWorkspaceStore } from './useWorkspaceStore';
import { DynamicIcon } from '@/features/ui/DynamicIcon';
import { Modal } from '@/features/ui/Modal';
import { useUIStore } from '@/features/ui/useUIStore';

export const ProjectsView: React.FC = () => {
  const projects = useWorkspaceStore((s) => s.projects);
  const activeProject = useWorkspaceStore((s) => s.activeProject);

  const switchProject = useWorkspaceStore((s) => s.switchProject);
  const renameProject = useWorkspaceStore((s) => s.renameProject);
  const toggleFavoriteProject = useWorkspaceStore((s) => s.toggleFavoriteProject);
  const toggleArchiveProject = useWorkspaceStore((s) => s.toggleArchiveProject);
  const duplicateProject = useWorkspaceStore((s) => s.duplicateProject);
  const deleteProject = useWorkspaceStore((s) => s.deleteProject);
  const importRoadmapPayload = useWorkspaceStore((s) => s.importRoadmapPayload);
  const updateProjectPriorities = useWorkspaceStore((s) => s.updateProjectPriorities);

  const setActiveView = useUIStore((s) => s.setActiveView);
  const setCreateProjectModalOpen = useUIStore((s) => s.setCreateProjectModalOpen);
  const setAiImportModalOpen = useUIStore((s) => s.setAiImportModalOpen);
  const pushToast = useUIStore((s) => s.pushToast);

  const [filterTab, setFilterTab] = useState<
    'active' | 'favorites' | 'templates' | 'archived' | 'trash'
  >('active');
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<ProjectSummary | null>(null);
  const [renameTarget, setRenameTarget] = useState<ProjectSummary | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [newTierCode, setNewTierCode] = useState('');
  const [newTierDesc, setNewTierDesc] = useState('');

  const organize = useWorkspaceStore((s) => s.organizeProject);
  const [folder, setFolder] = useState('');
  const [moving, setMoving] = useState<ProjectSummary | null>(null);
  const [destination, setDestination] = useState('');
  const folders = Array.from(
    new Set(projects.map((p) => p.settings.folder).filter((x): x is string => !!x))
  ).sort();
  const visibleProjects = useMemo(() => {
    return projects.filter((p) => {
      if (filterTab === 'trash') return !!p.settings.trash;
      if (p.settings.trash) return false;
      if (
        folder &&
        filterTab !== 'templates' &&
        folders.includes(folder) &&
        p.settings.folder !== folder
      )
        return false;
      if (filterTab === 'active') return !p.isArchived && !p.isTemplate;
      if (filterTab === 'favorites') return p.isFavorite && !p.isArchived && !p.isTemplate;
      if (filterTab === 'templates') return p.isTemplate;
      return p.isArchived;
    });
  }, [projects, filterTab, folder, folders]);

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-content-primary">
            Dự án
          </h1>
          <p className="text-sm text-content-muted mt-0.5">
            Mở dự án hoặc tạo lộ trình từ mẫu có sẵn.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAiImportModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-canvas hover:bg-elevated/75 border border-border/50 text-xs font-medium text-content-primary"
          >
            <Sparkles className="w-3.5 h-3.5 text-accent-pink" />
            <span>Nhập JSON / Markdown</span>
          </button>
          <button
            type="button"
            onClick={() => setCreateProjectModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control ef-gradient-primary text-xs font-semibold text-white"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo dự án mới</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center flex-wrap gap-4 border-b border-border/30 text-base">
        {(
          [
            ['active', 'Đang hoạt động'],
            ['favorites', 'Đã ghim'],
            ['templates', 'Thư viện mẫu'],
            ['archived', 'Đã lưu trữ'],
            ['trash', 'Thùng rác'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filterTab === id}
            onClick={() => setFilterTab(id)}
            className={clsx(
              'px-1 py-2.5 border-b-2 font-medium transition-colors duration-fast',
              filterTab === id
                ? 'border-accent-pink text-content-primary'
                : 'border-transparent text-content-muted hover:text-content-primary'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {filterTab !== 'templates' && filterTab !== 'trash' && folders.length > 0 && (
        <select
          aria-label="Lọc thư mục"
          className="bg-canvas text-sm rounded-control px-3 py-2 max-w-full"
          value={folders.includes(folder) ? folder : ''}
          onChange={(e) => setFolder(e.target.value)}
        >
          <option value="">Tất cả thư mục</option>
          {folders.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      )}
      {/* Projects Grid */}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,360px),1fr))] gap-4">
        {visibleProjects.map((proj) => {
          const isCurrent = activeProject?.id === proj.id;
          const pct =
            proj.totalSubtasks > 0
              ? Math.round((proj.completedSubtasks / proj.totalSubtasks) * 100)
              : proj.nodeCount > 0
                ? Math.round((proj.completedManualNodes / proj.nodeCount) * 100)
                : 0;
          const cMeta = NODE_COLOR_TOKENS[proj.color] ?? NODE_COLOR_TOKENS.purple;

          return (
            <div
              key={proj.id}
              className={clsx(
                'rounded-panel bg-sidebar/90 border p-4 flex flex-col justify-between gap-4 transition-colors duration-fast',
                isCurrent ? 'border-accent-pink' : 'border-border/45 hover:border-border/75'
              )}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-9 h-9 rounded-control flex items-center justify-center shrink-0 border"
                      style={{
                        backgroundColor: cMeta.tintVar,
                        borderColor: cMeta.borderVar,
                        color: cMeta.borderVar,
                      }}
                    >
                      <DynamicIcon name={proj.icon} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-content-primary flex items-center gap-1.5">
                        <span className="line-clamp-2" title={proj.name}>
                          {proj.name}
                        </span>
                        {isCurrent && (
                          <span className="shrink-0 px-1.5 py-0.5 rounded bg-accent-pink/20 text-accent-pink text-xs">
                            Đang mở
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-content-muted">
                        {proj.nodeCount} nút · {proj.totalSubtasks} nhiệm vụ ·{' '}
                        {proj.dependencyMode === 'hard'
                          ? 'Phụ thuộc bắt buộc'
                          : 'Phụ thuộc khuyến nghị'}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void toggleFavoriteProject(proj.id)}
                    style={proj.settings.trash ? { display: 'none' } : undefined}
                    disabled={!!proj.settings.trash}
                    aria-pressed={proj.isFavorite}
                    title={proj.isFavorite ? 'Bỏ ghim' : 'Ghim dự án'}
                    className="min-w-[34px] grid place-items-center p-1.5 rounded-control text-content-muted hover:text-status-warning"
                  >
                    <Star
                      className={clsx(
                        'w-4 h-4',
                        proj.isFavorite && 'text-status-warning fill-status-warning'
                      )}
                    />
                  </button>
                </div>

                {!proj.settings.trash && !proj.isTemplate && (
                  <button
                    className="text-xs text-content-secondary hover:text-accent-pink truncate max-w-full"
                    title="Chuyển thư mục"
                    onClick={() => {
                      setMoving(proj);
                      setDestination(proj.settings.folder ?? '');
                    }}
                  >
                    {proj.settings.folder
                      ? 'Thư mục · ' + proj.settings.folder
                      : 'Chọn thư mục'}
                  </button>
                )}
                {proj.description && (
                  <p className="text-xs text-content-secondary line-clamp-2 leading-relaxed">
                    {proj.description}
                  </p>
                )}

                <div>
                  <div className="flex items-center justify-between text-xs text-content-secondary mb-1">
                    <span>
                      {proj.completedSubtasks}/{proj.totalSubtasks} hoàn thành
                    </span>
                    <span className="font-semibold text-content-primary">{pct}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-canvas overflow-hidden">
                    <div
                      className={clsx(
                        'h-full rounded-full',
                        pct === 100 ? 'bg-status-success' : 'ef-gradient-primary'
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Card Actions */}
              <div className="pt-2.5 border-t border-border/30 flex flex-wrap items-center justify-between gap-2">
                {proj.settings.trash ? (
                  <>
                    <button
                      className="ef-tool"
                      onClick={async () => {
                        if (await organize(proj.id, 'restore'))
                          pushToast({ kind: 'success', title: 'Đã khôi phục ' + proj.name });
                      }}
                    >
                      Khôi phục
                    </button>
                    <button
                      className="ef-tool text-status-error"
                      onClick={() => setConfirmDeleteTarget(proj)}
                    >
                      Xóa vĩnh viễn
                    </button>
                  </>
                ) : (
                  <>
                    {proj.isTemplate ? (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!(await duplicateProject(proj.id, false))) return;
                          setActiveView('roadmap');
                          pushToast({
                            kind: 'success',
                            title: 'Đã khởi tạo dự án mới từ mẫu',
                          });
                        }}
                        className="px-3 py-1.5 rounded-control ef-gradient-primary text-xs font-semibold text-white"
                      >
                        Dùng mẫu này
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!(await switchProject(proj.id))) return;
                          setActiveView('roadmap');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-elevated/70 hover:bg-elevated border border-border/50 text-xs font-medium text-content-primary"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-accent-pink" />
                        <span>Mở Roadmap</span>
                      </button>
                    )}

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="Đổi tên"
                        onClick={() => {
                          setRenameTarget(proj);
                          setRenameValue(proj.name);
                        }}
                        className="min-w-[34px] grid place-items-center p-1.5 rounded-control text-content-muted hover:text-content-primary hover:bg-elevated/55"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        title="Nhân bản dự án"
                        onClick={async () => {
                          if (!(await duplicateProject(proj.id, false))) return;
                          pushToast({
                            kind: 'success',
                            title: 'Đã nhân bản dự án',
                          });
                        }}
                        className="min-w-[34px] grid place-items-center p-1.5 rounded-control text-content-muted hover:text-content-primary hover:bg-elevated/55"
                      >
                        <CopyPlus className="w-3.5 h-3.5" />
                      </button>

                      {!proj.isTemplate && (
                        <button
                          type="button"
                          title="Lưu thành mẫu"
                          onClick={async () => {
                            if (!(await duplicateProject(proj.id, true))) return;
                            pushToast({
                              kind: 'success',
                              title: 'Đã lưu vào Thư viện mẫu',
                            });
                          }}
                          className="min-w-[34px] grid place-items-center p-1.5 rounded-control text-content-muted hover:text-content-primary hover:bg-elevated/55"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        title={proj.isArchived ? 'Khôi phục dự án' : 'Lưu trữ dự án'}
                        onClick={() => void toggleArchiveProject(proj.id)}
                        className="min-w-[34px] grid place-items-center p-1.5 rounded-control text-content-muted hover:text-content-primary hover:bg-elevated/55"
                      >
                        {proj.isArchived ? (
                          <ArchiveRestore className="w-3.5 h-3.5 text-status-success" />
                        ) : (
                          <Archive className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        title="Chuyển vào thùng rác"
                        onClick={async () => {
                          if (await organize(proj.id, 'trash'))
                            pushToast({ kind: 'info', title: 'Đã chuyển vào thùng rác' });
                        }}
                        className="min-w-[34px] grid place-items-center p-1.5 rounded-control text-content-muted hover:text-status-error hover:bg-status-error/15"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}

        {/* Builtin Templates inside Templates Tab */}
        {filterTab === 'templates' &&
          BUILTIN_PROJECT_TEMPLATES.map((tpl) => (
            <div
              key={tpl.id}
              className="rounded-panel bg-sidebar/75 border border-border/45 p-4 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="text-xs font-semibold text-accent-pink">
                  Mẫu có sẵn · {tpl.category}
                </div>
                <div className="text-sm font-semibold text-content-primary mt-0.5">
                  {tpl.title}
                </div>
                <p className="text-xs text-content-secondary mt-1.5 leading-relaxed">
                  {tpl.description}
                </p>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-border/30">
                <span className="text-xs text-content-muted">
                  {tpl.payload.nodes.length} nodes mẫu
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    if (
                      !(await importRoadmapPayload(tpl.payload, {
                        switchImmediately: true,
                      }))
                    )
                      return;
                    setActiveView('roadmap');
                    pushToast({
                      kind: 'success',
                      title: `Đã tạo dự án từ "${tpl.title}"`,
                    });
                  }}
                  className="px-3 py-1.5 rounded-control ef-gradient-primary text-xs font-semibold text-white"
                >
                  Khởi tạo dự án
                </button>
              </div>
            </div>
          ))}
      </div>

      {visibleProjects.length === 0 && filterTab !== 'templates' && (
        <div className="rounded-panel bg-sidebar/65 border border-border/40 p-10 text-center text-xs text-content-muted">
          Không có dự án nào trong danh mục này.
        </div>
      )}

      {/* Custom Priority Configuration for Active Project */}
      {activeProject && (
        <details className="border-t border-border/35 pt-4 space-y-3">
          <summary className="cursor-pointer py-2 font-medium">
            Mức ưu tiên của {activeProject.name}
          </summary>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            {activeProject.priorities.map((p, idx) => (
              <div
                key={p.code}
                className="rounded-card bg-canvas/85 border border-border/40 p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span
                    className="px-2 py-0.5 rounded text-xs font-bold border"
                    style={{ borderColor: p.colorToken, color: p.colorToken }}
                  >
                    {p.code}
                  </span>
                  {activeProject.priorities.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = activeProject.priorities.filter(
                          (item) => item.code !== p.code
                        );
                        updateProjectPriorities(next);
                      }}
                      className="text-xs text-content-muted hover:text-status-error"
                    >
                      Gỡ
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={p.description}
                  onChange={(e) => {
                    const next: PriorityDefinition[] = activeProject.priorities.map(
                      (item, i) => (i === idx ? { ...item, description: e.target.value } : item)
                    );
                    updateProjectPriorities(next);
                  }}
                  className="w-full rounded bg-sidebar border border-border/35 px-2 py-1 text-content-primary"
                />
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 max-w-md text-xs pt-1">
            <input
              type="text"
              maxLength={6}
              value={newTierCode}
              onChange={(e) => setNewTierCode(e.target.value.toUpperCase())}
              placeholder="Mã (VD: D)"
              className="w-24 rounded-control bg-canvas border border-border/45 px-2.5 py-1.5 text-content-primary"
            />
            <input
              type="text"
              value={newTierDesc}
              onChange={(e) => setNewTierDesc(e.target.value)}
              placeholder="Mô tả (VD: Đọc thêm)"
              className="flex-1 rounded-control bg-canvas border border-border/45 px-2.5 py-1.5 text-content-primary"
            />
            <button
              type="button"
              disabled={!newTierCode.trim()}
              onClick={() => {
                const code = newTierCode.trim().toUpperCase();
                if (activeProject.priorities.some((p) => p.code === code)) {
                  pushToast({
                    kind: 'warning',
                    title: `Mã priority "${code}" đã tồn tại`,
                  });
                  return;
                }
                updateProjectPriorities([
                  ...activeProject.priorities,
                  {
                    code,
                    label: `${code}-tier`,
                    description: newTierDesc.trim() || 'Tùy chỉnh',
                    colorToken: 'var(--ef-tier-b)',
                    order: activeProject.priorities.length,
                  },
                ]);
                setNewTierCode('');
                setNewTierDesc('');
              }}
              className="px-3 py-1.5 rounded-control bg-elevated hover:bg-elevated-hover border border-border/50 text-content-primary font-medium disabled:opacity-40"
            >
              + Thêm mức
            </button>
          </div>
        </details>
      )}

      {/* Rename Modal */}
      <Modal
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Đổi tên dự án"
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRenameTarget(null)}
              className="px-3 py-1.5 rounded-control bg-canvas border border-border/45 text-xs text-content-secondary"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={async () => {
                if (renameTarget && renameValue.trim()) {
                  await renameProject(renameTarget.id, renameValue.trim());
                  setRenameTarget(null);
                }
              }}
              className="px-4 py-1.5 rounded-control ef-gradient-primary text-xs font-semibold text-white"
            >
              Lưu tên mới
            </button>
          </>
        }
      >
        <input
          type="text"
          autoFocus
          value={renameValue}
          onChange={(e) => setRenameValue(e.target.value)}
          className="w-full rounded-control bg-canvas border border-border/45 px-3 py-2 text-xs text-content-primary focus:outline-none focus:border-accent-pink"
        />
      </Modal>

      <Modal
        open={!!moving}
        onClose={() => setMoving(null)}
        title="Chuyển thư mục"
        maxWidthClass="max-w-md"
      >
        <form
          className="space-y-3 text-sm"
          onSubmit={async (e) => {
            e.preventDefault();
            if (moving && (await organize(moving.id, { folder: destination }))) {
              setMoving(null);
              setFolder('');
            }
          }}
        >
          <label className="block">
            Chọn hoặc nhập tên thư mục mới
            <input
              autoFocus
              maxLength={70}
              list="plan-folders"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className="w-full mt-2 px-3 py-2 bg-canvas border border-border rounded-control"
            />
          </label>
          <datalist id="plan-folders">
            {folders.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
          <p className="text-content-muted">Để trống để đưa dự án ra khỏi thư mục.</p>
          <button type="submit" className="ef-tool">
            Lưu thư mục
          </button>
        </form>
      </Modal>
      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(confirmDeleteTarget)}
        onClose={() => setConfirmDeleteTarget(null)}
        title="Xác nhận xóa vĩnh viễn dự án"
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmDeleteTarget(null)}
              className="px-3.5 py-1.5 rounded-control bg-canvas border border-border/45 text-xs text-content-secondary"
            >
              Giữ lại
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!confirmDeleteTarget) return;
                const deletedName = confirmDeleteTarget.name;
                if (!(await deleteProject(confirmDeleteTarget.id))) return;
                setConfirmDeleteTarget(null);
                pushToast({
                  kind: 'info',
                  title: `Đã xóa dự án "${deletedName}"`,
                });
              }}
              className="px-4 py-1.5 rounded-control bg-status-error text-xs font-semibold text-white hover:opacity-90"
            >
              Xóa dự án
            </button>
          </>
        }
      >
        <p className="text-xs text-content-secondary leading-relaxed">
          Bạn có chắc chắn muốn xóa dự án{' '}
          <strong className="text-content-primary">{confirmDeleteTarget?.name}</strong> cùng
          toàn bộ <strong>{confirmDeleteTarget?.nodeCount ?? 0} nút</strong> và{' '}
          <strong>{confirmDeleteTarget?.totalSubtasks ?? 0} nhiệm vụ</strong> bên trong không?
          Bạn có thể tạo bản sao lưu trước nếu muốn lưu trữ dài hạn.
        </p>
      </Modal>
    </div>
  );
};
