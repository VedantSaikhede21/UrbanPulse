import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal, fieldClass } from '../ui/kit';

interface Item {
  path: string;
  label: string;
}

/** Ctrl+K: jump to any page this role can open by typing part of its name. */
export const CommandPalette: React.FC<{ items: Item[] }> = ({ items }) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  useEffect(() => {
    const toggle = () => { setQuery(''); setActive(0); setOpen(o => !o); };
    window.addEventListener('toggle-command-palette', toggle);
    return () => window.removeEventListener('toggle-command-palette', toggle);
  }, []);

  if (!open) return null;
  const matches = items.filter(i => i.label.toLowerCase().includes(query.trim().toLowerCase()));
  const go = (item?: Item) => {
    if (!item) return;
    setOpen(false);
    navigate(item.path);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (step && matches.length) {
      e.preventDefault();
      setActive(a => (a + step + matches.length) % matches.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(matches[active]);
    }
  };

  return (
    <Modal title="Go to a page" onClose={() => setOpen(false)}>
      <input
        data-autofocus
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-results"
        aria-activedescendant={matches[active] ? `palette-${active}` : undefined}
        aria-label="Page name"
        placeholder="Type a page name"
        value={query}
        onChange={e => { setQuery(e.target.value); setActive(0); }}
        onKeyDown={onKeyDown}
        className={fieldClass}
      />
      <ul id="palette-results" role="listbox" aria-label="Pages" className="max-h-72 overflow-y-auto">
        {matches.map((item, i) => (
          <li
            key={item.path}
            id={`palette-${i}`}
            role="option"
            aria-selected={i === active}
            onMouseEnter={() => setActive(i)}
            onClick={() => go(item)}
            className={`cursor-pointer rounded-lg px-3.5 py-2.5 ${i === active ? 'bg-forest text-paper' : ''}`}
          >
            {item.label}
          </li>
        ))}
        {matches.length === 0 && <li className="px-3.5 py-2.5 text-muted">No page matches.</li>}
      </ul>
    </Modal>
  );
};
