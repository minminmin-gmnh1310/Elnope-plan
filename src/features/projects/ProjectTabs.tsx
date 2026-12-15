import { useEffect, useState, useRef } from 'react';
import { Star, X } from 'lucide-react';
import { useWorkspaceStore } from './useWorkspaceStore';
import { useUIStore } from '@/features/ui/useUIStore';

export function ProjectTabs() {
  const projects = useWorkspaceStore((s) => s.projects);
  const current = useWorkspaceStore((s) => s.activeProject?.id);
  const failed = useWorkspaceStore((s) => s.saveStatus === 'error');
  const switchProject = useWorkspaceStore((s) => s.switchProject);
  const [opened, setOpened] = useState<string[]>([]);
  useEffect(() => {
    setOpened((ids) => {
      const next = ids.filter((id) =>
        projects.some((p) => p.id === id && !p.isArchived && !p.isTemplate)
      );
      if (
        current &&
        !next.includes(current) &&
        projects.some((p) => p.id === current && !p.isArchived && !p.isTemplate)
      )
        next.push(current);
      return next;
    });
  }, [current, projects]);
  const tabs = [
    ...projects.filter((p) => p.isFavorite && !p.isArchived && !p.isTemplate),
    ...opened.flatMap((id) =>
      projects.filter((p) => p.id === id && !p.isFavorite && !p.isArchived && !p.isTemplate)
    ),
  ];
  const selected = useRef<HTMLButtonElement>(null);
  const visible = tabs.length > 1;
  useEffect(() => {
    selected.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [current, visible, opened.length]);
  const open = async (id: string) => {
    if (await switchProject(id)) useUIStore.getState().setActiveView('roadmap');
  };
  return (
    <>
      {failed && (
        <div
          role="alert"
          className="flex gap-4 items-center justify-center bg-sidebar text-status-error text-sm py-2 px-3"
        >
          Chưa lưu được thay đổi. Kiểm tra dung lượng ổ đĩa trước khi chuyển dự án hoặc thoát.
          <button
            className="ef-tool"
            onClick={() => void useWorkspaceStore.getState().saveNow()}
          >
            Thử lưu lại
          </button>
        </div>
      )}
      {tabs.length > 1 && (
        <nav
          aria-label="Dự án đang mở"
          className="flex shrink-0 overflow-x-auto border-b border-border/30 bg-sidebar px-3 gap-1"
        >
          {tabs.map((p, i) => (
            <div
              key={p.id}
              className={
                'flex shrink-0 items-center border-b-2 ' +
                (p.id === current
                  ? 'border-accent-pink text-content-primary bg-elevated/55'
                  : 'border-transparent text-content-secondary')
              }
            >
              <button
                type="button"
                aria-current={p.id === current ? 'page' : undefined}
                ref={p.id === current ? selected : null}
                title={p.name}
                onClick={() => void open(p.id)}
                className="flex gap-2 items-center px-3 py-2 text-xs hover:text-content-primary"
              >
                {p.isFavorite && <Star size={13} className="text-status-warning" />}
                <span className="max-w-[180px] truncate">{p.name}</span>
              </button>
              {!p.isFavorite && (
                <button
                  className="p-2 hover:text-content-primary"
                  title={'Đóng thẻ ' + p.name}
                  onClick={async () => {
                    if (
                      current === p.id &&
                      !(await switchProject(tabs[i - 1]?.id ?? tabs[i + 1].id))
                    )
                      return;
                    setOpened((ids) => ids.filter((id) => id !== p.id));
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          ))}
        </nav>
      )}
    </>
  );
}
