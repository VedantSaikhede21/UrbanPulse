import React, { useState } from 'react';
import { CheckCircle2, Clock, Mail, Phone, Shield, User, Building2 } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Breadcrumbs } from '../../components/ui/Breadcrumbs';
import { useBreadcrumbs } from '../../hooks/useBreadcrumbs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  ROLE_LABELS, apiJson, byUrgency, isDone, isOverdue, priorityLevel, shortId, useLoad,
  type Me, type StaffTicket,
} from '../../lib/staff';
import type { Officer } from '../../lib/types';
import { TicketPanel } from '../dept/TicketPanel';
import { LoadError, Spinner, Stat, StatusBadge } from '../dept/ui';

export const OfficerProfile: React.FC = () => {
  useDocumentTitle('Officer Profile');
  const breadcrumbs = useBreadcrumbs();
  const [openId, setOpenId] = useState<string | null>(null);

  const { data, error, loading, reload } = useLoad(async () => {
    const [me, officers, tickets] = await Promise.all([
      apiJson<Me>('/api/me'),
      apiJson<Officer[]>('/api/officers'),
      apiJson<StaffTicket[]>('/api/tickets'),
    ]);
    return { me, officers, mine: tickets.filter(t => t.assigned_officer_id === me.id) };
  });

  if (loading) return <Spinner label="Loading your profile" />;
  if (!data) return <LoadError title="Failed to load profile" message={error!} onRetry={reload} />;

  const { me, officers, mine } = data;
  const department = me.department ?? officers.find(o => o.id === me.id)?.department;
  const active = mine.filter(t => !isDone(t)).sort(byUrgency);

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-8 min-h-screen">
      <Breadcrumbs items={breadcrumbs} />
      <div className="border-b border-border-default pb-6">
        <h1 className="text-2xl font-serif italic font-bold">Officer Profile</h1>
        <p className="text-text-tertiary text-xs mt-1">Your account and the tickets in your name.</p>
      </div>

      <div className="bg-panel-card border border-border-default rounded-lg p-6 space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-full bg-brand-soft border border-brand-lime/20 flex items-center justify-center">
            <User size={24} className="text-brand-lime" />
          </div>
          <div>
            <h2 className="text-lg font-bold">{me.name || 'No name set'}</h2>
            <p className="text-xs text-text-tertiary">{ROLE_LABELS[me.role] ?? me.role}</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-text-tertiary">
          <span className="flex items-center gap-2"><Mail size={12} /> {me.email || 'No email'}</span>
          <span className="flex items-center gap-2"><Phone size={12} /> {me.phone || 'No phone'}</span>
          <span className="flex items-center gap-2"><Building2 size={12} /> Department: {department ?? 'None'}</span>
          <span className="flex items-center gap-2 font-mono"><Shield size={12} /> Login ID: {me.id}</span>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat label="Open" value={active.filter(t => t.status !== 'needs_review').length} />
        <Stat label="Overdue" value={active.filter(t => isOverdue(t)).length} tone="text-status-escalated" />
        <Stat label="Waiting for review" value={active.filter(t => t.status === 'needs_review').length} tone="text-status-progress" />
        <Stat label="Completed" value={mine.filter(isDone).length} tone="text-status-resolved" />
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-4 flex items-center gap-2"><Clock size={14} /> Active Tickets ({active.length})</h3>
        {active.length === 0 ? (
          <div className="flex flex-col items-center py-12 text-center bg-panel-card border border-border-default rounded-lg" role="status">
            <CheckCircle2 size={24} className="text-brand-lime mb-3" />
            <p className="text-sm text-text-tertiary">No tickets assigned. Queue is clear.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {active.map(t => (
              <button type="button" key={t.id} onClick={() => setOpenId(t.id)}
                className="focus-ring w-full text-left bg-panel-card border border-border-default rounded-lg p-4 flex items-center justify-between hover:border-brand-lime/30">
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-2 mb-1">
                    <span className="text-xs font-mono text-text-tertiary">{shortId(t.id)}</span>
                    <StatusBadge status={t.status} />
                  </span>
                  <span className="block font-medium text-sm truncate">{t.category}</span>
                  <span className="block text-xs text-text-tertiary truncate">{t.description}</span>
                </span>
                <span className="shrink-0 ml-3"><Badge type="priority" value={priorityLevel(t.priority_score)} /></span>
              </button>
            ))}
          </div>
        )}
      </div>

      {mine.filter(t => t.id === openId).map(t => (
        <TicketPanel key={t.id} ticket={t} officers={officers} role={me.role} onClose={() => setOpenId(null)} onChanged={reload} />
      ))}
    </div>
  );
};
