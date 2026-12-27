import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { Bell, CheckCircle2, AlertTriangle, Info, Clock, ArrowRight } from 'lucide-react';
import { EmptyState } from '../../components/ui/EmptyState';
import { SkeletonCard } from '../../components/ui/Skeleton';
import { apiFetch } from '../../lib/api';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';

type NotificationType = 'status' | 'alert' | 'info';

interface Notification {
  id: string;
  ticket_id: string;
  type: NotificationType;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
}

const TYPE_CONFIG: Record<NotificationType, { icon: React.ComponentType<any>; color: string; bg: string }> = {
  status: { icon: CheckCircle2, color: 'text-status-resolved', bg: 'bg-status-resolved/10 border-status-resolved/30' },
  alert: { icon: AlertTriangle, color: 'text-status-progress', bg: 'bg-status-progress/10 border-status-progress/30' },
  info: { icon: Info, color: 'text-status-new', bg: 'bg-status-new/10 border-status-new/30' },
};

function timeAgo(dateStr: string): string {
  // A null/absent timestamp previously produced "NaNd ago".
  const ts = Date.parse(dateStr);
  if (Number.isNaN(ts)) return '';
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/**
 * Normalize a raw backend response item into the page's local
 * Notification shape. Two server shapes are supported:
 *
 * - Persisted (Phase 1.5+): id is the notification UUID, read is
 *   a server-side boolean, type is explicit.
 * - Derived (legacy): id is the ticket id, read is always false
 *   (we treat as unread), type is inferred from the `status`
 *   field. Kept so a dev environment that has not yet run
 *   migration 005 still renders a working page.
 */
function toNotification(raw: any): Notification {
  const explicitType: NotificationType | null =
    raw.type === 'status' || raw.type === 'alert' || raw.type === 'info'
      ? raw.type
      : null;
  const status: string = raw.status || 'info';
  const type: NotificationType =
    explicitType ??
    (status === 'resolved' || status === 'verified'
      ? 'status'
      : status === 'escalated'
        ? 'alert'
        : 'info');
  const title = raw.title ?? (raw.category ? `${raw.category} · ${status.replace(/_/g, ' ')}` : status.replace(/_/g, ' '));
  return {
    id: raw.id,
    ticket_id: raw.ticket_id,
    type,
    title,
    message: raw.message || `Status updated to ${status.replace(/_/g, ' ')}.`,
    timestamp: raw.timestamp,
    read: typeof raw.read === 'boolean' ? raw.read : false,
  };
}

export const Notifications: React.FC = () => {
  useDocumentTitle('Notifications');
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [saveFailed, setSaveFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/notifications');
      if (!res.ok) throw new Error('notifications');
      const data = await res.json();
      setNotifications(Array.isArray(data) ? data.map(toNotification) : []);
      setError(null);
    } catch {
      setError("We couldn't load your notifications. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useAutoRefresh(load, 15000);

  const unreadCount = notifications.filter(n => !n.read).length;
  const filtered = filter === 'unread' ? notifications.filter(n => !n.read) : notifications;

  // Shown as read at once; if the server did not save it, reload the truth.
  const save = useCallback(async (path: string, method: string) => {
    try {
      const res = await apiFetch(path, { method });
      // 404 means it was already read elsewhere.
      if (!res.ok && res.status !== 404) throw new Error('save');
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
      load();
    }
  }, [load]);

  const markRead = useCallback((n: Notification) => {
    if (n.read) return;
    setNotifications(prev => prev.map(x => (x.id === n.id ? { ...x, read: true } : x)));
    save(`/api/notifications/${encodeURIComponent(n.id)}/read`, 'PATCH');
  }, [save]);

  // There is no delete endpoint, so there is no per-row dismiss control.
  const markAllRead = useCallback(() => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    save('/api/notifications/mark-all-read', 'POST');
  }, [save]);

  if (loading) {
    return (
      <div className="p-6 space-y-4">
        <SkeletonCard /><SkeletonCard /><SkeletonCard />
      </div>
    );
  }

  if (error && notifications.length === 0) {
    return (
      <div className="p-6">
        <EmptyState
          icon={AlertTriangle}
          title="Couldn't load notifications"
          message={error}
          action={{ label: 'Try again', onClick: () => { setLoading(true); load(); } }}
        />
      </div>
    );
  }

  if (notifications.length === 0) {
    return (
      <div className="p-6">
        <EmptyState icon={Bell} title="No notifications yet" message="You'll see updates here as your reports move through triage and resolution." />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-8 min-h-screen text-foreground font-sans">
      <div className="flex items-center justify-between border-b border-panel-border pb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-serif italic font-bold">Notifications</h1>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 text-[10px] font-mono rounded-full bg-brand-lime/10 text-brand-lime border border-brand-lime/20">
                {unreadCount} new
              </span>
            )}
          </div>
          <p className="text-gray-400 text-xs mt-1">Updates on your reports. This list refreshes by itself.</p>
          {(error || saveFailed) && (
            <p role="alert" className="mt-1 text-xs text-status-progress">
              {saveFailed ? 'That change could not be saved.' : 'Could not refresh.'}
            </p>
          )}
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="text-xs text-gray-400 hover:text-brand-lime transition-colors flex items-center gap-1.5"
            aria-label="Mark all as read"
          >
            <CheckCircle2 size={12} />
            Mark all read
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        {(['all', 'unread'] as const).map(f => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded text-xs font-medium transition-all ${
              filter === f
                ? 'bg-brand-lime/10 text-brand-lime border border-brand-lime/20'
                : 'text-gray-400 hover:text-gray-200 border border-transparent'
            }`}
            aria-pressed={filter === f}
          >
            {f === 'all' ? 'All' : `Unread (${unreadCount})`}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        <AnimatePresence mode="popLayout">
          {filtered.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="All caught up"
              message={filter === 'unread' ? 'No unread notifications.' : 'No notifications yet.'}
            />
          ) : (
            filtered.map((n, i) => {
              const config = TYPE_CONFIG[n.type];
              const Icon = config.icon;

              return (
                <motion.div
                  key={n.id}
                  layout
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.3, delay: Math.min(i, 8) * 0.03, ease: [0.16, 1, 0.3, 1] }}
                  className={`flex items-start gap-4 bg-panel-card border border-panel-border rounded-lg p-4 group ${
                    !n.read ? 'border-l-2 border-l-brand-lime' : ''
                  }`}
                >
                  <Link
                    to={`/citizen/report/${n.ticket_id}`}
                    onClick={() => markRead(n)}
                    className="flex flex-1 min-w-0 items-start gap-4 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime"
                  >
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${config.bg}`}>
                      <Icon size={16} className={config.color} aria-hidden="true" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className={`text-sm font-medium ${!n.read ? 'text-gray-100' : 'text-gray-400'}`}>
                          {n.title}
                        </span>
                        {!n.read && (
                          <>
                            <span className="w-1.5 h-1.5 rounded-full bg-brand-lime shrink-0" aria-hidden="true" />
                            <span className="sr-only">unread</span>
                          </>
                        )}
                      </div>
                      <p className="text-xs text-gray-400 leading-relaxed">{n.message}</p>
                      <div className="flex items-center gap-3 mt-2">
                        <span className="flex items-center gap-1 text-[10px] text-gray-500">
                          <Clock size={10} aria-hidden="true" />
                          {timeAgo(n.timestamp)}
                        </span>
                        <span className="flex items-center gap-1 text-[10px] font-medium text-brand-lime">
                          View report
                          <ArrowRight size={10} aria-hidden="true" />
                        </span>
                      </div>
                    </div>
                  </Link>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => markRead(n)}
                      title="Mark as read"
                      className="shrink-0 p-1.5 rounded hover:bg-panel-border/30 text-gray-400 hover:text-gray-200 transition-all min-w-[28px] min-h-[28px] flex items-center justify-center"
                      aria-label={`Mark ${n.title} as read`}
                    >
                      <CheckCircle2 size={14} />
                    </button>
                  )}
                </motion.div>
              );
            })
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
