import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Bell } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';
import { AccountMenu } from './AccountMenu';
import { CommandPalette } from './CommandPalette';
import { Logo } from './Logo';
import { accountLinks, isCurrent, siteLinks } from './nav';

const FOOTER = [
  ['/public-map', 'City map'], ['/about', 'How it works'], ['/support', 'Support'],
  ['/trace', 'Watch the agents'], ['/auth/staff-login', 'City staff'],
];

/** The bell, with how many updates a resident has not read. */
const Updates: React.FC = () => {
  const { pathname } = useLocation();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      if (document.hidden) return;
      apiFetch('/api/notifications')
        .then(res => (res.ok ? res.json() : []))
        .then((rows: { read?: boolean }[]) => { if (!cancelled) setUnread(rows.filter(r => !r.read).length); })
        .catch(() => { /* the count is extra; the page itself says when it cannot load */ });
    };
    load();
    const id = setInterval(load, 60000);
    window.addEventListener('updates-read', load);
    return () => { cancelled = true; clearInterval(id); window.removeEventListener('updates-read', load); };
  }, []);

  return (
    <Link
      to="/citizen/notifications"
      aria-current={pathname === '/citizen/notifications' ? 'page' : undefined}
      aria-label={unread ? `Updates, ${unread} not read` : 'Updates'}
      className="relative grid h-11 w-11 place-items-center rounded-full transition-colors hover:bg-sage/30 aria-[current=page]:bg-sage/40"
    >
      <Bell size={21} aria-hidden="true" />
      {unread > 0 && (
        <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-pink px-1 text-xs font-semibold leading-none">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
};

/** The bar and footer around every page a visitor or a resident sees, except the home page. */
export const PublicLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  const { user, role } = useAuth();

  const links = siteLinks(role);
  const resident = role === 'citizen';
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main-content" className="btn btn-main sr-only z-[60] focus:not-sr-only focus:!fixed focus:left-4 focus:top-4">Skip to content</a>
      <header className="sticky top-0 z-40 bg-paper/95 backdrop-blur-sm">
        <div className="mx-auto grid h-[76px] max-w-[1360px] grid-cols-[1fr_auto] items-center gap-6 px-5 md:px-10 lg:grid-cols-[1fr_auto_1fr]">
          <Logo />
          <nav aria-label="Main" className="hidden items-center gap-9 lg:flex">
            {links.map(({ label, path }) => {
              const current = isCurrent(path, pathname);
              return (
                <Link key={path} to={path} aria-current={current ? 'page' : undefined} className={`relative py-2 ${current ? 'font-semibold' : 'text-muted hover:text-ink'}`}>
                  {label}
                  {/* You are here: the same pink dot that leads through the front page. */}
                  {current && <motion.span layoutId="site-here" className="absolute -bottom-1 left-1/2 -ml-1 h-2 w-2 rounded-full bg-pink" />}
                </Link>
              );
            })}
          </nav>
          <div className="flex items-center justify-end gap-3 md:gap-5">
            {resident && <Updates />}
            {!user && <Link to="/auth/citizen-login" className="link decoration-transparent">Sign in</Link>}
            {user && !resident && <Link to="/auth/post-login" className="link">My dashboard</Link>}
            {(!user || resident) && pathname !== '/citizen/report' && (
              <Link to="/citizen/report" className="btn btn-main hidden sm:inline-flex">Report a problem</Link>
            )}
            {user && <AccountMenu />}
          </div>
        </div>
        <nav aria-label="Main, small screens" className="flex gap-6 overflow-x-auto px-5 pb-3 lg:hidden">
          {links.map(({ label, path }) => (
            <Link key={path} to={path} aria-current={isCurrent(path, pathname) ? 'page' : undefined} className="whitespace-nowrap text-muted aria-[current=page]:font-semibold aria-[current=page]:text-ink">{label}</Link>
          ))}
        </nav>
      </header>

      {user && <CommandPalette items={[...links, ...accountLinks(role)]} />}
      {/* At least a window high, so the footer does not jump while a page loads. */}
      <main id="main-content" className="min-h-screen flex-1">{children}</main>

      <footer className="on-forest bg-ink text-paper">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-6 px-5 py-10 md:px-10">
          <Logo />
          <nav aria-label="Footer" className="flex flex-wrap gap-x-9 gap-y-3">
            {FOOTER.map(([to, label]) => <Link key={to} to={to} className="underline-offset-4 hover:underline">{label}</Link>)}
          </nav>
        </div>
      </footer>
    </div>
  );
};
