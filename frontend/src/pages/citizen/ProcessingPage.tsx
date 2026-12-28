import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AgentTrace } from '../../components/ui/AgentTrace';
import { Notice, Page, plainButton } from '../../components/ui/kit';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useTriageStream } from '../../hooks/useTriageStream';
import { apiFetch } from '../../lib/api';
import { t } from '../../lib/i18n';
import { statusLabel } from '../../lib/ticketStatus';
import type { Ticket } from '../../lib/types';

const OPENS_AFTER_MS = 30000;

export const ProcessingPage: React.FC = () => {
  useDocumentTitle('Sorting your report');
  const { ticketId } = useParams<{ ticketId: string }>();
  const navigate = useNavigate();
  const [run, setRun] = useState(0);
  const { steps, phase, result, error: streamError } = useTriageStream(ticketId ?? null, run);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [aiDegraded, setAiDegraded] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const done = phase === 'done';
  const error = retryError ?? streamError;
  const reportPath = `/citizen/report/${ticketId}`;

  useEffect(() => {
    if (!done) return;
    // Whether triage ran without AI is the server's answer, not the stream's.
    apiFetch(`/api/tickets/${ticketId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((t: Ticket | null) => setAiDegraded(Boolean(t?.ai_degraded)))
      .catch(() => { /* the note is extra; without it nothing is lost */ });
  }, [done, ticketId]);

  async function tryAgain() {
    setRetryError(null);
    setRetrying(true);
    try {
      if (phase === 'failed') {
        const res = await apiFetch(`/api/tickets/${ticketId}/retry-triage`, { method: 'POST' });
        // 409: it is no longer failed, so just follow it again.
        if (!res.ok && res.status !== 409) throw new Error();
      }
      setRun(r => r + 1);
    } catch {
      setRetryError('Could not restart just now. Please try again in a minute.');
    } finally {
      setRetrying(false);
    }
  }

  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => navigate(reportPath), OPENS_AFTER_MS);
    return () => clearTimeout(timer);
  }, [done, navigate, reportPath]);

  useEffect(() => {
    if (steps.length) end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [steps, done]);

  return (
    <Page
      narrow
      title={done ? t('Sorted and sent to the right team') : error ? t('Your report is saved') : t('We have it. Now the agents sort it.')}
      lead={done
        ? t('Each step below is one decision, with its reason.')
        : error ? t('Sorting it did not finish. Nothing is lost.')
        : t('This takes about twenty seconds. You can leave, your report is already saved.')}
    >
      <div aria-live="polite" aria-label="What the agents decided">
        <AgentTrace steps={steps} running={!done && !error} />
      </div>

      {done && (
        <div className="tile space-y-6 !p-8">
          {aiDegraded && (
            <Notice testId="ai-degraded-banner" title={t('Sorted by simple rules')}>
              {t('The AI could not be reached, so a person will look at this one.')}
            </Notice>
          )}
          <div className="flex flex-wrap items-center justify-between gap-6">
            <p className="text-lg">
              Status: <strong>{result?.status === 'reported' ? 'Reported, waiting for an officer' : statusLabel(String(result?.status ?? 'reported'))}</strong>
              <span className="block text-base text-muted">Report number {ticketId?.slice(0, 8)}. It opens by itself in 30 seconds.</span>
            </p>
            <Link to={reportPath} className="btn btn-main">{t('See your report')}</Link>
          </div>
        </div>
      )}

      {error && (
        <Notice
          late role="alert" title={error}
          action={(
            <div className="flex gap-3">
              <button type="button" onClick={tryAgain} disabled={retrying} className="btn btn-sm btn-main">{retrying ? 'Starting again…' : 'Try again'}</button>
              <Link to={reportPath} className={plainButton}>Open the report</Link>
            </div>
          )}
        />
      )}
      <div ref={end} />
    </Page>
  );
};
