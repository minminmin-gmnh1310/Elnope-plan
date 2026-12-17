import { useState } from 'react';
import { X } from 'lucide-react';
import { Modal } from '@/features/ui/Modal';
import { useUIStore } from '@/features/ui/useUIStore';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';
import { createId, nowIso } from '@/shared/utils/id';
import { generateAiEditMarkdownPrompt } from './promptGenerator';
import {
  parseEditableMarkdown,
  computePlanDiff,
  type PlanDiffResult,
} from './markdownSyncEngine';

const field =
  'block w-full mt-1 p-2 bg-canvas border border-border/50 rounded-control focus:border-accent-pink';
const groups = { added: 'Thêm', updated: 'Sửa', removed: 'Xóa' } as const;
export function MarkdownSync() {
  const open = useUIStore((s) => s.setAiImportModalOpen);
  const toast = useUIStore((s) => s.pushToast);
  const [bundle] = useState(() => useWorkspaceStore.getState().exportActiveBundle()!);
  const [instruction, setInstruction] = useState('');
  const [extraSources, sources] = useState<{ name: string; content: string }[]>([]);
  const [paste, setPaste] = useState('');
  const [raw, setRaw] = useState('');
  const [mode, setMode] = useState<'sync' | 'append'>('append');
  const [protect, setProtect] = useState(true);
  const [diff, setDiff] = useState<PlanDiffResult>();
  const [selected, select] = useState(new Set<string>());
  const [error, setError] = useState('');
  const prompt = generateAiEditMarkdownPrompt({ bundle, instruction, extraSources, mode });
  function reset() {
    setDiff(undefined);
    setError('');
  }
  function preview() {
    reset();
    try {
      const d = computePlanDiff(bundle, parseEditableMarkdown(raw), {
        mode,
        preserveLocalProgress: protect,
        timestamp: nowIso(),
        nonce: createId('sync'),
      });
      setDiff(d);
      select(new Set([...d.added, ...d.updated, ...d.removed].map((x) => x.key)));
    } catch (e) {
      setError(String(e).replace(/^Error: /, ''));
    }
  }
  function apply() {
    if (!diff || !selected.size) return;
    try {
      const state = useWorkspaceStore.getState();
      const live = state.exportActiveBundle();
      if (
        !live ||
        JSON.stringify([live.nodes, live.edges, live.subtasks]) !==
          JSON.stringify([bundle.nodes, bundle.edges, bundle.subtasks])
      )
        throw Error('Dự án đã thay đổi. Hãy mở lại cửa sổ này.');
      state.applyMarkdownSyncDiff(diff, selected);
      open(false);
      toast({ kind: 'success', title: 'Đã cập nhật dự án · Ctrl+Z để hoàn tác' });
    } catch (e) {
      setError(String(e).replace(/^Error: /, ''));
    }
  }
  async function files(input: HTMLInputElement, extra: boolean) {
    const list = Array.from(input.files ?? []);
    input.value = '';
    if (!list.length) return;
    try {
      const data = await Promise.all(
        list.map(async (f) => ({ name: f.name, content: await f.text() }))
      );
      if (extra) sources((old) => old.concat(data));
      else {
        setRaw(data[0].content);
        reset();
      }
    } catch {
      setError('Không đọc được tệp Markdown.');
    }
  }
  return (
    <Modal
      open
      onClose={() => open(false)}
      title="Sửa bằng AI / Markdown"
      subtitle={bundle.project.name}
      maxWidthClass="max-w-3xl"
      footer={
        <div className="flex flex-wrap items-center gap-2 w-full">
          {error && (
            <p role="alert" className="text-status-error text-xs w-full max-h-20 overflow-auto">
              {error}
            </p>
          )}
          <button className="ef-tool ml-auto" disabled={!raw.trim()} onClick={preview}>
            Xem thay đổi
          </button>
          <button
            className="ef-primary disabled:opacity-40"
            disabled={!diff || !selected.size}
            onClick={apply}
          >
            Áp dụng vào dự án hiện tại{diff ? ' (' + selected.size + ')' : ''}
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        <div className="flex gap-3 items-center">
          <button className="ef-tool" onClick={() => open(true)}>
            Tạo dự án mới
          </button>
          <strong>Cập nhật dự án hiện tại</strong>
        </div>
        <div className="flex gap-4 items-center flex-wrap">
          <select
            aria-label="Chế độ cập nhật"
            className="bg-canvas p-2 rounded-control"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value === 'sync' ? 'sync' : 'append');
              reset();
            }}
          >
            <option value="append">Chỉ bổ sung</option>
            <option value="sync">Đồng bộ thông minh</option>
          </select>
          <label>
            <input
              type="checkbox"
              checked={protect}
              onChange={(e) => {
                setProtect(e.target.checked);
                reset();
              }}
            />{' '}
            Giữ nguyên tiến độ đã hoàn thành
          </label>
        </div>
        {mode === 'sync' && (
          <p className="text-status-warning">
            Mục không có trong bản gửi lại sẽ được đề xuất xóa, kể cả nhiệm vụ đã hoàn thành.
          </p>
        )}
        <details className="rounded-panel p-3 border border-border/50">
          <summary className="cursor-pointer font-semibold">
            1. Soạn yêu cầu cho AI và thêm nguồn (tùy chọn)
          </summary>
          <div className="space-y-3 mt-3">
            <label>
              Yêu cầu chỉnh sửa
              <textarea
                className={field}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
              />
            </label>
            <label className="ef-tool cursor-pointer">
              Thêm nguồn Markdown (.md)
              <input
                className="sr-only"
                type="file"
                multiple
                accept=".md,.markdown"
                onChange={(e) => void files(e.target, true)}
              />
            </label>
            <textarea
              aria-label="Dán nguồn"
              placeholder="Dán tài liệu tham khảo"
              className={field}
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
            />
            <button
              disabled={!paste.trim()}
              className="ef-tool"
              onClick={() => {
                sources([
                  ...extraSources,
                  { name: 'Nội dung dán ' + (extraSources.length + 1), content: paste },
                ]);
                setPaste('');
              }}
            >
              Thêm nội dung đã dán
            </button>
            <div className="flex flex-wrap gap-2">
              {extraSources.map((s, i) => (
                <button
                  className="ef-tool"
                  key={i}
                  title={'Bỏ ' + s.name}
                  onClick={() => sources(extraSources.filter((_, j) => j !== i))}
                >
                  {s.name}
                  <X size={14} />
                </button>
              ))}
            </div>
            <label>
              Prompt chỉnh sửa cho AI
              <textarea readOnly className={field} rows={5} value={prompt} />
            </label>
            <p className="text-content-muted text-xs">
              Bao gồm toàn bộ kế hoạch và nguồn đã chọn. Ứng dụng không tự gửi dữ liệu cho AI.
            </p>
            <button
              className="ef-tool"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(prompt);
                  toast({ kind: 'success', title: 'Đã sao chép yêu cầu' });
                } catch {
                  setError('Hãy chọn nội dung và dùng Ctrl+C.');
                }
              }}
            >
              Sao chép yêu cầu
            </button>
          </div>
        </details>
        <div className="flex items-center justify-between">
          <strong>2. Nhập Markdown và xem thay đổi</strong>
          <label className="ef-tool cursor-pointer">
            Mở tệp .md
            <input
              className="sr-only"
              type="file"
              accept=".md,.markdown"
              onChange={(e) => void files(e.target, false)}
            />
          </label>
        </div>
        <textarea
          rows={diff ? 3 : 7}
          className={field}
          aria-label="Markdown cập nhật"
          placeholder="Dán kết quả AI hoặc Markdown có tiêu đề ## Tên mục"
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value);
            reset();
          }}
        />
        {diff && (
          <div className="space-y-3 break-words">
            {diff.warnings.map((w, i) => (
              <p key={i} className="text-status-warning">
                {w}
              </p>
            ))}
            {(['added', 'updated', 'removed'] as const).map((group) => (
              <section key={group}>
                <h3 className={group === 'removed' ? 'text-status-error' : 'font-semibold'}>
                  {groups[group]} · {diff[group].length}
                </h3>
                {diff[group].map((c) => (
                  <label
                    className="flex items-start py-1 gap-2 hover:bg-elevated/55"
                    key={c.key}
                  >
                    <input
                      className="mt-1"
                      type="checkbox"
                      checked={selected.has(c.key)}
                      onChange={() => {
                        const next = new Set(selected);
                        if (!next.delete(c.key)) next.add(c.key);
                        select(next);
                        setError('');
                      }}
                    />
                    <span className="min-w-0">{c.label}</span>
                  </label>
                ))}
              </section>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
