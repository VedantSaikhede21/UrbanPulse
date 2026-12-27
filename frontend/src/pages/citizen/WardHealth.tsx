import React, { useEffect, useState } from 'react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { Bars, Figures, LoadError, Notice, Page, Section, Spinner } from '../../components/ui/kit';
import { apiFetch, lastAnswer } from '../../lib/api';
import { avgUhs, uhsBand, type WardHealthRow } from '../../lib/uhs';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { plural } from '../../lib/time';
import type { CityPulse } from '../../lib/types';

type Pulse = CityPulse & { score_explanation?: string };

export const WardHealth: React.FC = () => {
  useDocumentTitle('My area');
  const [wards, setWards] = useState<WardHealthRow[]>(() => lastAnswer('/api/analytics/wards') ?? []);
  const [pulse, setPulse] = useState<Pulse | null>(() => (lastAnswer<WardHealthRow[]>('/api/analytics/wards') && lastAnswer<Pulse>('/api/analytics/city-pulse')) ?? null);
  const [error, setError] = useState(false);

  const loadData = () => {
    Promise.all([apiFetch('/api/analytics/wards'), apiFetch('/api/analytics/city-pulse')])
      .then(([wardsRes, pulseRes]) => {
        if (!wardsRes.ok || !pulseRes.ok) throw new Error('ward data');
        return Promise.all([wardsRes.json(), pulseRes.json()]);
      })
      .then(([wardsData, pulseData]) => {
        setWards(wardsData);
        setPulse(pulseData);
        setError(false);
      })
      .catch(() => setError(true));
  };

  useEffect(loadData, []);
  useAutoRefresh(loadData, 60000);

  if (error && !pulse) {
    return <LoadError title="The area scores did not load" message="Check your connection and try again." onRetry={() => { setError(false); loadData(); }} />;
  }
  if (!pulse) return <Spinner label="Loading area scores" />;

  const cityScore = avgUhs(wards);
  const scored = [...wards].sort((a, b) => (b.uhs_score ?? -1) - (a.uhs_score ?? -1));
  const best = scored[0]?.uhs_score != null ? scored[0] : null;

  return (
    <Page
      title={best ? `${best.name} is doing best right now` : 'No area has enough reports yet'}
      lead={cityScore === null ? 'A score appears once enough problems have been reported.' : `The city as a whole stands at ${cityScore.toFixed(0)} out of 100. Find your area below, with who is responsible and whom to call.`}
    >
      {pulse.pulse_alerts.length > 0 && (
        <Notice late title="Needs attention">
          {pulse.pulse_alerts.map(alert => <p key={alert}>{alert}</p>)}
        </Notice>
      )}

      <Figures items={[
        { label: 'City score', value: cityScore === null ? '?' : cityScore.toFixed(1), note: uhsBand(cityScore).label },
        { label: 'Areas covered', value: wards.length },
        { label: 'Critical areas', value: pulse.critical_wards, late: pulse.critical_wards > 0 },
      ]} />

      <Section title="Every area" note={<>{pulse.score_explanation} Area edges are approximate, not official ward lines.</>}>
        <ul className="border-t-[1.5px] border-sage">
          {scored.map(ward => {
            const band = uhsBand(ward.uhs_score);
            return (
              <li key={ward.id} className="grid gap-x-10 gap-y-4 border-b border-line py-6 md:grid-cols-[110px_minmax(0,1fr)_300px]">
                <p className="font-display text-[3rem] leading-none tnum">
                  {ward.uhs_score === null ? <span className="text-sage" aria-label="No score">?</span> : ward.uhs_score.toFixed(0)}
                </p>
                <div>
                  <h3 className="flex flex-wrap items-baseline gap-x-4 text-xl font-semibold">
                    {ward.name}
                    <span className={`text-base ${band.critical ? 'marked' : 'font-normal text-muted'}`}>{band.label}</span>
                  </h3>
                  <div aria-hidden="true" className="my-3 h-2.5 overflow-hidden rounded-full bg-line/70">
                    <div className={`h-full rounded-full ${band.critical ? 'bg-pink' : 'bg-forest'}`} style={{ width: `${ward.uhs_score ?? 0}%` }} />
                  </div>
                  <p className="text-muted">
                    {plural(ward.total, 'report')}: {ward.fixed} fixed, {ward.open} open, {ward.overdue} past the deadline.
                  </p>
                </div>
                {ward.civic_body && (
                  <div className="text-sm text-muted">
                    <p className="text-base text-ink">{ward.civic_body}</p>
                    <p className="mt-1 flex flex-wrap gap-x-3">
                      Call {ward.helplines.map(n => <a key={n} href={`tel:${n}`} className="link text-ink tnum">{n}</a>)}
                    </p>
                    {ward.note && <p className="mt-1">{ward.note}</p>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      {pulse.trending_categories.length > 0 && (
        <Section title="What is open most" className="max-w-2xl">
          <Bars rows={pulse.trending_categories.map(c => ({ label: c.category, value: c.count }))} />
        </Section>
      )}
    </Page>
  );
};
