import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  XCircle,
} from 'lucide-react';
import clsx from 'clsx';
import { useUIStore } from './useUIStore';

export const ToastViewport: React.FC = () => {
  const toasts = useUIStore((s) => s.toasts);
  const dismissToast = useUIStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={clsx(
            'pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-card bg-sidebar border text-xs transition-all duration-fast',
            t.kind === 'success' && 'border-status-success/65',
            t.kind === 'warning' && 'border-status-warning/65',
            t.kind === 'error' && 'border-status-error/70',
            t.kind === 'info' && 'border-border/60'
          )}
          role="status"
        >
          {t.kind === 'success' && (
            <CheckCircle2 className="w-4 h-4 text-status-success shrink-0 mt-0.5" />
          )}
          {t.kind === 'warning' && (
            <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
          )}
          {t.kind === 'error' && (
            <XCircle className="w-4 h-4 text-status-error shrink-0 mt-0.5" />
          )}
          {t.kind === 'info' && (
            <Info className="w-4 h-4 text-accent-pink shrink-0 mt-0.5" />
          )}
          <div className="flex-1 min-w-0">
            <div className="font-medium text-content-primary">{t.title}</div>
            {t.description && (
              <div className="text-content-secondary mt-0.5 leading-snug">
                {t.description}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            className="text-content-muted hover:text-content-primary p-0.5"
            aria-label="Đóng thông báo"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
