import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { Scene } from '../../components/app/Scene';
import { kindName } from '../../components/app/kinds';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadError, Notice, Page, Spinner } from '../../components/ui/kit';
import { apiFetch, lastAnswer } from '../../lib/api';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { locale, t } from '../../lib/i18n';
import { statusDescription, statusLabel } from '../../lib/ticketStatus';
import { timeAgo } from '../../lib/time';

interface Notification {
  id: string;
  ticket_id: string;
  late: boolean;
  /** What the report is about, taken from the front of the title. */
  category: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
}

/**
 * The server sends stored notices (an id of their own, `read`, `type`) or, on a
 * database without that table, rows derived from the reports themselves.
 */
function toNotification(raw: any): Notification {
  const status: string = raw.status || 'info';
  const words = status.replace(/_/g, ' ');
  const [category, what] = raw.title?.includes(' · ') ? raw.title.split(' · ') : [raw.category ?? '', words];
  const step = (what ?? '').replace(/ /g, '_');
  const known = ['reported', 'assigned', 'in_progress', 'needs_review', 'resolved', 'verified'].includes(step);
  return {
    id: raw.id,
    ticket_id: raw.ticket_id,
    late: raw.type ? raw.type === 'alert' : status === 'escalated',
    category,
    title: `${kindName(category)}: ${(known ? statusLabel(step) : t(what || words)).toLowerCase()}`,
    // The server writes in English; a step the app knows is said in the reader's language.
    message: known && locale() ? statusDescription(step) : raw.message || statusDescription(status),
    timestamp: raw.timestamp,
    read: raw.read === true,
  };
}

function dayOf(iso: string): string {
  const day = new Date(iso);
  if (Number.isNaN(day.getTime())) return t('Earlier');
  const today = new Date();
  const days = Math.round((today.setHours(0, 0, 0, 0) - new Date(day).setHours(0, 0, 0, 0)) / 86400000);
  return days <= 0 ? t('Today') : days === 1 ? t('Yesterday') : day.toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
}

export const Notifications: React.FC = () => {
  useDocumentTitle('Updates');
  const [notifications, setNotifications] = useState<Notification[]>(() => (lastAnswer<Parameters<typeof toNotification>[0][]>('/api/notifications') ?? []).map(toNotification));
  const [loading, setLoading] = useState(() => !lastAnswer('/api/notifications'));
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [saveFailed, setSaveFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/notifications');
      if (!res.ok) throw new Error('notifications');
      const data = await res.json();
      setNotifications(Array.isArray(data) ? data.map(toNotification) : []);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useAutoRefresh(load, 15000);

  // Shown as read at once; if the server did not save it, reload the truth.
  const save = useCallback(async (path: string, method: string) => {
    try {
      const res = await apiFetch(path, { method });
      // 404 means it was already read elsewhere.
      if (!res.ok && res.status !== 404) throw new Error('save');
      setSaveFailed(false);
      window.dispatchEvent(new Event('updates-read')); // the count on the bell
    } catch {
      setSaveFailed(true);
      load();
    }
  }, [load]);

  const markRead = (n: Notification) => {
    if (n.read) return;
    setNotifications(prev => prev.map(x => (x.id === n.id ? { ...x, read: true } : x)));
    save(`/api/notifications/${encodeURIComponent(n.id)}/read`, 'PATCH');
  };
  const markAllRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    save('/api/notifications/mark-all-read', 'POST');
  };

  if (loading) return <Spinner narrow label={t('Loading updates')} shape={['tabs', 'updates']} />;
  if (error && notifications.length === 0) {
    return <LoadError title={t('Your updates did not load')} message={t('Check your connection and try again.')} onRetry={() => { setLoading(true); load(); }} />;
  }

  const unread = notifications.filter(n => !n.read).length;
  const shown = filter === 'unread' ? notifications.filter(n => !n.read) : notifications;
  const days: { day: string; items: Notification[] }[] = [];
  for (const n of shown) {
    const day = dayOf(n.timestamp);
    if (days[days.length - 1]?.day === day) days[days.length - 1].items.push(n);
    else days.push({ day, items: [n] });
  }

  return (
    <Page
      narrow
      title={unread ? (unread === 1 ? t('1 new update') : t('{n} new updates', { n: unread })) : notifications.length ? t('You are up to date') : t('No updates yet')}
      lead={t('Every step your reports take is written here.')}
      actions={unread > 0 && <button type="button" onClick={markAllRead} className="btn">{t('Mark all as read')}</button>}
    >
      {(error || saveFailed) && (
        <Notice role="alert">{saveFailed ? t('That change could not be saved.') : t('Could not refresh. This may be out of date.')}</Notice>
      )}
      {notifications.length === 0 ? (
        <EmptyState title={t('Nothing to tell yet')} message={t('Updates appear here as the city works on your reports.')} />
      ) : (
        <div className="!mt-0">
          <div role="group" aria-label={t('Filter updates')} className="segmented mb-8">
            <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>{t('All')} <span className="tnum">{notifications.length}</span></button>
            <button type="button" aria-pressed={filter === 'unread'} onClick={() => setFilter('unread')}>{t('Not read')} <span className="tnum">{unread}</span></button>
          </div>
          {shown.length === 0 && <EmptyState title={t('You are up to date')} message={t('There is nothing you have not read.')} />}
          {days.map(({ day, items }) => (
            <section key={day} className="mb-10">
              <h2 className="mb-4 text-2xl">{day}</h2>
              <ul className="space-y-3">
                {items.map(n => (
                  <li key={n.id} className={`flex items-center gap-5 rounded-[28px] p-4 transition-colors ${n.late && !n.read ? 'bg-pink' : n.read ? 'bg-leaf/60' : 'bg-leaf'}`}>
                    <Link to={`/citizen/report/${n.ticket_id}`} onClick={() => markRead(n)} className="moves group flex min-w-0 flex-1 items-center gap-5">
                      <Scene category={n.category} close className="h-[72px] w-[72px] shrink-0 rounded-[20px]" />
                      <span className="min-w-0">
                        <strong className="block text-xl font-bold leading-tight underline-offset-4 group-hover:underline">
                          {n.title}{!n.read && <span className="sr-only"> ({t('not read')})</span>}
                        </strong>
                        <span className={n.late && !n.read ? '' : 'text-muted'}>{n.message}</span>
                      </span>
                    </Link>
                    <div className="shrink-0 pr-2 text-right text-sm">
                      <p className={n.late && !n.read ? '' : 'text-muted'}>{timeAgo(n.timestamp)}</p>
                      {!n.read && <button type="button" onClick={() => markRead(n)} aria-label={t('Mark {title} as read', { title: n.title })} className="link mt-1 font-semibold">{t('Mark as read')}</button>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Page>
  );
};
