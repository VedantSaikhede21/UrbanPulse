import React from 'react';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { Modal } from './kit';

export const KeyboardShortcutsHelp: React.FC = () => {
  const [isOpen, setIsOpen] = React.useState(false);
  const shortcuts = useKeyboardShortcuts();

  React.useEffect(() => {
    const handler = () => setIsOpen(prev => !prev);
    window.addEventListener('toggle-shortcuts-help', handler);
    return () => window.removeEventListener('toggle-shortcuts-help', handler);
  }, []);

  if (!isOpen) return null;
  const key = 'rounded-md border border-line bg-card px-2 py-0.5 font-sans text-sm';
  return (
    <Modal title="Keyboard shortcuts" onClose={() => setIsOpen(false)}>
      <ul className="divide-y divide-line">
        {shortcuts.map(s => (
          <li key={s.description} className="flex items-center justify-between py-2.5">
            {s.description}
            <span className="flex gap-1">
              {s.ctrl && <kbd className={key}>Ctrl</kbd>}
              {s.shift && <kbd className={key}>Shift</kbd>}
              {s.alt && <kbd className={key}>Alt</kbd>}
              <kbd className={key}>{s.key === 'Escape' ? 'Esc' : s.key.toUpperCase()}</kbd>
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  );
};
