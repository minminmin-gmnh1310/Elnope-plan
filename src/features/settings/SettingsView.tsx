import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArchiveRestore,
  Database,
  Download,
  HardDriveDownload,
  Keyboard,
  Palette,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import clsx from 'clsx';
import type {
  AccentPresetId,
  BackupSnapshotMeta,
  EdgeStyleId,
  ThemeId,
} from '@/shared/types/domain';
import { useSettingsStore } from './useSettingsStore';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';
import {
  buildWorkspaceBackupPayload,
  createWorkspaceBackupSnapshot,
  getPersistenceAdapter,
} from '@/features/persistence/persistenceService';
import { triggerBrowserDownload } from '@/features/import-export/exportEngine';
import { Modal } from '@/features/ui/Modal';
import { useUIStore } from '@/features/ui/useUIStore';

const SHORTCUTS_LIST: Array<{ keys: string; desc: string }> = [
  { keys: 'Ctrl + N', desc: 'Tạo node mới trên Roadmap' },
  { keys: 'Ctrl + Z', desc: 'Hoàn tác (Undo)' },
  { keys: 'Ctrl + Shift + Z', desc: 'Làm lại (Redo)' },
  { keys: 'Ctrl + C / Ctrl + V', desc: 'Sao chép / Dán các node đã chọn' },
  { keys: 'Ctrl + F', desc: 'Tìm kiếm nhanh trên Canvas' },
  { keys: 'Ctrl + K', desc: 'Mở Command Palette toàn cục' },
  { keys: 'Delete', desc: 'Xóa node hoặc đường nối đang chọn' },
  { keys: 'Escape', desc: 'Đóng panel Inspector / Bỏ chọn' },
  { keys: 'Space + Drag', desc: 'Kéo trượt (Pan) vùng nhìn Canvas' },
  { keys: 'Enter', desc: 'Thêm nhanh subtask trong ô nhập liệu' },
];

