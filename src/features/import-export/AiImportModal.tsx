import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  FileJson,
  FileText,
  Sparkles,
  Upload,
} from 'lucide-react';
import clsx from 'clsx';
import { NODE_COLOR_TOKENS } from '@/features/theme/themeConfig';
import { generateAiRoadmapPrompt } from './promptGenerator';
import {
  parseStructuredMarkdownToImport,
  validateRoadmapImportJson,
  type ImportValidationResult,
} from './importEngine';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';
import { Modal } from '@/features/ui/Modal';
import { useUIStore } from '@/features/ui/useUIStore';

import { MarkdownSync } from './MarkdownSync';
export const AiImportModal: React.FC = () => {
  const sync = useUIStore((s) => s.syncMode);
  const current = useWorkspaceStore((s) => s.activeProject?.id);
  const open = useUIStore((s) => s.aiImportModalOpen);
  const setOpen = useUIStore((s) => s.setAiImportModalOpen);
  const setActiveView = useUIStore((s) => s.setActiveView);
  const pushToast = useUIStore((s) => s.pushToast);

  const importRoadmapPayload = useWorkspaceStore((s) => s.importRoadmapPayload);

  const [tab, setTab] = useState<'prompt' | 'json' | 'markdown'>('prompt');
  const [goal, setGoal] = useState('');
  const [domain, setDomain] = useState('');
  const [nodeScale, setNodeScale] = useState('7–10 nodes lớn');
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const [rawJsonInput, setRawJsonInput] = useState('');
  const [rawMdInput, setRawMdInput] = useState('');
  const [overrideProjectName, setOverrideProjectName] = useState('');
  const [isImporting, setIsImporting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const generatedPrompt = useMemo(
    () =>
      generateAiRoadmapPrompt({
        goal,
        domain,
        targetNodeCount: nodeScale,
        language: 'vi',
      }),
    [goal, domain, nodeScale]
  );

  const validation: ImportValidationResult | null = useMemo(() => {
    if (tab === 'json' && rawJsonInput.trim().length > 0) {
      return validateRoadmapImportJson(rawJsonInput);
    }
    if (tab === 'markdown' && rawMdInput.trim().length > 0) {
      return parseStructuredMarkdownToImport(rawMdInput);
    }
    return null;
  }, [tab, rawJsonInput, rawMdInput]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(generatedPrompt);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2000);
      pushToast({
        kind: 'success',
        title: 'Đã sao chép Prompt chuẩn vào clipboard',
        description: 'Dán vào ChatGPT, Gemini hoặc Claude, sau đó dán JSON kết quả vào Bước 2.',
      });
    } catch {
      pushToast({
        kind: 'warning',
        title: 'Không thể truy cập clipboard tự động',
        description: 'Hãy bôi đen và nhấn Ctrl+C khung prompt bên dưới.',
      });
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    if (file.name.toLowerCase().endsWith('.md')) {
      setTab('markdown');
      setRawMdInput(text);
    } else {
      setTab('json');
      setRawJsonInput(text);
    }
    e.target.value = '';
  };

  const handleConfirmImport = async () => {
    if (!validation || !validation.ok) return;
    setIsImporting(true);
    try {
      if (
        !(await importRoadmapPayload(validation.payload, {
          overrideName: overrideProjectName.trim() || undefined,
          switchImmediately: true,
        }))
      )
        return;
      setRawJsonInput('');
      setRawMdInput('');
      setOverrideProjectName('');
      setOpen(false);
      setActiveView('roadmap');
      pushToast({
        kind: 'success',
        title: `Đã nhập thành công "${overrideProjectName.trim() || validation.preview.projectName}"`,
        description: `${validation.preview.nodeCount} nodes · ${validation.preview.subtaskCount} subtasks · ${validation.preview.edgeCount} dependencies.`,
      });
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Import thất bại (đã rollback an toàn)',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setIsImporting(false);
    }
  };

  if (open && sync && current) return <MarkdownSync key={current} />;
  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title="AI Roadmap Import & Schema Engine (v1.0)"
      subtitle="Tạo prompt chuẩn cho bất kỳ AI nào (ChatGPT, Gemini, Claude) hoặc nhập trực tiếp tệp JSON / Markdown."
      maxWidthClass="max-w-3xl"
      footer={
        tab !== 'prompt' ? (
          <>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3.5 py-1.5 rounded-control bg-canvas border border-border/45 text-xs text-content-secondary hover:text-content-primary"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={!validation || !validation.ok || isImporting}
              onClick={() => void handleConfirmImport()}
              className="px-4 py-1.5 rounded-control ef-gradient-primary text-xs font-semibold text-white disabled:opacity-40"
            >
              {isImporting ? 'Đang tạo dự án...' : 'Xác nhận & Tạo Dự án Mới'}
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setTab('json')}
            className="px-4 py-1.5 rounded-control ef-gradient-primary text-xs font-semibold text-white"
          >
            Tiếp tục tới Bước 2: Dán JSON →
          </button>
        )
      }
    >
      <div className="space-y-4 text-xs">
        <div className="flex gap-3 items-center">
          <strong>Tạo dự án mới</strong>
          <button className="ef-tool" disabled={!current} onClick={() => setOpen(true, true)}>
            Cập nhật dự án hiện tại
          </button>
        </div>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex items-center gap-1 bg-canvas p-1 rounded-control border border-border/40">
            <button
              type="button"
              onClick={() => setTab('prompt')}
              className={clsx(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] font-medium transition-colors',
                tab === 'prompt'
                  ? 'ef-gradient-primary text-white'
                  : 'text-content-secondary hover:text-content-primary'
              )}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>1. Tạo Prompt cho AI</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('json')}
              className={clsx(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] font-medium transition-colors',
                tab === 'json'
                  ? 'ef-gradient-primary text-white'
                  : 'text-content-secondary hover:text-content-primary'
              )}
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>2. Dán & Validate JSON</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('markdown')}
              className={clsx(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] font-medium transition-colors',
                tab === 'markdown'
                  ? 'ef-gradient-primary text-white'
                  : 'text-content-secondary hover:text-content-primary'
              )}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Nhập Markdown</span>
            </button>
          </div>

          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.md,.txt"
              onChange={(e) => void handleFileUpload(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-canvas hover:bg-elevated/65 border border-border/45 text-content-primary font-medium"
            >
              <Upload className="w-3.5 h-3.5 text-accent-pink" />
              <span>Mở tệp .json / .md</span>
            </button>
          </div>
        </div>

        {/* TAB 1: PROMPT GENERATOR */}
        {tab === 'prompt' && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="font-medium text-content-primary block mb-1">
                  Nhập mục tiêu học tập hoặc dự án của bạn
                </label>
                <input
                  type="text"
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="Ví dụ: Học Rust Systems Programming từ cơ bản tới viết HTTP Server..."
                  className="w-full rounded-control bg-canvas border border-border/45 px-3 py-2 text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent-pink"
                />
              </div>
              <div>
                <label className="font-medium text-content-primary block mb-1">
                  Quy mô đồ thị
                </label>
                <select
                  value={nodeScale}
                  onChange={(e) => setNodeScale(e.target.value)}
                  className="w-full rounded-control bg-canvas border border-border/45 px-2.5 py-2 text-content-primary"
                >
                  <option value="5–7 nodes lớn">5–7 nodes (Gọn nhanh)</option>
                  <option value="7–10 nodes lớn">7–10 nodes (Tiêu chuẩn)</option>
                  <option value="10–15 nodes lớn">10–15 nodes (Chuyên sâu)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="font-medium text-content-primary block mb-1">
                Bối cảnh bổ sung / Sách tài liệu ưu tiên (Tùy chọn)
              </label>
              <input
                type="text"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="Ví dụ: Đã biết C cơ bản, muốn tập trung vào thực hành và phân loại S/A/B tier rõ ràng..."
                className="w-full rounded-control bg-canvas border border-border/45 px-3 py-1.5 text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent-pink"
              />
            </div>

            <div className="rounded-card bg-canvas/90 border border-border/45 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-content-secondary">
                  Prompt chuẩn theo Elnope Flow JSON Schema v1.0
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyPrompt()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-control ef-gradient-primary text-white font-semibold"
                >
                  {copiedPrompt ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Đã sao chép!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Sao chép Prompt</span>
                    </>
                  )}
                </button>
              </div>
              <textarea
                readOnly
                rows={10}
                value={generatedPrompt}
                className="w-full rounded bg-sidebar/85 border border-border/30 p-2.5 font-mono text-[11px] text-content-secondary focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* TAB 2 & 3: PASTE JSON OR MARKDOWN + VALIDATION + PREVIEW */}
        {(tab === 'json' || tab === 'markdown') && (
          <div className="space-y-3.5">
            {tab === 'json' ? (
              <div>
                <label className="font-medium text-content-primary block mb-1">
                  Dán kết quả JSON do AI trả về (hỗ trợ cả khối ```json ... ```)
                </label>
                <textarea
                  rows={8}
                  value={rawJsonInput}
                  onChange={(e) => setRawJsonInput(e.target.value)}
                  placeholder='{"schemaVersion": "1.0", "project": { "name": "..." }, "nodes": [...], "edges": [...]}'
                  className="w-full rounded-control bg-canvas border border-border/45 p-3 font-mono text-[11.5px] text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent-pink"
                />
              </div>
            ) : (
              <div>
                <label className="font-medium text-content-primary block mb-1">
                  Dán Markdown có cấu trúc (`# Tên dự án`, `## Tên Node`, `- [S] Nhiệm vụ`)
                </label>
                <textarea
                  rows={8}
                  value={rawMdInput}
                  onChange={(e) => setRawMdInput(e.target.value)}
                  placeholder={`# Lộ trình Ôn tập\n\n## Chương 1: Cơ bản\n- [S] Khái niệm cốt lõi\n- [A] Bài tập thực hành\n\n## Chương 2: Nâng cao\n- [S] Tối ưu hệ thống\n\n## Dependencies\n- Chương 1: Cơ bản -> Chương 2: Nâng cao`}
                  className="w-full rounded-control bg-canvas border border-border/45 p-3 font-mono text-[11.5px] text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent-pink"
                />
              </div>
            )}

            {/* Validation Errors Display */}
            {validation && !validation.ok && (
              <div
                className="rounded-card bg-status-error/12 border border-status-error/50 p-3.5 space-y-2"
                data-testid="import-validation-errors"
              >
                <div className="flex items-center gap-2 font-semibold text-status-error">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    Phát hiện {validation.issues.length} lỗi dữ liệu — vui lòng kiểm tra các
                    trường sau:
                  </span>
                </div>
                <ul className="space-y-1 max-h-40 overflow-y-auto pl-5 list-disc text-content-primary">
                  {validation.issues.map((issue, idx) => (
                    <li key={idx}>
                      <code className="text-status-warning font-mono mr-1.5">
                        [{issue.path}]
                      </code>
                      <span>{issue.message}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Validated Interactive Preview */}
            {validation && validation.ok && (
              <div
                className="rounded-card bg-canvas/90 border border-status-success/50 p-4 space-y-3"
                data-testid="import-preview-card"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 text-status-success font-semibold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Schema hợp lệ · Đồ thị DAG không có vòng lặp</span>
                  </div>
                  {validation.preview.autoLayoutApplied && (
                    <span className="px-2 py-0.5 rounded-full bg-accent-pink/15 border border-accent-pink/40 text-accent-pink text-[11px]">
                      Tự động Auto-Layout
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-content-muted block mb-1">
                      Tên dự án sẽ tạo (Không ghi đè dự án hiện có)
                    </label>
                    <input
                      type="text"
                      value={overrideProjectName || validation.preview.projectName}
                      onChange={(e) => setOverrideProjectName(e.target.value)}
                      className="w-full rounded-control bg-sidebar border border-border/45 px-2.5 py-1.5 text-content-primary font-semibold"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-control bg-sidebar/80 border border-border/35 p-2">
                      <div className="text-base font-bold text-content-primary">
                        {validation.preview.nodeCount}
                      </div>
                      <div className="text-[10.5px] text-content-muted">Nodes</div>
                    </div>
                    <div className="rounded-control bg-sidebar/80 border border-border/35 p-2">
                      <div className="text-base font-bold text-accent-pink">
                        {validation.preview.subtaskCount}
                      </div>
                      <div className="text-[10.5px] text-content-muted">Subtasks</div>
                    </div>
                    <div className="rounded-control bg-sidebar/80 border border-border/35 p-2">
                      <div className="text-base font-bold text-status-success">
                        {validation.preview.edgeCount}
                      </div>
                      <div className="text-[10.5px] text-content-muted">Dependencies</div>
                    </div>
                  </div>
                </div>

                {/* Tier breakdown */}
                <div className="flex items-center gap-2 flex-wrap">
                  {Object.entries(validation.preview.tierBreakdown).map(([code, cnt]) => (
                    <span
                      key={code}
                      className="px-2 py-0.5 rounded bg-sidebar border border-border/40 text-[11px] text-content-secondary"
                    >
                      <strong className="text-content-primary">{code}-tier:</strong> {cnt} tasks
                    </span>
                  ))}
                </div>

                {/* Node List Preview */}
                <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                  {validation.preview.nodesPreview.map((np) => {
                    const cMeta = NODE_COLOR_TOKENS[np.color] ?? NODE_COLOR_TOKENS.purple;
                    return (
                      <div
                        key={np.id}
                        className="px-2.5 py-1.5 rounded bg-sidebar/75 border border-border/35 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: cMeta.borderVar }}
                          />
                          <span className="truncate text-content-primary font-medium">
                            {np.title}
                          </span>
                        </div>
                        <span className="text-[11px] text-content-muted shrink-0">
                          {np.subtaskCount} tasks
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
