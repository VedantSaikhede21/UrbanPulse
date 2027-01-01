import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AccountTabs } from '../../components/layout/AccountTabs';
import { Scene } from '../../components/app/Scene';
import { kindName } from '../../components/app/kinds';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Notice, Page, plainButton } from '../../components/ui/kit';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiFetch, lastAnswer } from '../../lib/api';
import { locale, t } from '../../lib/i18n';
import { isResolvedStatus } from '../../lib/ticketStatus';
import type { Ticket } from '../../lib/types';
import { LinkPhone } from './LinkPhone';

const RECENT = 6;

export const Profile: React.FC = () => {
  useDocumentTitle('My profile');
  const [tickets, setTickets] = useState<Ticket[] | null>(() => lastAnswer('/api/tickets') ?? null);
  const [error, setError] = useState(false);
  const [me, setMe] = useState<{ name?: string | null; email?: string | null; phone?: string | null } | null>(() => lastAnswer('/api/me') ?? null);
  const [attempt, setAttempt] = useState(0);
  const [whatsApp, setWhatsApp] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/me')
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (!cancelled) setMe(data); })
      .catch(() => {});
    // Linking a number sends a code on WhatsApp, so only offer it where that works.
    apiFetch('/api/health')
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (!cancelled) setWhatsApp(!!data?.twilio_configured); })
      .catch(() => {});
    apiFetch('/api/tickets')
      .then(async res => {
        if (!res.ok) throw new Error('tickets');
        const data = await res.json();
        const items = Array.isArray(data) ? data : data.tickets;
        if (!Array.isArray(items)) throw new Error('tickets');
        if (!cancelled) {
          setTickets(items);
          setError(false);
        }
      })
      .catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [attempt]);

  const fixed = tickets?.filter(x => isResolvedStatus(x.status)).length ?? 0;
  const confirmed = tickets?.filter(x => x.resident_verdict === 'fixed').length ?? 0;
  const total = tickets?.length ?? 0;
  const unknown = error && !tickets ? '?' : undefined;

  const figures: [string, React.ReactNode][] = [
    [t('Sent'), tickets ? total : unknown],
    [t('Fixed'), tickets ? fixed : unknown],
    [t('Confirmed by you'), tickets ? confirmed : unknown],
  ];

  return (
    <Page
      title={!tickets || total === 0 ? t('Your account') : fixed ? (fixed === 1 ? t('You helped fix 1 thing in the city') : t('You helped fix {n} things in the city', { n: fixed })) : t('Your reports are with the city')}
      actions={<AccountTabs />}
    >
      {error && (
        <Notice role="alert" late title={t("We couldn't load your reports")} action={<button type="button" onClick={() => setAttempt(n => n + 1)} className={plainButton}>{t('Try again')}</button>} />
      )}

      <dl className="grid gap-4 sm:grid-cols-3">
        {figures.map(([label, value], i) => (
          <div key={label} className={`flex flex-col-reverse justify-between gap-6 rounded-[36px] p-7 ${i === 0 ? 'bg-forest text-white' : i === 1 ? 'bg-leaf' : 'bg-pink'}`}>
            <dt className="text-xl font-bold">{label}</dt>
            <dd className="font-display text-[5.5rem] leading-none tnum">{value ?? <span className="skeleton block h-20 w-24" aria-label={t('Loading')} />}</dd>
          </div>
        ))}
      </dl>

      <div className="!mt-4 grid items-start gap-4 lg:grid-cols-2">
        <section className="tile !p-8">
          <div className="mb-3 flex items-end justify-between gap-4"><h2 className="text-[2rem]">{t('Your details')}</h2><Link to="/settings" className="link">{t('Change your name')}</Link></div>
          {me ? (
            <dl>
              {([['Name', me.name], ['Email', me.email], ['Phone', me.phone]] as const).map(([label, value]) => (
                <div key={label} className="grid grid-cols-[110px_1fr] gap-4 py-2.5">
                  <dt className="text-muted">{t(label)}</dt>
                  <dd className="break-all font-semibold">{value || <span className="font-medium text-muted">{t('Not set')}</span>}</dd>
                </div>
              ))}
            </dl>
          ) : <SkeletonRows rows={3} className="h-10" />}
          {whatsApp && me && !me.phone && <LinkPhone onLinked={() => setAttempt(n => n + 1)} />}
        </section>

        <section className="tile !p-8">
          <div className="mb-4 flex items-end justify-between gap-4"><h2 className="text-[2rem]">{t('Latest reports')}</h2>{total > RECENT && <Link to="/citizen" className="link">{t('See all {n}', { n: total })}</Link>}</div>
          {!tickets ? (!error && <SkeletonRows rows={5} className="h-12" />)
            : total === 0 ? <p className="text-muted">{t('Reports you send will appear here.')}</p>
            : (
              <ul className="space-y-2">
                {tickets.slice(0, RECENT).map(ticket => (
                  <li key={ticket.id}>
                    <Link to={`/citizen/report/${ticket.id}`} className="moves group flex items-center gap-4 rounded-[22px] bg-white p-2.5 pr-5 transition-colors hover:bg-white/60">
                      <Scene category={ticket.category} close className="h-14 w-14 shrink-0 rounded-[16px]" />
                      <span className="min-w-0 flex-1 leading-tight">
                        <strong className="block truncate font-bold">{kindName(ticket.category)}</strong>
                        <span className="text-sm text-muted">{new Date(ticket.created_at).toLocaleDateString(locale(), { dateStyle: 'medium' })}</span>
                      </span>
                      <StatusBadge ticket={ticket} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </div>
    </Page>
  );
};