export const SettingsView: React.FC = () => {
  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const resetSettings = useSettingsStore((s) => s.resetSettings);

  const dbPath = useWorkspaceStore((s) => s.dbPath);
  const activeProjectId = useWorkspaceStore((s) => s.activeProject?.id ?? null);
  const restoreWorkspaceFromJson = useWorkspaceStore((s) => s.restoreWorkspaceFromJson);

  const pushToast = useUIStore((s) => s.pushToast);

  const [deleteTarget, setDeleteTarget] = useState<BackupSnapshotMeta | null>(null);
  const [backups, setBackups] = useState<BackupSnapshotMeta[]>([]);
  const [backupLabel, setBackupLabel] = useState('');
  const [pendingRestoreJson, setPendingRestoreJson] = useState<string | null>(null);
  const fileRestoreRef = useRef<HTMLInputElement | null>(null);

  const refreshBackups = useCallback(async () => {
    try {
      const list = await getPersistenceAdapter().listBackups();
      setBackups(list);
    } catch {
      // ignore initial listing errors
    }
  }, []);

  useEffect(() => {
    void refreshBackups();
  }, [refreshBackups]);

  const handleCreateSnapshot = async () => {
    try {
      const meta = await createWorkspaceBackupSnapshot(backupLabel, settings, activeProjectId);
      setBackupLabel('');
      await refreshBackups();
      pushToast({
        kind: 'success',
        title: `Đã tạo bản sao lưu "${meta.label}"`,
        description: `${meta.projectCount} dự án · ${meta.subtaskCount} nhiệm vụ.`,
      });
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Không thể tạo bản sao lưu',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleExportBackupFile = async () => {
    const payload = await buildWorkspaceBackupPayload(settings, activeProjectId);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerBrowserDownload(
      `elnope-flow-backup-${stamp}.json`,
      JSON.stringify(payload, null, 2)
    );
    pushToast({
      kind: 'success',
      title: 'Đã xuất tệp sao lưu toàn bộ Workspace',
    });
  };

  const handleUploadRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setPendingRestoreJson(text);
    e.target.value = '';
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestoreJson) return;
    const res = await restoreWorkspaceFromJson(pendingRestoreJson);
    setPendingRestoreJson(null);
    if (res.ok) {
      pushToast({
        kind: 'success',
        title: 'Đã khôi phục toàn bộ Workspace thành công',
      });
    } else {
      pushToast({
        kind: 'error',
        title: 'Khôi phục thất bại (Dữ liệu cũ được giữ nguyên)',
        description: res.error,
      });
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6 max-w-5xl">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-content-primary">
            Cài đặt
          </h1>
          <p className="text-sm text-content-muted mt-0.5">Giao diện, lưu trữ và phím tắt</p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetSettings();
            pushToast({
              kind: 'info',
              title: 'Đã khôi phục cài đặt giao diện mặc định',
            });
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-canvas hover:bg-elevated/70 border border-border/45 text-xs text-content-secondary hover:text-content-primary"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Mặc định</span>
        </button>
      </div>

      {/* Section 1: Theme & Appearance */}
      <div className="border-t border-border/35 pt-5 space-y-4 text-sm">
        <div className="flex items-center gap-2 font-semibold text-sm text-content-primary">
          <Palette className="w-4 h-4 text-accent-pink" />
          <span>Giao diện</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              ['ugreen-purple', 'Tím trầm (mặc định)', 'Tím than và hồng phấn'],
              ['dark-neutral', 'Xám đậm', 'Xám than trung tính dịu mắt'],
              ['light-plum', 'Tím nhạt', 'Nền sáng, chữ tím đậm'],
            ] as Array<[ThemeId, string, string]>
          ).map(([id, title, desc]) => (
            <button
              key={id}
              type="button"
              aria-pressed={settings.theme === id}
              onClick={() => updateSettings({ theme: id })}
              className={clsx(
                'rounded-card p-3.5 text-left border transition-colors duration-fast',
                settings.theme === id
                  ? 'bg-elevated/85 border-accent-pink'
                  : 'bg-canvas/80 border-border/40 hover:border-border/70'
              )}
            >
              <div data-theme={id} aria-hidden="true" className="flex gap-2 items-center mb-3">
                {['sidebar', 'elevated', 'accent-purple', 'accent-pink'].map((token) => (
                  <span
                    key={token}
                    className="w-5 h-5 rounded-full border border-border/40"
                    style={{ background: 'var(--ef-' + token + ')' }}
                  />
                ))}
              </div>
              <div className="font-semibold text-content-primary">{title}</div>
              <div className="text-xs text-content-secondary mt-0.5">{desc}</div>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div>
            <label className="text-content-secondary font-medium block mb-1">Màu nhấn</label>
            <select
              value={settings.accentPreset}
              onChange={(e) =>
                updateSettings({
                  accentPreset: e.target.value as AccentPresetId,
                })
              }
              className="w-full rounded-control bg-canvas border border-border/45 px-2.5 py-1.5 text-content-primary"
            >
              <option value="magenta-pink">Tím và hồng</option>
              <option value="violet-cyan">Tím và xanh lơ</option>
              <option value="rose-amber">Hồng và hổ phách</option>
              <option value="emerald-teal">Xanh ngọc</option>
            </select>
          </div>

          <div>
            <label className="text-content-secondary font-medium block mb-1">
              Tỷ lệ giao diện {settings.uiScale}%
            </label>
            <input
              type="range"
              min={90}
              max={115}
              step={5}
              value={settings.uiScale}
              onChange={(e) => updateSettings({ uiScale: Number(e.target.value) })}
              className="w-full accent-accent-pink mt-1.5"
            />
          </div>

          <div>
            <label className="text-content-secondary font-medium block mb-1">Cỡ chữ</label>
            <select
              value={settings.fontSize}
              onChange={(e) => updateSettings({ fontSize: Number(e.target.value) })}
              className="w-full rounded-control bg-canvas border border-border/45 px-2.5 py-1.5 text-content-primary"
            >
              <option value={13}>13px (Gọn)</option>
              <option value={14}>14px (Mặc định)</option>
              <option value={15}>15px (Rõ nét)</option>
              <option value={16}>16px (Lớn)</option>
            </select>
          </div>

          <div>
            <label className="text-content-secondary font-medium block mb-1">
              Chế độ thu gọn
            </label>
            <label className="flex items-center justify-between rounded-control bg-canvas border border-border/45 px-2.5 py-1.5 cursor-pointer">
              <span className="text-content-primary">
                {settings.compactMode ? 'Đang bật' : 'Đang tắt'}
              </span>
              <input
                type="checkbox"
                checked={settings.compactMode}
                onChange={(e) => updateSettings({ compactMode: e.target.checked })}
                className="accent-accent-pink"
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border/30">
          <label className="flex flex-row-reverse items-center justify-end gap-3 py-2 cursor-pointer">
            <span>Lưới chấm</span>
            <input
              type="checkbox"
              checked={settings.canvasGrid}
              onChange={(e) => updateSettings({ canvasGrid: e.target.checked })}
              className="accent-accent-pink"
            />
          </label>

          <label className="flex flex-row-reverse items-center justify-end gap-3 py-2 cursor-pointer">
            <span>Giảm chuyển động</span>
            <input
              type="checkbox"
              checked={settings.reduceMotion}
              onChange={(e) => updateSettings({ reduceMotion: e.target.checked })}
              className="accent-accent-pink"
            />
          </label>

          <div className="flex items-center gap-3 py-1.5">
            <span>Đường nối</span>
            <select
              value={settings.edgeStyle}
              onChange={(e) => updateSettings({ edgeStyle: e.target.value as EdgeStyleId })}
              className="bg-sidebar border border-border/40 rounded px-2 py-0.5 text-content-primary"
            >
              <option value="smoothstep">Gấp khúc</option>
              <option value="bezier">Cong</option>
              <option value="straight">Thẳng</option>
            </select>
          </div>
        </div>
      </div>

      {/* Section 2: SQLite Database, Autosave & Backup/Restore */}
      <div className="border-t border-border/35 pt-5 space-y-4 text-sm">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 font-semibold text-sm text-content-primary">
            <Database className="w-4 h-4 text-status-success" />
            <span>Lưu trữ và sao lưu</span>
          </div>
          <span className="text-content-muted text-xs">Lưu trên máy</span>
        </div>

        <div className="rounded-control bg-canvas/85 border border-border/35 px-3 py-2 flex items-center justify-between gap-3 flex-wrap">
          <span className="text-content-secondary">Vị trí lưu trữ dữ liệu:</span>
          <code className="font-mono text-xs text-content-primary break-all">{dbPath}</code>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-row-reverse items-center justify-end gap-3 py-2 cursor-pointer">
            <div>
              <div className="font-medium text-content-primary">Tự động lưu</div>
              <div className="text-xs text-content-muted">
                Lưu các thay đổi khi làm việc và khi đóng ứng dụng
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoSave}
              onChange={(e) => updateSettings({ autoSave: e.target.checked })}
              className="accent-accent-pink"
            />
          </label>

          <label className="flex flex-row-reverse items-center justify-end gap-3 py-2 cursor-pointer">
            <div>
              <div className="font-medium text-content-primary">Sao lưu tự động hằng ngày</div>
              <div className="text-xs text-content-muted">
                Giữ 7 bản sao lưu hằng ngày gần nhất
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoBackup}
              onChange={(e) => updateSettings({ autoBackup: e.target.checked })}
              className="accent-accent-pink"
            />
          </label>
        </div>

        {/* Create Snapshot & Export/Import Backup File */}
        <div className="flex items-center gap-2 flex-wrap pt-1">
          <input
            type="text"
            value={backupLabel}
            onChange={(e) => setBackupLabel(e.target.value)}
            placeholder="Ghi chú bản sao lưu (tùy chọn)..."
            className="flex-1 min-w-[200px] rounded-control bg-canvas border border-border/45 px-3 py-1.5 text-content-primary"
          />
          <button
            type="button"
            onClick={() => void handleCreateSnapshot()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-control ef-gradient-primary text-white font-semibold"
          >
            <HardDriveDownload className="w-3.5 h-3.5" />
            <span>Sao lưu ngay</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportBackupFile()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-canvas hover:bg-elevated/70 border border-border/45 text-content-primary"
          >
            <Download className="w-3.5 h-3.5 text-accent-pink" />
            <span>Xuất bản sao</span>
          </button>
          <input
            ref={fileRestoreRef}
            type="file"
            accept=".json"
            onChange={(e) => void handleUploadRestoreFile(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRestoreRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-canvas hover:bg-elevated/70 border border-border/45 text-content-primary"
          >
            <Upload className="w-3.5 h-3.5 text-status-warning" />
            <span>Khôi phục từ tệp</span>
          </button>
        </div>

        {/* Saved Snapshots List */}
        {backups.length > 0 && (
          <div className="space-y-1.5 pt-2">
            <div className="text-xs font-semibold text-content-muted">
              Bản sao trên máy ({backups.length})
            </div>
            {backups.map((bk) => (
              <div
                key={bk.id}
                className="rounded-control bg-canvas/85 border border-border/40 px-3 py-2 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-medium text-content-primary">{bk.label}</div>
                  <div className="text-xs text-content-muted">
                    {bk.createdAt.slice(0, 19).replace('T', ' ')} · {bk.projectCount} dự án ·{' '}
                    {bk.nodeCount} node · {bk.subtaskCount} nhiệm vụ (
                    {Math.max(1, Math.round(bk.sizeBytes / 1024))} KB)
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      const raw = await getPersistenceAdapter().loadBackupJson(bk.id);
                      setPendingRestoreJson(raw);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-elevated/70 hover:bg-elevated text-content-primary"
                  >
                    <ArchiveRestore className="w-3.5 h-3.5 text-status-success" />
                    <span>Khôi phục</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(bk)}
                    className="ef-tool hover:!text-status-error"
                    title="Xóa bản sao lưu"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section 3: Keyboard Shortcuts Reference */}
      <div className="border-t border-border/35 pt-5 space-y-3 text-xs">
        <div className="flex items-center gap-2 font-semibold text-sm text-content-primary">
          <Keyboard className="w-4 h-4 text-accent-pink" />
          <span>Phím tắt</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {SHORTCUTS_LIST.map((item) => (
            <div
              key={item.keys}
              className="rounded-control bg-canvas/80 border border-border/35 px-3 py-2 flex items-center justify-between gap-2"
            >
              <span className="text-content-secondary">{item.desc}</span>
              <kbd className="px-2 py-0.5 rounded bg-sidebar border border-border/50 font-mono text-xs text-content-primary shrink-0">
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>

      <Modal
        title="Xóa bản sao lưu?"
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button autoFocus className="ef-tool" onClick={() => setDeleteTarget(null)}>
              Hủy
            </button>
            <button
              className="ef-tool !text-status-error"
              onClick={async () => {
                if (!deleteTarget) return;
                try {
                  await getPersistenceAdapter().deleteBackup(deleteTarget.id);
                  await refreshBackups();
                  setDeleteTarget(null);
                } catch {
                  pushToast({ kind: 'error', title: 'Không thể xóa bản sao lưu' });
                }
              }}
            >
              Xác nhận xóa
            </button>
          </>
        }
      >
        Bản sao lưu ngày {deleteTarget?.createdAt.slice(0, 19).replace('T', ' ')} sẽ bị xóa vĩnh
        viễn. Các dự án đang dùng vẫn được giữ nguyên.
      </Modal>
      {/* Confirm Workspace Restore Modal */}
      <Modal
        open={Boolean(pendingRestoreJson)}
        onClose={() => setPendingRestoreJson(null)}
        title="Xác nhận khôi phục toàn bộ Workspace"
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPendingRestoreJson(null)}
              className="px-3.5 py-1.5 rounded-control bg-canvas border border-border/45 text-xs text-content-secondary"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmRestore()}
              className="px-4 py-1.5 rounded-control ef-gradient-primary text-xs font-semibold text-white"
            >
              Xác nhận Khôi phục
            </button>
          </>
        }
      >
        <p className="text-xs text-content-secondary leading-relaxed">
          Thao tác này sẽ khôi phục toàn bộ dự án, nodes, subtasks, dependencies và cài đặt từ
          bản sao lưu đã chọn bằng transaction nguyên tử (nếu tệp lỗi, dữ liệu hiện tại sẽ không
          bị ảnh hưởng).
        </p>
      </Modal>
    </div>
  );
};
