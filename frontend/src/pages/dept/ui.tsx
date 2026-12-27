import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useModalFocus } from '../../components/ui/ConfirmModal';
import { statusBadgeValue, statusLabel } from '../../lib/ticketStatus';

export const fieldClass =
  'focus-ring w-full rounded-lg border border-border-default bg-background px-3 py-2 text-sm text-foreground placeholder:text-text-quaternary disabled:opacity-60';
export const primaryButton =
  'focus-ring inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-lime px-4 py-2 text-xs font-semibold text-background hover:bg-brand-lime-hover disabled:opacity-50 disabled:cursor-not-allowed';
export const plainButton =
  'focus-ring inline-flex items-center justify-center gap-1.5 rounded-lg border border-border-default px-3 py-1.5 text-xs text-text-primary hover:border-brand-lime/40 disabled:opacity-50 disabled:cursor-not-allowed';

const STATUS_TONES: Record<string, string> = {
  new: 'bg-status-new/10 text-status-new',
  progress: 'bg-status-progress/10 text-status-progress',
  resolved: 'bg-status-resolved/10 text-status-resolved',
  verified: 'bg-status-verified/10 text-status-verified',
};

/** Badge colour follows the shared status groups; the words are the real status. */
export const StatusBadge: React.FC<{ status: string }> = ({ status }) => (
  <span className={`inline-flex items-center h-5 px-1.5 rounded text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap ${STATUS_TONES[statusBadgeValue(status)]}`}>
    {statusLabel(status)}
  </span>
);

export const Spinner: React.FC<{ label?: string }> = ({ label = 'Loading' }) => (
  <div className="flex items-center justify-center py-20" role="status" aria-label={label}>
    <span className="w-8 h-8 rounded-full border-2 border-brand-lime/30 border-t-brand-lime animate-spin" />
  </div>
);

export const LoadError: React.FC<{ title: string; message: string; onRetry: () => void }> = ({ title, message, onRetry }) => (
  <div role="alert" className="flex flex-col items-center justify-center py-20 text-center">
    <AlertTriangle size={24} className="text-status-escalated mb-3" aria-hidden="true" />
    <h2 className="text-base font-semibold mb-1.5">{title}</h2>
    <p className="text-sm text-text-secondary max-w-sm mb-5">{message}</p>
    <button type="button" onClick={onRetry} className={primaryButton}>Retry</button>
  </div>
);

export const Stat: React.FC<{ label: string; value: React.ReactNode; tone?: string }> = ({ label, value, tone = '' }) => (
  <div className="bg-panel-card border border-panel-border p-4 rounded">
    <span className="text-[10px] font-mono uppercase tracking-wider text-text-tertiary block">{label}</span>
    <span className={`text-2xl font-serif italic font-bold block mt-1 ${tone}`}>{value}</span>
  </div>
);

export const Modal: React.FC<{ title: string; onClose: () => void; wide?: boolean; children: React.ReactNode }> = ({
  title, onClose, wide, children,
}) => {
  const ref = useModalFocus(true, onClose);
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="fixed inset-0 bg-black/70" onClick={onClose} aria-hidden="true" />
      <div ref={ref} tabIndex={-1}
        className={`relative w-full ${wide ? 'max-w-3xl' : 'max-w-md'} max-h-[90vh] overflow-y-auto rounded-xl border border-border-default bg-surface-raised p-6 space-y-4 shadow-xl`}>
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="focus-ring rounded p-1 text-text-tertiary hover:text-foreground">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
};
