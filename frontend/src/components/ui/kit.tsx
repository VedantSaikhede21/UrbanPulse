/** The parts every inside page is built from. */
import React from 'react';
import { X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { t } from '../../lib/i18n';
import { useModalFocus } from './ConfirmModal';
import { Outline, type Shape } from './Waiting';

export const fieldClass = 'field';
export const primaryButton = 'btn btn-main';
export const plainButton = 'btn btn-sm';

/** A page: its title says the finding, not the name of the page. */
export const Page: React.FC<{
  title: React.ReactNode;
  lead?: React.ReactNode;
  above?: React.ReactNode;
  actions?: React.ReactNode;
  narrow?: boolean;
  children: React.ReactNode;
}> = ({ title, lead, above, actions, narrow, children }) => (
  <div className={`mx-auto w-full px-5 pb-24 pt-8 md:px-10 md:pt-12 ${narrow ? 'max-w-[900px]' : 'max-w-[1360px]'}`}>
    {above && <div className="mb-5 text-sm">{above}</div>}
    <header className="mb-10 flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
      <div className="min-w-0 flex-1 basis-[26rem]">
        <h1 className="max-w-[24ch] text-balance text-[clamp(2.1rem,3.5vw,3.25rem)]">{title}</h1>
        {lead && <p className="mt-3 max-w-[62ch] text-lg text-muted">{lead}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </header>
    <div className="space-y-12">{children}</div>
  </div>
);

export const Section: React.FC<{
  title: React.ReactNode;
  note?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ title, note, actions, className = '', children }) => (
  <section className={className}>
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div>
        <h2 className="text-[1.75rem]">{title}</h2>
        {note && <p className="mt-2 max-w-[62ch] text-muted">{note}</p>}
      </div>
      {actions}
    </div>
    {children}
  </section>
);

export interface Figure {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  /** Draws the pink marker behind the number. */
  late?: boolean;
}

/** Numbers in one ruled row, as on the front page. A missing value shows as loading. */
export const Figures: React.FC<{ items: Figure[] }> = ({ items }) => (
  <dl className="grid grid-cols-2 gap-y-8 md:flex">
    {items.map(({ label, value, note, late }) => (
      <div key={label} className="flex flex-1 flex-col border-l-[1.5px] border-sage px-5">
        <dt className="order-2 mt-2 font-semibold">{label}</dt>
        <dd className="order-1 flex h-12 items-end font-display text-[2.75rem] leading-none tnum">
          {value === null || value === undefined
            ? <span className="skeleton h-9 w-20" aria-label="Loading" />
            : <span className={late ? 'marked !font-normal' : ''}>{value}</span>}
        </dd>
        {note && <dd className="order-3 text-sm text-muted">{note}</dd>}
      </div>
    ))}
  </dl>
);

export interface BarRow {
  label: React.ReactNode;
  value: number;
  /** Shown in place of the number. */
  text?: React.ReactNode;
  note?: React.ReactNode;
  late?: boolean;
}

/** Counts as bars on one scale. */
export const Bars: React.FC<{ rows: BarRow[]; max?: number; empty?: string }> = ({ rows, max, empty = 'Nothing to count yet.' }) => {
  const top = max ?? Math.max(1, ...rows.map(r => r.value));
  if (rows.length === 0) return <p className="text-muted">{empty}</p>;
  return (
    <ul className="space-y-4">
      {rows.map((row, i) => (
        <li key={i}>
          <div className="mb-1.5 flex items-baseline justify-between gap-4">
            <span className="min-w-0 truncate">{row.label}</span>
            <span className="shrink-0 font-semibold tnum">{row.text ?? row.value}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-line/70">
            <div
              className={`h-full rounded-full transition-[width] duration-700 ease-out ${row.late ? 'bg-pink' : 'bg-forest'}`}
              style={{ width: `${Math.min(100, (row.value / top) * 100)}%` }}
            />
          </div>
          {row.note && <p className="mt-1.5 text-sm text-muted">{row.note}</p>}
        </li>
      ))}
    </ul>
  );
};

/** Something the reader should know. `late` is for what needs action now. */
export const Notice: React.FC<{
  title?: React.ReactNode;
  late?: boolean;
  action?: React.ReactNode;
  role?: 'status' | 'alert';
  testId?: string;
  children?: React.ReactNode;
}> = ({ title, late, action, role = 'status', testId, children }) => (
  <div role={role} data-testid={testId} className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl px-5 py-4 [.app_&]:rounded-[28px] [.app_&]:px-7 ${late ? 'bg-pink/25 [.app_&]:bg-pink' : 'bg-sage/25'}`}>
    <div className="min-w-0 max-w-[75ch]">
      {title && <p className="font-semibold">{title}</p>}
      {children && <div>{children}</div>}
    </div>
    {action}
  </div>
);

/** The last list stays on screen when a refresh fails; this says so. */
export const RefreshError: React.FC<{ error: string | null; onRetry: () => void }> = ({ error, onRetry }) =>
  error && (
    <Notice role="alert" action={<button type="button" onClick={onRetry} className={plainButton}>Try again</button>}>
      Could not refresh, so this is the last list received. {error}
    </Notice>
  );

/** The outline of a page while its data is on the way: the title, then the page's own shape. */
export const Spinner: React.FC<{ label?: string; shape?: Shape[]; narrow?: boolean }> = ({ label = 'Loading', shape = [], narrow }) => (
  <div className={`mx-auto w-full px-5 pt-8 md:px-10 md:pt-12 ${narrow ? 'max-w-[900px]' : 'max-w-[1360px]'}`} role="status" aria-label={label}>
    <div className="skeleton h-12 w-[min(520px,80%)]" />
    <div className="skeleton mb-10 mt-4 h-5 w-[min(380px,60%)]" />
    <div className="space-y-10"><Outline shape={shape} /></div>
  </div>
);

export const LoadError: React.FC<{ title: string; message: string; onRetry: () => void }> = ({ title, message, onRetry }) => (
  <div role="alert" className="mx-auto flex max-w-lg flex-col items-center px-5 py-24 text-center">
    <h1 className="text-[2.1rem]">{title}</h1>
    <p className="mb-6 mt-3 text-lg text-muted">{message}</p>
    <button type="button" onClick={onRetry} className={primaryButton}>{t('Try again')}</button>
  </div>
);

/** A dialog in the middle, or with `side` a sheet at the right that keeps the list behind it in view. */
export const Modal: React.FC<{
  title: string;
  onClose: () => void;
  wide?: boolean;
  side?: boolean;
  children: React.ReactNode;
}> = ({ title, onClose, wide, side, children }) => {
  const ref = useModalFocus(true, onClose);
  const box = side
    ? 'h-full max-w-[620px] animate-[sheet-in_0.35s_cubic-bezier(0.2,0.7,0.2,1)] rounded-l-2xl'
    : `max-h-[90vh] animate-rise rounded-2xl ${wide ? 'max-w-3xl' : 'max-w-lg'}`;
  return createPortal(
    <div className={`fixed inset-0 z-[90] flex ${side ? 'justify-end' : 'items-center justify-center p-4'}`} role="dialog" aria-modal="true" aria-label={title}>
      <div className="fixed inset-0 animate-fade-in bg-ink/55" onClick={onClose} aria-hidden="true" />
      <div ref={ref} tabIndex={-1} className={`relative w-full space-y-6 overflow-y-auto bg-paper p-7 shadow-float scrollbar-thin ${box}`}>
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-[1.75rem]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-sage/30">
            <X size={22} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
};
