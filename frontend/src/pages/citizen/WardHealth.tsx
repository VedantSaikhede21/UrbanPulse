import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, TrendingUp, MapPin, Phone } from 'lucide-react';
import { SkeletonCard } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useBreadcrumbs } from '../../hooks/useBreadcrumbs';
import { Breadcrumbs } from '../../components/ui/Breadcrumbs';
import { apiFetch } from '../../lib/api';
import { avgUhs, uhsBand, type WardHealthRow } from '../../lib/uhs';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import type { CityPulse } from '../../lib/types';


export const WardHealth: React.FC = () => {
  useDocumentTitle('Ward Health');
  const breadcrumbs = useBreadcrumbs();
  const [wards, setWards] = useState<WardHealthRow[]>([]);
  const [pulse, setPulse] = useState<(CityPulse & { score_explanation?: string }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = () => {
    Promise.all([
      apiFetch('/api/analytics/wards'),
      apiFetch('/api/analytics/city-pulse'),
    ])
      .then(([wardsRes, pulseRes]) => {
        if (!wardsRes.ok || !pulseRes.ok) throw new Error('ward data');
        return Promise.all([wardsRes.json(), pulseRes.json()]);
      })
      .then(([wardsData, pulseData]) => {
        setWards(wardsData);
        setPulse(pulseData);
        setError(null);
        setLoading(false);
      })
      .catch(() => {
        setError("We couldn't load ward data. Check your connection and try again.");
        setLoading(false);
      });
  };

  useEffect(() => {
    loadData();
  }, []);

  useAutoRefresh(loadData, 60000);

  if (error && !pulse) {
    return (
      <div className="p-6 max-w-6xl mx-auto min-h-screen">
        <EmptyState
          icon={AlertTriangle}
          title="Failed to load ward data"
          message={error}
          action={{ label: 'Retry', onClick: () => { setLoading(true); setError(null); loadData(); } }}
        />
      </div>
    );
  }

  const cityScore = avgUhs(wards);

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-8 min-h-screen">
      <Breadcrumbs items={breadcrumbs} />

      {/* Header */}
      <div className="border-b border-border-default pb-6">
        <h1 className="text-2xl font-serif italic font-bold">Ward Health View</h1>
        <p className="text-text-tertiary text-xs mt-1">
          Urban Health Score (UHS) by area, worked out from the reports filed there, and who is responsible for each.
        </p>
      </div>

      {/* Loading */}
      {loading ? (
        <div role="status" aria-live="polite" className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {Array.from({ length: 3 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : (
        <>
          {/* City Summary */}
          {pulse && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-surface-card border border-border-default p-6 rounded flex items-center justify-between">
                <div className="space-y-1.5">
                  <span className="text-text-tertiary text-[10px] font-mono uppercase tracking-wider block">City Avg UHS</span>
                  <span className="text-3xl font-serif italic font-bold block">{cityScore === null ? '—' : cityScore.toFixed(1)}</span>
                </div>
                <div className="w-12 h-12 rounded bg-brand-soft flex items-center justify-center text-brand-lime border border-brand-lime/10">
                  <Activity size={20} />
                </div>
              </div>
              <div className="bg-surface-card border border-border-default p-6 rounded flex items-center justify-between">
                <div className="space-y-1.5">
                  <span className="text-text-tertiary text-[10px] font-mono uppercase tracking-wider block">Areas Covered</span>
                  <span className="text-3xl font-serif italic font-bold block">{wards.length}</span>
                </div>
                <div className="w-12 h-12 rounded bg-surface-raised flex items-center justify-center text-text-secondary border border-border-default">
                  <MapPin size={20} />
                </div>
              </div>
              <div className="bg-surface-card border border-border-default p-6 rounded flex items-center justify-between">
                <div className="space-y-1.5">
                  <span className="text-text-tertiary text-[10px] font-mono uppercase tracking-wider block">Critical Areas</span>
                  <span className={`text-3xl font-serif italic font-bold block ${pulse.critical_wards > 0 ? 'text-status-escalated' : 'text-status-resolved'}`}>
                    {pulse.critical_wards}
                  </span>
                </div>
                <div className="w-12 h-12 rounded bg-surface-raised flex items-center justify-center text-text-secondary border border-border-default">
                  <AlertTriangle size={20} />
                </div>
              </div>
            </div>
          )}

          {/* Ward Cards */}
          <div className="space-y-4">
            <h2 className="text-lg font-serif italic font-bold">Area Scores</h2>
            <p className="text-xs text-text-tertiary leading-relaxed max-w-3xl">
              {pulse?.score_explanation} Area boundaries are approximate, not official ward lines.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {wards.map(ward => {
                const band = uhsBand(ward.uhs_score);
                return (
                  <div key={ward.id} className="bg-surface-card border border-border-default rounded-lg p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold text-foreground">{ward.name}</h3>
                      <span className={`text-[11px] font-semibold uppercase tracking-wider ${band.text}`}>{band.label}</span>
                    </div>

                    {ward.uhs_score !== null && (
                      <div className="space-y-1.5">
                        <div className="flex items-end justify-between">
                          <span className={`text-2xl font-bold font-serif italic ${band.text}`}>{ward.uhs_score.toFixed(1)}</span>
                          <span className="text-[10px] font-mono text-text-tertiary">/ 100</span>
                        </div>
                        <div className="h-2 bg-border-default rounded-full overflow-hidden" aria-hidden="true">
                          <div className={`h-full rounded-full ${band.bar}`} style={{ width: `${ward.uhs_score}%` }} />
                        </div>
                      </div>
                    )}

                    <p className="text-xs text-text-secondary">
                      {ward.total} report{ward.total === 1 ? '' : 's'} counted · {ward.fixed} fixed · {ward.open} open · {ward.overdue} past the deadline
                    </p>

                    {ward.civic_body && (
                      <div className="border-t border-border-default pt-2 text-xs text-text-tertiary space-y-1">
                        <p>Responsible body: <span className="text-text-secondary">{ward.civic_body}</span></p>
                        <p className="flex items-center gap-2">
                          <Phone size={11} aria-hidden="true" />
                          Helpline
                          {ward.helplines.map(n => <a key={n} href={`tel:${n}`} className="underline hover:text-brand-lime">{n}</a>)}
                        </p>
                        {ward.note && <p>{ward.note}</p>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Trending Categories */}
          {pulse && pulse.trending_categories.length > 0 && (
            <div className="bg-surface-card border border-border-default rounded-lg p-5 space-y-3">
              <div className="flex items-center gap-2">
                <TrendingUp size={16} className="text-brand-lime" />
                <h3 className="text-sm font-semibold">Most open reports by type</h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {pulse.trending_categories.map(c => (
                  <div
                    key={c.category}
                    className="bg-surface-raised border border-border-default rounded px-3 py-1.5 text-xs flex items-center gap-2"
                  >
                    <span className="text-foreground">{c.category}</span>
                    <span className="text-brand-lime font-mono font-bold">{c.count}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Pulse Alerts */}
          {pulse && pulse.pulse_alerts.length > 0 && (
            <div className="space-y-2">
              {pulse.pulse_alerts.map((alert, i) => (
                <div
                  key={i}
                  className="bg-status-progress/10 border border-status-progress/30 text-status-progress text-xs px-4 py-3 rounded flex items-start gap-2"
                >
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                  <span>{alert}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
