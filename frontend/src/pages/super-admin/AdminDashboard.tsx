import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle, FileText, CheckCircle2, Users, TrendingUp, RotateCcw,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { MetricCard } from '../../components/ui/Card';
import { SkeletonCard } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiFetch } from '../../lib/api';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import type { Ticket } from '../../lib/types';
import type { Officer } from '../../lib/types';
import { isOpenStatus, isResolvedStatus } from '../../lib/ticketStatus';
import { TicketPanel } from '../dept/TicketPanel';
import { StatusBadge } from '../dept/ui';




function formatDate(dateStr: string): string {
  if (!dateStr) return 'N/A';
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

export const AdminDashboard: React.FC = () => {
  useDocumentTitle('Admin Dashboard');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [officers, setOfficers] = useState<Officer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const loadData = () => {
    setLoading(true);
    setError(null);
    Promise.all([
      apiFetch('/api/tickets'),
      apiFetch('/api/officers'),
    ])
      .then(async ([ticketRes, officerRes]) => {
        if (!ticketRes.ok) throw new Error(`Tickets API error (${ticketRes.status})`);
        if (!officerRes.ok) throw new Error(`Officers API error (${officerRes.status})`);
        return Promise.all([ticketRes.json(), officerRes.json()]);
      })
      .then(([ticketData, officerData]) => {
        setTickets(ticketData);
        setOfficers(officerData);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message || 'Failed to load dashboard data');
        setLoading(false);
      });
  };

  useEffect(() => { loadData(); }, []);

  const totalTickets = tickets.length;
  const openTickets = tickets.filter(t => isOpenStatus(t.status)).length;
  const resolvedTickets = tickets.filter(t => isResolvedStatus(t.status)).length;
  // Count field officers only. DepartmentDashboard filters the same way, so
  // the two dashboards can no longer report different headcounts for the same
  // roster pulled from /api/officers.
  const activeOfficers = officers.filter(o => o.is_active && o.role === 'officer').length;
  // Sort by created_at descending before slicing. The old `slice(-5).reverse()`
  // assumed the API always returns oldest-first; when it returns newest-first
  // that silently surfaced the 5 OLDEST tickets as "Recent Tickets".
  const recentTickets = [...tickets]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 5);

  if (error) {
    return (
      <div className="p-6 max-w-6xl mx-auto min-h-screen">
        <div role="alert" className="flex flex-col items-center justify-center py-24">
          <div className="w-14 h-14 rounded-full bg-status-escalated/10 border border-status-escalated/30 flex items-center justify-center mb-4">
            <AlertTriangle size={24} className="text-status-escalated" />
          </div>
          <h3 className="text-base font-semibold mb-1.5">Failed to load dashboard</h3>
          <p className="text-sm text-gray-400 max-w-xs mb-5">{error}</p>
          <button
            type="button"
            aria-label="Retry loading dashboard"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-lime text-background font-semibold text-xs rounded hover:bg-brand-dim transition-all disabled:opacity-50"
          >
            <RotateCcw size={14} className={loading ? 'animate-spin' : ''} />
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 min-h-screen">

      <div className="border-b border-panel-border pb-6">
        <h1 className="text-2xl font-serif italic font-bold">Super Admin Dashboard</h1>
        <p className="text-gray-500 text-xs mt-1">
          System-wide overview — ticket metrics, active officers, and recent activity.
        </p>
      </div>

      {loading ? (
        <div role="status" className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <MetricCard label="Total Tickets" icon={<FileText size={18} />}>
              {totalTickets}
            </MetricCard>
            <MetricCard label="Open" icon={<TrendingUp size={18} />}>
              {openTickets}
            </MetricCard>
            <MetricCard label="Resolved" icon={<CheckCircle2 size={18} />} accent>
              {resolvedTickets}
            </MetricCard>
            <MetricCard label="Active Officers" icon={<Users size={18} />}>
              {activeOfficers}
            </MetricCard>
          </div>

          <div className="bg-panel-card border border-panel-border rounded-lg card-glow overflow-hidden">
            <div className="px-5 py-4 border-b border-panel-border flex items-center justify-between">
              <h3 className="text-sm font-semibold">Recent Tickets</h3>
              <span className="text-[10px] font-mono text-gray-500">{recentTickets.length} entries</span>
            </div>
            {recentTickets.length === 0 ? (
              <div className="flex flex-col items-center py-12 text-center">
                <FileText size={28} className="text-gray-600 mb-3" />
                <p className="text-sm text-gray-500">No tickets found.</p>
              </div>
            ) : (
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-panel-border text-gray-500 text-[10px] font-mono uppercase tracking-wider">
                      <th className="text-left px-5 py-3 font-medium">ID</th>
                      <th className="text-left px-5 py-3 font-medium">Category</th>
                      <th className="text-left px-5 py-3 font-medium">Status</th>
                      <th className="text-left px-5 py-3 font-medium">Priority</th>
                      <th className="text-left px-5 py-3 font-medium">Created</th>
                      <th className="text-left px-5 py-3 font-medium">SLA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentTickets.map((ticket, i) => (
                      <motion.tr
                        key={ticket.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.3, delay: i * 0.05, ease: [0.16, 1, 0.3, 1] }}
                        onClick={() => setOpenId(ticket.id)}
                        className="border-b border-panel-border/50 hover:bg-panel-bg/60 transition-colors cursor-pointer"
                      >
                        <td className="px-5 py-3 font-mono">
                          <button type="button" className="focus-ring text-brand-lime underline" onClick={() => setOpenId(ticket.id)}>
                            #{ticket.id.slice(0, 8)}
                          </button>
                        </td>
                        <td className="px-5 py-3 text-foreground font-medium">{ticket.category}</td>
                        <td className="px-5 py-3">
                          <StatusBadge status={ticket.status} />
                        </td>
                        <td className="px-5 py-3">
                          <Badge type="priority" value={ticket.priority_score >= 3 ? 'high' : ticket.priority_score === 2 ? 'medium' : 'low'} />
                        </td>
                        <td className="px-5 py-3 text-gray-500 font-mono">{formatDate(ticket.created_at)}</td>
                        <td className="px-5 py-3">
                          <SlaCountdown
                            expectedResolutionAt={ticket.expected_resolution_at}
                            status={ticket.status}
                          />
                        </td>
                      </motion.tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
      {tickets.filter(t => t.id === openId).map(t => (
        <TicketPanel key={t.id} ticket={t} officers={officers} role="super_admin" onClose={() => setOpenId(null)} onChanged={loadData} />
      ))}
    </div>
  );
};
