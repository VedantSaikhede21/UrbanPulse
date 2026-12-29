import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useSignOut } from '../../hooks/useSignOut';
import { apiFetch } from '../../lib/api';
import { LANGUAGES, activateLanguage, chooseLanguage, isLoaded, loadLanguage, savedLanguage, t, type Language } from '../../lib/i18n';
import { placeOf } from '../desk/Desk';
import { CommandPalette } from './CommandPalette';
import { RESIDENT, accountLinks, isCurrent } from './nav';

/** How many updates a resident has not read. */
function useUnread(): number {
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
  return unread;
}

/** The chosen language, once its words are here. */
function useLanguage(): Language | null {
  const [language, setLanguage] = useState<Language>(savedLanguage);
  const [, setReady] = useState(0);
  useEffect(() => {
    const change = (e: Event) => setLanguage((e as CustomEvent<Language>).detail);
    window.addEventListener('language', change);
    return () => window.removeEventListener('language', change);
  }, []);
  useEffect(() => {
    if (!isLoaded(language)) loadLanguage(language).then(() => setReady(n => n + 1), () => setLanguage('en'));
    document.documentElement.lang = language;
    return () => { document.documentElement.lang = 'en'; };
  }, [language]);
  return isLoaded(language) ? language : null;
}

const Account: React.FC = () => {
  const { user, role } = useAuth();
  const { leave, signingOut } = useSignOut();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const name = user?.email || user?.phone || t('Your account');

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
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', escape); };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        type="button" aria-expanded={open} aria-label={t('Account menu for {name}', { name })} onClick={() => setOpen(o => !o)}
        className="grid h-11 w-11 place-items-center rounded-full bg-pink pt-1 text-xl font-semibold uppercase leading-none text-ink transition-colors hover:bg-petal"
      >
        {name.slice(0, 1)}
      </button>
      {open && (
        <div className="absolute right-0 top-14 z-50 w-72 animate-rise rounded-[24px] bg-white p-3 text-ink shadow-float">
          <p className="truncate px-3 pb-2 pt-1 text-sm text-muted">{name}</p>
          <div role="group" aria-label={t('Language')} className="segmented mb-2 w-full">
            {LANGUAGES.map(([id, label]) => (
              <button key={id} type="button" lang={id} aria-pressed={savedLanguage() === id} onClick={() => chooseLanguage(id)} className="flex-1 justify-center !px-2">{label}</button>
            ))}
          </div>
          {accountLinks(role).map(({ label, path }) => (
            <Link key={path} to={path} className="block rounded-2xl px-3 py-2 font-semibold hover:bg-leaf">{t(label)}</Link>
          ))}
          <button
            type="button" data-testid="header-signout-btn" onClick={leave} disabled={signingOut} aria-busy={signingOut}
            className="block w-full rounded-2xl px-3 py-2 text-left font-semibold hover:bg-leaf disabled:opacity-50"
          >
            {signingOut ? t('Signing out…') : t('Sign out')}
          </button>
        </div>
      )}
    </div>
  );
};

/** One line of words over the page: on green in light ink, on white pages in dark. */
const TopBar: React.FC<{ onDark: boolean }> = ({ onDark }) => {
  const { pathname } = useLocation();
  const unread = useUnread();
  return (
    <header className={`z-30 flex flex-wrap items-center gap-x-[clamp(14px,2.1vw,34px)] px-[clamp(20px,3.5vw,56px)] py-[clamp(10px,1.4vw,22px)] text-lg font-normal ${onDark ? 'on-forest absolute inset-x-0 top-0 text-paper' : 'relative'}`}>
      <Link to="/citizen" aria-label={t('UrbanPulse, home')} className="mr-auto py-2 text-[1.45rem] font-semibold leading-none [font-stretch:112%]">
        UrbanPulse<span aria-hidden="true" className="ml-1 inline-block h-[0.35em] w-[0.35em] rounded-full bg-pink" />
      </Link>
      <nav aria-label={t('Main')} className="order-last flex w-full gap-x-[clamp(14px,2.1vw,34px)] overflow-x-auto whitespace-nowrap md:order-none md:w-auto">
        {RESIDENT.slice(1).map(({ label, path }) => {
          const current = isCurrent(path, pathname);
          const count = path === '/citizen/notifications' ? unread : 0;
          return (
            <Link
              key={path} to={path} aria-current={current ? 'page' : undefined} aria-label={count ? t('Updates, {n} not read', { n: count }) : undefined}
              className={`pb-1 pt-2.5 leading-tight transition-shadow duration-300 ${current ? 'shadow-[0_3px_#f2709c]' : 'hover:shadow-[0_1px_currentColor]'}`}
            >
              {t(label)}
              {count > 0 && <span aria-hidden="true" className="ml-1.5 inline-grid h-5 min-w-5 place-items-center rounded-full bg-pink px-1 pt-0.5 text-xs font-semibold leading-none text-ink">{count > 99 ? '99+' : count}</span>}
            </Link>
          );
        })}
      </nav>
      <Account />
    </header>
  );
};

/** The frame of every page a signed-in resident sees: one line of words at the top. */
export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { role } = useAuth();
  const language = useLanguage();
  const { pathname } = useLocation();
  // The desk and the city map run up to the top of the window, behind the menu.
  const onDark = placeOf(pathname) !== null || pathname === '/public-map';
  if (!language) return <div className="app min-h-screen" />;
  activateLanguage(language);
  return (
    // A new language draws every page again with its own words.
    <div key={language} className="app relative min-h-screen">
      <a href="#main-content" className="btn btn-main sr-only z-[60] focus:not-sr-only focus:!fixed focus:left-4 focus:top-4">{t('Skip to content')}</a>
      <TopBar onDark={onDark} />
      <CommandPalette items={[...RESIDENT, ...accountLinks(role)].map(i => ({ ...i, label: t(i.label) }))} />
      <main id="main-content">{children}</main>
    </div>
  );
};
