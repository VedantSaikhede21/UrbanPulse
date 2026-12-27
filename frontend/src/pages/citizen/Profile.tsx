import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { CheckCircle2, Award, FileText, TrendingUp, MapPin, Calendar, Target } from 'lucide-react';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { isResolvedStatus } from '../../lib/ticketStatus';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useBreadcrumbs } from '../../hooks/useBreadcrumbs';
import { Breadcrumbs } from '../../components/ui/Breadcrumbs';
import { apiFetch } from '../../lib/api';
import type { Ticket } from '../../lib/types';
import { LinkPhone } from './LinkPhone';


export const Profile: React.FC = () => {
  useDocumentTitle('My Profile');
  const breadcrumbs = useBreadcrumbs();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [me, setMe] = useState<{ name?: string | null; email?: string | null; phone?: string | null } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/me')
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (!cancelled) setMe(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [attempt]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiFetch('/api/tickets')
      .then(async res => {
        if (!res.ok) throw new Error(`Tickets API error (${res.status})`);
        const data = await res.json();
        const items = Array.isArray(data) ? data : data.tickets;
        if (!Array.isArray(items)) throw new Error('Tickets API returned an invalid response');
        return items as Ticket[];
      })
      .then(data => {
        if (!cancelled) {
          setTickets(data);
          setError(null);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTickets([]);
          setError("We couldn't load your reports.");
          setLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, [attempt]);

  // Both mean the work was reported done; only `verified` has been checked.
  const resolvedCount = tickets.filter(t => isResolvedStatus(t.status)).length;
  const verifiedCount = tickets.filter(t => t.status === 'verified').length;
  const unknown = loading || error !== null;
  const resolutionRate = tickets.length > 0 ? Math.round((resolvedCount / tickets.length) * 100) : 0;

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-8 min-h-screen text-foreground font-sans">
      <Breadcrumbs items={breadcrumbs} />
      <div className="border-b border-border-default pb-6">
        <h1 className="text-2xl font-serif italic font-bold">Citizen Profile</h1>
        <p className="text-text-tertiary text-xs mt-1">Your account and the reports you have filed.</p>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-status-escalated/30 bg-status-escalated/10 px-4 py-3 text-sm text-status-escalated">
          {error}{' '}
          <button type="button" onClick={() => setAttempt(n => n + 1)} className="underline">Try again</button>
        </div>
      )}

      {me && (
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg border border-border-default bg-panel-card p-5 text-sm">
          {([['Name', me.name], ['Email', me.email], ['Phone', me.phone]] as const).map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-text-tertiary">{label}</dt>
              <dd className="break-all">{value || 'Not set'}</dd>
            </div>
          ))}
        </dl>
      )}
      {me && !me.phone && <LinkPhone onLinked={() => setAttempt(n => n + 1)} />}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="bg-panel-card border border-border-default rounded-lg p-6 card-glow"
        >
          <div className="flex items-center gap-4 mb-4">
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-brand-lime/20 to-brand-lime/5 border border-brand-lime/20 flex items-center justify-center">
              <CheckCircle2 size={22} className="text-brand-lime" />
            </div>
            <div>
              <p className="text-xs text-text-tertiary">Reports Fixed</p>
              <p className="text-2xl font-bold font-serif italic text-brand-lime">{unknown ? '—' : resolvedCount}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Award size={14} className="text-text-tertiary" />
              <span className="text-xs text-text-tertiary">{unknown ? 'Marked fixed' : `${verifiedCount} of them verified`}</span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="bg-panel-card border border-border-default rounded-lg p-6 card-glow"
        >
          <div className="flex items-center gap-4 mb-4">
            <div className="w-12 h-12 rounded-full bg-status-new/10 border border-status-new/30 flex items-center justify-center">
              <FileText size={22} className="text-status-new" />
            </div>
            <div>
              <p className="text-xs text-text-tertiary">Total Reports</p>
              <p className="text-2xl font-bold font-serif italic">{unknown ? '—' : tickets.length}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <TrendingUp size={14} className="text-text-tertiary" />
            <span className="text-xs text-text-tertiary">{unknown ? '' : `${tickets.length - resolvedCount} still open`}</span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="bg-panel-card border border-border-default rounded-lg p-6 card-glow"
        >
          <div className="flex items-center gap-4 mb-4">
            <div className="w-12 h-12 rounded-full bg-status-progress/10 border border-status-progress/30 flex items-center justify-center">
              <Target size={22} className="text-status-progress" />
            </div>
            <div>
              <p className="text-xs text-text-tertiary">Share Fixed</p>
              <p className="text-2xl font-bold font-serif italic">
                {unknown || tickets.length === 0 ? '—' : `${resolutionRate}%`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Target size={14} className="text-text-tertiary" />
            <span className="text-xs text-text-tertiary">Share of your reports marked fixed</span>
          </div>
        </motion.div>
      </div>

      <div className="space-y-4">
        <h2 className="text-lg font-serif italic font-bold">Recent Activity</h2>
        {loading ? (
          <div role="status" aria-live="polite" className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-16 shimmer rounded-lg" />
            ))}
          </div>
        ) : error ? (
          <p className="text-sm text-text-tertiary">Not available right now.</p>
        ) : tickets.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center bg-panel-card border border-border-default rounded-lg" role="status" aria-label="No activity yet">
            <div className="w-14 h-14 rounded-full bg-surface-raised border border-border-default flex items-center justify-center mb-4">
              <FileText size={24} className="text-text-tertiary" />
            </div>
            <h3 className="text-base font-semibold mb-1.5">No activity yet</h3>
            <p className="text-sm text-text-tertiary max-w-xs">Reports you file will appear here with status updates.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {tickets.map((ticket, i) => (
              <motion.div
                key={ticket.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: Math.min(i, 8) * 0.04, ease: [0.16, 1, 0.3, 1] }}
              >
              <Link
                to={`/citizen/report/${ticket.id}`}
                className="hover:border-brand-lime/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime flex items-center justify-between bg-panel-card border border-border-default rounded-lg p-4"
              >
                <div className="flex items-center gap-3">
                  <div className="flex items-center justify-center w-8 h-8 rounded-full bg-border-default/30">
                    <MapPin size={14} className="text-text-tertiary" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-text-primary">{ticket.category}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <Calendar size={10} className="text-text-tertiary" />
                      <span className="text-[10px] text-text-tertiary">{ticket.created_at ? new Date(ticket.created_at).toLocaleDateString() : 'Recently'}</span>
                    </div>
                  </div>
                </div>
                <StatusBadge ticket={ticket} />
              </Link>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
