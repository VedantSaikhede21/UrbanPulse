import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapContainer, Marker } from 'react-leaflet';
import { JoinButton, supportWords } from '../../components/app/JoinButton';
import { Scene } from '../../components/app/Scene';
import { Share } from '../../components/app/Share';
import { Steps } from '../../components/app/Steps';
import { kindName } from '../../components/app/kinds';
import { BaseMap } from '../../components/map/BaseMap';
import { placePin } from '../../components/map/pins';
import { LoadError, Notice, Page, Spinner } from '../../components/ui/kit';
import { useAuth } from '../../context/AuthContext';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { rememberReturnTo } from '../../lib/auth';
import { apiFetch, lastAnswer } from '../../lib/api';
import { t } from '../../lib/i18n';
import { isOverdue, isResolvedStatus, statusDescription } from '../../lib/ticketStatus';
import { dueWords, formatWhen, lateWords } from '../../lib/time';
import type { PublicTicket, Ticket } from '../../lib/types';

interface Report extends PublicTicket {
  area: string | null;
  civic_body: string | null;
  helplines: string[];
  escalated: boolean;
  resident_verdict: string | null;
  reopened_count: number;
}

/** One report as anyone may see it: what, where, how far. Never who. */
export const PublicReport: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user, role } = useAuth();
  const path = `/api/tickets/${id}/public`;
  const [report, setReport] = useState<Report | null>(() => lastAnswer(path) ?? null);
  const [problem, setProblem] = useState<'missing' | 'offline' | null>(null);
  const [joined, setJoined] = useState(false);
  const [own, setOwn] = useState(false);
  useDocumentTitle(report ? kindName(report.category) : 'Report');

  const load = useCallback(() => {
    apiFetch(path)
      .then(async res => {
        if (res.status === 404 || res.status === 422) setProblem('missing');
        else if (!res.ok) throw new Error('report');
        else {
          setReport(await res.json());
          setProblem(null);
        }
      })
      .catch(() => setProblem('offline'));
  }, [path]);
  useEffect(load, [load]);
  useAutoRefresh(load, 30000);

  const resident = role === 'citizen';
  useEffect(() => {
    if (!resident) return;
    const ids = (list: string) => apiFetch(list).then(res => (res.ok ? res.json() : [])).then((rows: { id: string }[]) => rows.some(r => r.id === id));
    ids('/api/me/joined').then(setJoined).catch(() => {});
    ids('/api/tickets').then(setOwn).catch(() => {});
  }, [resident, id]);

  if (!report) {
    if (!problem) return <Spinner label={t('Loading the report')} />;
    if (problem === 'offline') return <LoadError title={t('The report did not load')} message={t('Check your connection and try again.')} onRetry={() => { setProblem(null); load(); }} />;
    return (
      <div className="app"><Page narrow title={t('This report is not public')} lead={t('The link may be old, or the report was taken down.')}>
        <Link to="/public-map" className="btn btn-main">{t('See the city map')}</Link>
      </Page></div>
    );
  }

  const fixed = isResolvedStatus(report.status);
  const headline = fixed ? (report.resident_verdict === 'fixed' ? t('Fixed, and confirmed by the person who reported it') : t('Fixed'))
    : !report.expected_resolution_at ? statusDescription(report.status)
    : isOverdue(report as Pick<Ticket, 'status' | 'expected_resolution_at'>) ? lateWords(report.expected_resolution_at) : dueWords(report.expected_resolution_at);

  return (
    <div className="app">
      <div className="mx-auto max-w-[1480px] space-y-4 px-4 pb-16 pt-7 md:px-8">
        {problem === 'offline' && <Notice>{t('Could not refresh. This may be out of date.')}</Notice>}
        <section className="moves on-forest grid overflow-hidden rounded-[36px] bg-forest text-white lg:grid-cols-[1.5fr_1fr]">
          <div className="flex min-h-[420px] flex-col justify-between gap-8 p-8 md:p-10">
            <p className="text-xl font-semibold">{kindName(report.category)}{report.area && `, ${report.area}`}</p>
            <div>
              <h1 className="text-balance text-[clamp(2.8rem,5vw,4.8rem)] !leading-[.92]">{headline}</h1>
              {report.description && <p className="mt-4 max-w-[52ch] text-xl text-white/90">{report.description}</p>}
            </div>
            <div className="max-w-[640px]"><Steps status={report.status} onForest /></div>
          </div>
          <Scene category={report.category} className="h-full min-h-[260px] w-full" />
        </section>
        <div className="grid gap-4 lg:grid-cols-[1fr_1.5fr]">
          <section className="flex flex-col justify-between gap-8 rounded-[36px] bg-leaf p-8">
            <div>
              <h2 className="text-[2.2rem]">{own ? t('This is your report') : report.support_count ? supportWords(report.support_count) : fixed ? t('This one is done') : t('Do you have this problem too?')}</h2>
              <p className="mt-2 text-lg text-muted">
                {t('Sent {when}.', { when: formatWhen(report.created_at) })}{' '}
                {report.escalated && !fixed && t('It passed its deadline and was raised with the department.')}{' '}
                {report.reopened_count > 0 && (report.reopened_count === 1 ? t('It was opened again once after a repair.') : t('It was opened again {n} times after a repair.', { n: report.reopened_count }))}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              {own ? <Link to={`/citizen/report/${report.id}`} className="btn btn-main">{t('Open your report')}</Link>
                : resident && !fixed ? <JoinButton ticket={report} joined={joined} className={`btn ${joined ? '' : 'btn-main'}`} onChange={(next, isIn) => { setReport(r => r && { ...r, ...next }); setJoined(isIn); }} />
                : !user && !fixed && <Link to="/auth/citizen-login" onClick={() => rememberReturnTo(`/r/${report.id}`)} className="btn btn-main">{t('Sign in to say Me too')}</Link>}
              <Share id={report.id} title={`${kindName(report.category)}, UrbanPulse`} className="btn btn-white" />
            </div>
            {report.civic_body && (
              <p className="text-muted">{t('Responsible: {name}.', { name: report.civic_body })}{report.helplines.length > 0 && <> {t('Call')} {report.helplines.map((n, i) => <React.Fragment key={n}>{i > 0 && ', '}<a href={`tel:${n}`} className="link text-ink tnum">{n}</a></React.Fragment>)}</>}</p>
            )}
          </section>
          <div className="isolate h-[420px] overflow-hidden rounded-[36px]">
            <MapContainer key={report.id} center={[report.latitude, report.longitude]} zoom={15} className="h-full w-full" scrollWheelZoom={false}>
              <BaseMap />
              <Marker position={[report.latitude, report.longitude]} icon={placePin} title={t('Reported spot')} alt={t('Reported spot')} />
            </MapContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
