import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, Building2, Home, Map, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSignOut } from '../../hooks/useSignOut';
import { apiFetch } from '../../lib/api';
import { LANGUAGES, activateLanguage, chooseLanguage, isLoaded, loadLanguage, savedLanguage, t, type Language } from '../../lib/i18n';
import { CommandPalette } from './CommandPalette';
import { RESIDENT, accountLinks, isCurrent } from './nav';

const ICONS = [Home, Map, Building2, Bell];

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
        className="grid h-14 w-14 place-items-center rounded-full bg-pink text-2xl font-bold uppercase text-ink transition-colors hover:bg-petal"
      >
        {name.slice(0, 1)}
      </button>
      {open && (
        <div className="absolute bottom-[68px] right-0 z-50 w-72 animate-rise rounded-[28px] bg-white p-3 text-ink shadow-float lg:bottom-0 lg:left-[84px] lg:right-auto">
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

const Rail: React.FC = () => {
  const { pathname } = useLocation();
  const unread = useUnread();
  return (
    <div className="on-forest fixed inset-x-3 bottom-3 z-40 flex items-center justify-between rounded-[32px] bg-forest px-3 py-2 text-mist shadow-float lg:inset-x-auto lg:bottom-5 lg:left-5 lg:top-5 lg:w-[104px] lg:flex-col lg:justify-start lg:gap-3 lg:rounded-[36px] lg:px-0 lg:pb-5 lg:pt-6 lg:shadow-none">
      <Link to="/" aria-label={t('UrbanPulse, front page')} className="hidden text-white lg:mb-3 lg:block">
        <svg width="46" height="35" viewBox="0 0 34 26" aria-hidden="true">
          <path d="M3 23A15 15 0 0 1 31 23" fill="none" stroke="currentColor" strokeWidth="3.4" /><circle cx="17" cy="7.5" r="5.4" fill="#f2709c" />
        </svg>
      </Link>
      <nav aria-label={t('Main')} className="flex gap-1 lg:flex-col lg:gap-2">
        {RESIDENT.map(({ label, path }, i) => {
          const Icon = ICONS[i];
          const current = isCurrent(path, pathname);
          const count = i === 3 ? unread : 0;
          return (
            <Link
              key={path} to={path} aria-current={current ? 'page' : undefined} aria-label={count ? t('Updates, {n} not read', { n: count }) : undefined}
              className={`relative grid h-14 w-[62px] content-center justify-items-center gap-0.5 rounded-[22px] text-sm font-semibold leading-tight transition-colors lg:h-[74px] lg:w-20 lg:rounded-[26px] ${current ? 'bg-white text-forest' : 'hover:bg-white/15 hover:text-white'}`}
            >
              <Icon size={25} strokeWidth={2.2} aria-hidden="true" />{t(label)}
              {count > 0 && <span aria-hidden="true" className="absolute right-2.5 top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-petal px-1 text-xs font-bold leading-none text-ink">{count > 99 ? '99+' : count}</span>}
            </Link>
          );
        })}
      </nav>
      {pathname !== '/citizen' && pathname !== '/citizen/dashboard' && pathname !== '/citizen/report' && (
        <Link to="/citizen/report" aria-label={t('Report a problem')} title={t('Report a problem')} className="grid h-14 w-14 place-items-center rounded-[22px] bg-white/15 text-white transition-colors hover:bg-white hover:text-forest">
          <Plus size={28} strokeWidth={2.6} aria-hidden="true" />
        </Link>
      )}
      <div className="lg:mt-auto"><Account /></div>
    </div>
  );
};

/** The frame of every page a signed-in resident sees: a rail at the side, or a bar below on small screens. */
export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { role } = useAuth();
  const language = useLanguage();
  if (!language) return <div className="app min-h-screen" />;
  activateLanguage(language);
  return (
    // A new language draws every page again with its own words.
    <div key={language} className="app min-h-screen pb-24 lg:pb-0 lg:pl-[124px]">
      <a href="#main-content" className="btn btn-main sr-only z-[60] focus:not-sr-only focus:!fixed focus:left-4 focus:top-4">{t('Skip to content')}</a>
      <Rail />
      <CommandPalette items={[...RESIDENT, ...accountLinks(role)].map(i => ({ ...i, label: t(i.label) }))} />
      <main id="main-content">{children}</main>
    </div>
  );
};
