import React, { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { STEPS } from '../../components/home/steps';
import { AgentTrace } from '../../components/ui/AgentTrace';
import { Notice, Page, Section } from '../../components/ui/kit';
import { StatusMark } from '../../components/ui/StatusBadge';
import { useToast } from '../../components/ui/Toast';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useTriageStream } from '../../hooks/useTriageStream';
import { statusLabel } from '../../lib/ticketStatus';
import { plural } from '../../lib/time';

/** The streetlight from the front page, for someone without a report of their own. */
const EXAMPLE = STEPS.map(({ verb, result, detail, who }) => ({
  title: verb, agent: who, action: result, reasoning: detail, node: verb, status: 'done' as const,
}));

const REPORT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const LiveAgentTrace: React.FC = () => {
  useDocumentTitle('Watch the agents', 'See each decision the AI agents make about a report, one after the other, with the reason for it.');
  const { ticketId: routeTicketId } = useParams<{ ticketId?: string }>();
  const [searchParams] = useSearchParams();
  const [ticketId, setTicketId] = useState(() => routeTicketId || searchParams.get('ticketId') || '');
  // The report being followed; the field can be edited without disturbing it.
  const [active, setActive] = useState<string | null>(() =>
    routeTicketId && REPORT_ID.test(routeTicketId) ? routeTicketId : null,
  );
  const [run, setRun] = useState(0);
  const { steps, phase, result, error: streamError } = useTriageStream(active, run);
  const [inputError, setInputError] = useState<string | null>(null);
  const [cleared, setCleared] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const running = phase === 'following';
  const done = phase === 'done' && !cleared;
  const error = inputError ?? (cleared ? null : streamError);
  const shownSteps = cleared ? [] : steps;

  useEffect(() => {
    if (steps.length) end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [steps]);

  function start(e: React.FormEvent) {
    e.preventDefault();
    const id = ticketId.trim();
    if (!REPORT_ID.test(id)) {
      setInputError('That is not a full report number. It has 36 characters, with dashes.');
      return;
    }
    setInputError(null);
    setCleared(false);
    setActive(id);
    setRun(r => r + 1);
  }

  function paste() {
    navigator.clipboard.readText().then(
      text => {
        if (REPORT_ID.test(text.trim())) {
          setTicketId(text.trim());
          setInputError(null);
        } else {
          toast({ type: 'error', title: 'No report number copied', message: 'Copy the full number of a report first.' });
        }
      },
      () => toast({ type: 'error', title: 'Could not paste', message: 'Your browser did not allow it. Paste with Ctrl V instead.' }),
    );
  }

  function clear() {
    setTicketId('');
    setInputError(null);
    setCleared(true);
    setActive(null);
  }

  return (
    <Page
      narrow
      title={running ? 'The agents are working' : done ? `${plural(shownSteps.length, 'decision')}, each with a reason` : 'Watch the agents work'}
      lead="Every report passes a line of agents. Each makes one decision and says why. If a report is still being sorted, the steps appear here as they happen."
    >
      <form onSubmit={start}>
        <label htmlFor="trace-ticket-id" className="field-label">Report number</label>
        <div className="flex flex-wrap gap-3">
          <input
            id="trace-ticket-id" type="text" value={ticketId} spellCheck={false} autoComplete="off"
            onChange={e => { setTicketId(e.target.value); setInputError(null); }}
            placeholder="2d67a95f-64c1-49ef-936f-d29a6096fb12"
            aria-describedby="trace-hint" className="field min-w-0 flex-1 tnum"
          />
          <button type="button" onClick={paste} disabled={running} className="btn">Paste</button>
          {ticketId && !running && <button type="button" onClick={clear} className="btn">Clear</button>}
          {running
            ? <button type="button" onClick={() => setActive(null)} className="btn btn-dark">Stop</button>
            : <button type="submit" disabled={!ticketId.trim()} className="btn btn-main">Watch it</button>}
        </div>
        <p id="trace-hint" className="mt-2 text-sm text-muted">It is at the end of the web address when a report is open. You can only open reports your account may see.</p>
      </form>

      {error && <Notice late role="alert" title={error} />}

      {(shownSteps.length > 0 || running) && <AgentTrace steps={shownSteps} running={running} />}

      {!shownSteps.length && !running && !error && (
        <Section title="An example: one dark streetlight"><AgentTrace steps={EXAMPLE} running={false} /></Section>
      )}

      {done && result && (
        <Section title="What they decided">
          <dl className="grid grid-cols-2 border-t-[1.5px] border-sage md:grid-cols-4">
            {([
              ['Type', result.category as string],
              ['Severity', <span className="capitalize">{result.severity as string}</span>],
              ['Priority', `${result.priority_score} of 3`],
              ['Status', <span className="inline-flex items-center gap-2"><StatusMark status={String(result.status)} />{statusLabel(String(result.status))}</span>],
            ] as [string, React.ReactNode][]).map(([label, value]) => (
              <div key={label} className="border-b border-line py-4 pr-4">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="text-lg font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </Section>
      )}
      <div ref={end} />
    </Page>
  );
};
