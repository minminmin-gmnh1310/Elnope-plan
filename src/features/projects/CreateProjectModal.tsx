import React, { useMemo, useState } from 'react';
import clsx from 'clsx';
import type { DependencyMode, NodeColorKey } from '@/shared/types/domain';
import { CURATED_ICON_NAMES, NODE_COLOR_LIST } from '@/features/theme/themeConfig';
import { BUILTIN_PROJECT_TEMPLATES } from '@/features/import-export/data/projectTemplates';
import { useWorkspaceStore } from './useWorkspaceStore';
import { Modal } from '@/features/ui/Modal';
import { DynamicIcon } from '@/features/ui/DynamicIcon';
import { useUIStore } from '@/features/ui/useUIStore';

export const CreateProjectModal: React.FC = () => {
  const open = useUIStore((s) => s.createProjectModalOpen);
  const setOpen = useUIStore((s) => s.setCreateProjectModalOpen);
  const setActiveView = useUIStore((s) => s.setActiveView);
  const pushToast = useUIStore((s) => s.pushToast);

  const createProject = useWorkspaceStore((s) => s.createProject);
  const importRoadmapPayload = useWorkspaceStore((s) => s.importRoadmapPayload);
  const duplicateProject = useWorkspaceStore((s) => s.duplicateProject);
  const allProjects = useWorkspaceStore((s) => s.projects);
  const userTemplates = useMemo(
    () => allProjects.filter((p) => p.isTemplate && !p.settings.trash),
    [allProjects]
  );

  const [mode, setMode] = useState<'blank' | 'template'>('blank');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<NodeColorKey>('purple');
  const [icon, setIcon] = useState<string>('Network');
  const [dependencyMode, setDependencyMode] = useState<DependencyMode>('soft');

  const handleClose = () => {
    setOpen(false);
  };

  const handleCreateBlank = async (e: React.FormEvent) => {
    e.preventDefault();
    const projectName = name.trim() || 'Lộ trình mới';
    if (
      !(await createProject({
        name: projectName,
        description,
        color,
        icon,
        dependencyMode,
      }))
    )
      return;
    setName('');
    setDescription('');
    setOpen(false);
    setActiveView('roadmap');
    pushToast({
      kind: 'success',
      title: `Đã tạo dự án "${projectName}"`,
    });
  };

  const handleUseBuiltinTemplate = async (tplId: string) => {
    const tpl = BUILTIN_PROJECT_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    if (
      !(await importRoadmapPayload(tpl.payload, {
        overrideName: name.trim() || tpl.payload.project.name,
        switchImmediately: true,
      }))
    )
      return;
    setName('');
    setOpen(false);
    setActiveView('roadmap');
    pushToast({
      kind: 'success',
      title: `Đã khởi tạo từ template "${tpl.title}"`,
    });
  };

  const handleUseUserTemplate = async (templateProjectId: string) => {
    if (!(await duplicateProject(templateProjectId, false))) return;
    setOpen(false);
    setActiveView('roadmap');
    pushToast({
      kind: 'success',
      title: 'Đã tạo dự án từ Template đã lưu',
    });
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Tạo dự án mới"
      subtitle="Thiết lập roadmap trống hoặc khởi tạo nhanh từ thư viện Template."
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-2 gap-1 bg-canvas p-1 rounded-control border border-border/40">
          <button
            type="button"
            onClick={() => setMode('blank')}
            className={clsx(
              'py-1.5 rounded-[7px] font-medium transition-colors',
              mode === 'blank'
                ? 'ef-gradient-primary text-white'
                : 'text-content-secondary hover:text-content-primary'
            )}
          >
            Dự án tùy chỉnh
          </button>
          <button
            type="button"
            onClick={() => setMode('template')}
            className={clsx(
              'py-1.5 rounded-[7px] font-medium transition-colors',
              mode === 'template'
                ? 'ef-gradient-primary text-white'
                : 'text-content-secondary hover:text-content-primary'
            )}
          >
            Chọn từ Template ({BUILTIN_PROJECT_TEMPLATES.length + userTemplates.length})
          </button>
        </div>

        {mode === 'blank' ? (
          <form onSubmit={(e) => void handleCreateBlank(e)} className="space-y-3.5">
            <div>
              <label className="font-medium text-content-primary block mb-1">Tên dự án *</label>
              <input
                type="text"
                autoFocus
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ví dụ: Ôn thi Giải tích 2, Học tiếng Nhật N2, Hệ thống Backend..."
                className="w-full rounded-control bg-canvas border border-border/45 px-3 py-2 text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent-pink"
              />
            </div>

            <div>
              <label className="font-medium text-content-primary block mb-1">
                Mô tả mục tiêu
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Mô tả ngắn về kết quả cần đạt..."
                className="w-full rounded-control bg-canvas border border-border/45 px-3 py-2 text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent-pink resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-medium text-content-primary block mb-1.5">
                  Màu đại diện
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  {NODE_COLOR_LIST.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      title={c.labelVi}
                      onClick={() => setColor(c.key)}
                      className={clsx(
                        'w-5 h-5 rounded-full border transition-transform',
                        color === c.key ? 'scale-110 ring-2 ring-white' : 'border-white/20'
                      )}
                      style={{ backgroundColor: c.borderVar }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="font-medium text-content-primary block mb-1">
                  Chế độ phụ thuộc (DAG)
                </label>
                <select
                  value={dependencyMode}
                  onChange={(e) => setDependencyMode(e.target.value as DependencyMode)}
                  className="w-full rounded-control bg-canvas border border-border/45 px-2.5 py-1.5 text-content-primary"
                >
                  <option value="soft">Soft (Cảnh báo mềm - Khuyên dùng)</option>
                  <option value="hard">Hard (Khóa hoàn thành theo thứ tự)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="font-medium text-content-primary block mb-1.5">
                Biểu tượng
              </label>
              <div className="grid grid-cols-12 gap-1">
                {CURATED_ICON_NAMES.slice(0, 12).map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setIcon(ic)}
                    className={clsx(
                      'p-1.5 rounded-[7px] flex items-center justify-center border',
                      icon === ic
                        ? 'bg-elevated border-accent-pink text-content-primary'
                        : 'bg-canvas border-border/35 text-content-secondary'
                    )}
                  >
                    <DynamicIcon name={ic} className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="px-3.5 py-2 rounded-control bg-canvas border border-border/45 text-content-secondary hover:text-content-primary"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-control ef-gradient-primary text-white font-semibold"
              >
                Tạo dự án
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="font-medium text-content-secondary block mb-1">
                Tên dự án mới (để trống để giữ tên mặc định của Template)
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Đặt tên riêng cho dự án..."
                className="w-full rounded-control bg-canvas border border-border/45 px-3 py-1.5 text-content-primary"
              />
            </div>

            <div className="space-y-2">
              {BUILTIN_PROJECT_TEMPLATES.map((tpl) => (
                <div
                  key={tpl.id}
                  className="rounded-card bg-canvas/85 border border-border/40 p-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-[10.5px] text-accent-pink font-semibold">
                      {tpl.category}
                    </div>
                    <div className="text-sm font-semibold text-content-primary">
                      {tpl.title}
                    </div>
                    <div className="text-xs text-content-secondary mt-0.5">
                      {tpl.description}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleUseBuiltinTemplate(tpl.id)}
                    className="px-3 py-1.5 rounded-control ef-gradient-primary text-white font-semibold shrink-0"
                  >
                    Sử dụng
                  </button>
                </div>
              ))}

              {userTemplates.map((ut) => (
                <div
                  key={ut.id}
                  className="rounded-card bg-canvas/85 border border-border/40 p-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-[10.5px] text-status-success font-semibold">
                      Template cá nhân
                    </div>
                    <div className="text-sm font-semibold text-content-primary">{ut.name}</div>
                    <div className="text-xs text-content-secondary mt-0.5">
                      {ut.nodeCount} nodes · {ut.totalSubtasks} subtasks
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleUseUserTemplate(ut.id)}
                    className="px-3 py-1.5 rounded-control ef-gradient-primary text-white font-semibold shrink-0"
                  >
                    Sử dụng
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
