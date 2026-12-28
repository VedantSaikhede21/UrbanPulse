import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { LogOut, Menu, Search, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSignOut } from '../../hooks/useSignOut';
import { apiFetch, apiUrl } from '../../lib/api';
import { fetchPreferences } from '../../lib/preferences';
import { ROLE_LABELS } from '../../lib/staff';
import { avgUhs } from '../../lib/uhs';
import { CommandPalette } from './CommandPalette';
import { Logo } from './Logo';
import { AppLayout } from './AppLayout';
import { PublicLayout } from './PublicLayout';
import { activateLanguage } from '../../lib/i18n';
import { homeForRole } from './RoleGuard';
import { accountLinks, isCurrent, staffGroups, type NavItem } from './nav';

type ApiStatus = 'checking' | 'online' | 'degraded' | 'offline';

const STATUS_WORDS: Record<ApiStatus, string> = {
  checking: 'Checking the system',
  online: 'System is running',
  degraded: 'System is partly down',
  offline: 'System cannot be reached',
};

/** Asks the same readiness address the host uses, so the line never claims more than is true. */
function useApiStatus(): ApiStatus {
  const [status, setStatus] = useState<ApiStatus>('checking');
  useEffect(() => {
    let cancelled = false;
    const probe = async () => {
      if (document.hidden) return;
      try {
        // apiUrl(): on Vercel the API lives on another origin.
        const res = await fetch(apiUrl('/api/health/ready'), { cache: 'no-store', signal: AbortSignal.timeout(8000) });
        const body = res.ok ? await res.json().catch(() => ({})) : {};
        const ready = res.ok && (body.ready ?? body.status === 'ready');
        if (!cancelled) setStatus(ready ? 'online' : res.ok || res.status >= 500 ? 'degraded' : 'offline');
      } catch {
        if (!cancelled) setStatus('offline');
      }
    };
    probe();
    const id = setInterval(probe, 60000);
    document.addEventListener('visibilitychange', probe);
    return () => { cancelled = true; clearInterval(id); document.removeEventListener('visibilitychange', probe); };
  }, []);
  return status;
}

function useCityScore(): number | null {
  const [score, setScore] = useState<number | null>(null);
  useEffect(() => {
    const load = () => {
      apiFetch('/api/analytics/wards')
        .then(res => (res.ok ? res.json() : null))
        .then(wards => { if (wards) setScore(avgUhs(wards)); })
        .catch(() => { /* keep the last known score */ });
    };
    load();
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, []);
  return score;
}

const Sidebar: React.FC<{ onClose?: () => void }> = ({ onClose }) => {
  const { user, role } = useAuth();
  const { leave, signingOut } = useSignOut();
  const { pathname } = useLocation();
  const status = useApiStatus();
  const score = useCityScore();

  const entry = ({ label, path }: NavItem) => {
    const current = isCurrent(path, pathname);
    return (
      <li key={path} className="relative">
        {current && <motion.span layoutId={onClose ? 'here-drawer' : 'here'} transition={{ type: 'spring', stiffness: 420, damping: 36 }} className="absolute -left-[21.5px] top-1/2 -mt-[6.5px] h-[13px] w-[13px] rounded-full bg-petal" />}
        <Link
          to={path} onClick={onClose} aria-current={current ? 'page' : undefined}
          className={`block py-[7px] leading-tight transition-colors ${current ? 'font-semibold text-paper' : 'text-mist hover:text-paper'}`}
        >
          {label}
        </Link>
      </li>
    );
  };

  return (
    <div className="on-forest flex h-full flex-col bg-forest text-paper">
      <div className="flex items-center justify-between px-6 pb-5 pt-6">
        <Logo to={homeForRole(role)} label="UrbanPulse, your first page" />
        {onClose && <button type="button" onClick={onClose} aria-label="Close menu" className="-mr-2 p-2"><X size={22} /></button>}
      </div>
      <button
        type="button"
        onClick={() => { onClose?.(); window.dispatchEvent(new CustomEvent('toggle-command-palette')); }}
        className="mx-6 mb-6 flex h-11 items-center gap-2.5 rounded-full border-[1.5px] border-paper/25 px-4 text-left text-mist transition-colors hover:border-paper/70 hover:text-paper"
      >
        <Search size={17} aria-hidden="true" /> Go to a page
        <kbd className="ml-auto font-sans text-sm">Ctrl K</kbd>
      </button>

      <nav aria-label="Main navigation" className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 scrollbar-thin">
        {[...staffGroups(role), { title: 'Also', items: accountLinks(role) }].map(group => (
          <div key={group.title} className="mb-6">
            <h2 className="mb-1.5 !font-sans text-sm font-semibold !tracking-normal text-mist/75">{group.title}</h2>
            {/* The entries hang on one line and the pink dot travels along it. */}
            <ul className="ml-1.5 border-l-[1.5px] border-paper/25 pl-[14.5px]">{group.items.map(entry)}</ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-paper/20 px-6 py-5 text-sm">
        <p role="status" aria-live="polite" className="flex items-center gap-2.5">
          <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${status === 'online' ? 'bg-sage' : status === 'checking' ? 'border border-mist' : 'bg-petal'}`} />
          {STATUS_WORDS[status]}
        </p>
        <p className="mt-1 pl-5 text-mist">City score {score === null ? 'not known yet' : `${score.toFixed(0)} of 100`}</p>
        <div className="mt-4 flex items-center justify-between gap-3">
          <Link to="/officer/profile" onClick={onClose} className="min-w-0 leading-tight hover:underline">
            <span className="block text-base font-semibold">{role && ROLE_LABELS[role]}</span>
            <span className="block truncate text-mist">{user?.email || user?.phone}</span>
          </Link>
          <button
            type="button" onClick={leave} disabled={signingOut} aria-busy={signingOut} data-testid="header-signout-btn"
            aria-label="Sign out" title="Sign out"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border-[1.5px] border-paper/25 transition-colors hover:border-paper disabled:opacity-50"
          >
            <LogOut size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};

/** Residents get the app. Staff get a menu at the side, with the groups their role can use. */
export const RoleLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, role, loading } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  // Bring the saved map style to this device.
  useEffect(() => {
    if (user) fetchPreferences().catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKeyDown); document.body.style.overflow = previous; };
  }, [menuOpen]);

  // Which menu to draw is not known yet, so draw none.
  if (loading) return <main id="main-content">{children}</main>;
  if (role === 'citizen' && user) return <AppLayout>{children}</AppLayout>;
  activateLanguage('en'); // only the resident app is translated
  if (!user || !role) return <PublicLayout>{children}</PublicLayout>;

  return (
    <div className="lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <a href="#main-content" className="btn btn-main sr-only z-[60] focus:not-sr-only focus:!fixed focus:left-4 focus:top-4">Skip to content</a>
      <aside className="sticky top-0 hidden h-screen lg:block"><Sidebar /></aside>
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between bg-paper/95 px-5 lg:hidden">
        <Logo to={homeForRole(role)} />
        <button type="button" onClick={() => setMenuOpen(true)} aria-label="Open menu" className="-mr-2 p-2"><Menu size={24} /></button>
      </header>
      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="fixed inset-0 bg-ink/55" onClick={() => setMenuOpen(false)} />
          <aside className="relative h-full w-[min(300px,85vw)]"><Sidebar onClose={() => setMenuOpen(false)} /></aside>
        </div>
      )}
      <CommandPalette items={[...staffGroups(role).flatMap(g => g.items), ...accountLinks(role)]} />
      <main id="main-content" className="min-w-0">{children}</main>
    </div>
  );
};
