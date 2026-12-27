import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button';

type ConfirmVariant = 'danger' | 'warning' | 'info';
type ConfirmSize = 'sm' | 'md' | 'lg';

export interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  variant?: ConfirmVariant;
  size?: ConfirmSize;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmLoading?: boolean;
}

const sizeStyles: Record<ConfirmSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
};

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard behaviour shared by every dialog: move focus in, keep Tab inside,
 * close on Escape, put focus back where it was. `onClose` is read through a ref
 * so a parent that re-renders does not steal focus back on every render.
 */
export function useModalFocus(isOpen: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const node = ref.current;
    (node?.querySelector<HTMLElement>('[data-autofocus]') ?? node)?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      // Only the dialog on top reacts when one is opened over another.
      const dialogs = document.querySelectorAll('[aria-modal="true"]');
      if (!node || !dialogs[dialogs.length - 1]?.contains(node)) return;
      if (e.key === 'Escape') closeRef.current();
      if (e.key !== 'Tab') return;
      const items = node.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (items.length === 0) return e.preventDefault();
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === node || !node.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !node.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previous?.focus();
    };
  }, [isOpen]);

  return ref;
}

export function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  variant = 'danger',
  size = 'md',
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  confirmLoading = false,
}: ConfirmModalProps) {
  // Closing mid-request would hide whether it worked.
  const close = () => { if (!confirmLoading) onClose(); };
  const modalRef = useModalFocus(isOpen, close);

  if (!isOpen) return null;

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      aria-describedby="confirm-modal-description"
    >
      <div
        className="fixed inset-0 animate-fade-in bg-ink/55"
        onClick={close}
        aria-hidden="true"
      />
      <div
        ref={modalRef}
        tabIndex={-1}
        className={`relative w-full ${sizeStyles[size]} animate-rise rounded-2xl bg-paper p-7 shadow-float`}
      >
        <h2 id="confirm-modal-title" className="text-[1.75rem]">{title}</h2>
        <p id="confirm-modal-description" className="mt-3 text-muted">{description}</p>
        <div className="mt-7 flex items-center justify-end gap-3">
          <Button variant="ghost" onClick={onClose} disabled={confirmLoading}>{cancelLabel}</Button>
          <Button variant={variant === 'danger' ? 'destructive' : 'primary'} onClick={onConfirm} loading={confirmLoading}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );

  if (typeof window === 'undefined') return null;
  return createPortal(modalContent, document.body);
}