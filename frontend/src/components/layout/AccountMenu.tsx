import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useSignOut } from '../../hooks/useSignOut';
import { accountLinks } from './nav';

/** The round button at the top right: account pages and the way out. */
export const AccountMenu: React.FC = () => {
  const { user, role } = useAuth();
  const { leave, signingOut } = useSignOut();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const name = user?.email || user?.phone || 'Your account';

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      root.current?.querySelector('button')?.focus();
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Account menu for ${name}`}
        onClick={() => setOpen(o => !o)}
        className="grid h-11 w-11 place-items-center rounded-full bg-forest font-semibold uppercase text-paper transition-colors hover:bg-ink"
      >
        {name.slice(0, 1)}
      </button>
      {open && (
        <div className="absolute right-0 top-14 z-50 w-64 animate-rise rounded-xl border border-line bg-card p-2 shadow-float">
          <p className="truncate px-3 pb-2 pt-1.5 text-sm text-muted">{name}</p>
          {accountLinks(role).map(({ label, path }) => (
            <Link key={path} to={path} className="block rounded-lg px-3 py-2 hover:bg-sage/25">{label}</Link>
          ))}
          <button
            type="button" data-testid="header-signout-btn" onClick={leave} disabled={signingOut} aria-busy={signingOut}
            className="mt-1 block w-full rounded-lg border-t border-line px-3 py-2 text-left hover:bg-sage/25 disabled:opacity-50"
          >
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      )}
    </div>
  );
};
