import React, { useEffect, useState } from 'react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { Scene } from '../../components/app/Scene';
import { kindName } from '../../components/app/kinds';
import { LoadError, Notice, Page, Spinner } from '../../components/ui/kit';
import { apiFetch, lastAnswer } from '../../lib/api';
import { areaWords, avgUhs, uhsBand, type WardHealthRow } from '../../lib/uhs';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { t } from '../../lib/i18n';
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
    return <LoadError title={t('The area scores did not load')} message={t('Check your connection and try again.')} onRetry={() => { setError(false); loadData(); }} />;
  }
  if (!pulse) return <Spinner label={t('Loading area scores')} shape={['notice', 'area']} />;

  const cityScore = avgUhs(wards);
  const scored = [...wards].sort((a, b) => (b.uhs_score ?? -1) - (a.uhs_score ?? -1));
  const best = scored.find(w => w.uhs_score !== null);
  const worst = scored.filter(w => w.uhs_score !== null).pop();

  const most = Math.max(1, ...pulse.trending_categories.map(c => c.count));

  return (
    <Page
      title={!best || !worst ? t('No area has enough reports yet')
        : uhsBand(worst.uhs_score).critical ? t('{area} needs the most help right now', { area: worst.name })
        : t('{area} is doing best right now', { area: best.name })}
      lead={t('Find your area, with who is responsible and whom to call.')}
    >
      {pulse.pulse_alerts.length > 0 && (
        <Notice late title={t('Needs attention')}>
          {pulse.pulse_alerts.map(alert => <p key={alert}>{alert}</p>)}
        </Notice>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_1.6fr]">
        <section className="flex flex-col justify-between gap-8 rounded-[36px] bg-forest p-8 text-white">
          <h2 className="text-2xl">{t('The whole city')}</h2>
          <p className="font-display text-[8rem] leading-[.8] tnum">{cityScore === null ? '?' : cityScore.toFixed(0)}<span className="text-3xl text-white/70"> / 100</span></p>
          <p className="text-lg"><strong>{t(uhsBand(cityScore).label)}.</strong> {pulse.critical_wards > 0 && (pulse.critical_wards === 1 ? t('1 area is critical.') : t('{n} areas are critical.', { n: pulse.critical_wards }))}</p>
        </section>
        <section className="tile !p-8">
          <h2 className="mb-5 text-2xl">{t('What is open most')}</h2>
          {pulse.trending_categories.length === 0 ? <p className="text-muted">{t('No open reports right now.')}</p> : (
            <ul className="space-y-3">
              {pulse.trending_categories.map(c => (
                <li key={c.category} className="flex items-center gap-4">
                  <Scene category={c.category} close className="h-12 w-12 shrink-0 rounded-[14px]" />
                  <span className="w-28 shrink-0 truncate font-bold">{kindName(c.category)}</span>
                  <span className="h-4 flex-1 overflow-hidden rounded-full bg-white"><span className="block h-full rounded-full bg-forest" style={{ width: `${(c.count / most) * 100}%` }} /></span>
                  <strong className="w-8 text-right tnum">{c.count}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="!mt-14">
        <h2 className="text-[2.2rem]">{t('Every area')}</h2>
        <p className="mb-6 mt-2 max-w-[70ch] text-muted">{t('Half of the score is the share of reports that are fixed, half is the share that are not late.')} {t('An area gets a score once it has {n} reports.', { n: 5 })} {t('Area edges are approximate, not official ward lines.')}</p>
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {scored.map(ward => {
            const band = uhsBand(ward.uhs_score);
            return (
              <li key={ward.id} className="tile flex flex-col gap-4 !p-7">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-2xl">{ward.name}</h3>
                    <p className={`mt-2 ${band.critical ? 'w-fit marked' : 'text-muted'}`}>{areaWords(ward)}</p>
                  </div>
                  <p className="font-display text-[3.6rem] leading-[.85] tnum">{ward.uhs_score === null ? <span className="text-sage" aria-label={t('No score')}>?</span> : ward.uhs_score.toFixed(0)}</p>
                </div>
                <div aria-hidden="true" className="h-4 overflow-hidden rounded-full bg-white">
                  <div className={`h-full rounded-full ${band.critical ? 'bg-pink' : 'bg-forest'}`} style={{ width: `${ward.uhs_score ?? 0}%` }} />
                </div>
                <p>{t('{fixed} fixed, {open} open, {late} late.', { fixed: ward.fixed, open: ward.open, late: ward.overdue })}</p>
                {ward.civic_body && (
                  <div className="mt-auto text-muted">
                    <p className="font-semibold text-ink">{ward.civic_body}</p>
                    <p className="mt-2 flex flex-wrap gap-2">{ward.helplines.map(n => <a key={n} href={`tel:${n}`} className="btn btn-sm btn-white tnum">{t('Call')} {n}</a>)}</p>
                    {ward.note && <p className="mt-2 text-sm">{ward.note}</p>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </Page>
  );
};
