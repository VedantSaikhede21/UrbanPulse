import React, { useEffect, useState } from 'react';
import { Figures, LoadError, Notice, Page, RefreshError, Section, Spinner, fieldClass } from '../../components/ui/kit';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useLoad } from '../../lib/staff';
import { timeAgo } from '../../lib/time';
import type { CityPulse } from '../../lib/types';

interface AgentMetric {
  name: string;
  node: string;
  invocations: number;
  avg_latency_ms: number | null;
  last_active: string | null;
  online: boolean;
}

interface MetricsResponse {
  window_minutes: number;
  total_invocations: number;
  online_count: number;
  agent_count: number;
  agents: AgentMetric[];
}

const JOBS: Record<string, string> = {
  'CX Agent': 'Writes to residents and reads what they answer',
  'Vision Agent': 'Looks at the photo and says what is broken',
  'Trust & Fraud Agent': 'Checks that a report is real',
  'Deduplication Agent': 'Finds reports of the same problem',
  'Priority Agent': 'Decides how urgent it is',
  'Routing Agent': 'Sends it to the right department',
  'Escalation Agent': 'Raises reports that pass their deadline',
  'Verification Agent': 'Compares the repair photo with the report',
  'Analytics Agent': 'Sums up how the city is doing',
};

const PERIODS: [number, string][] = [[60, 'hour'], [1440, '24 hours'], [10080, '7 days']];

function typicalTime({ avg_latency_ms: ms, invocations }: AgentMetric): string {
  if (ms == null) return invocations ? 'Time not recorded' : '';
  return ms < 1 ? 'Under 1 ms each' : ms < 1000 ? `${Math.round(ms)} ms each` : `${(ms / 1000).toFixed(1)} s each`;
}

export const AgentMonitoring: React.FC = () => {
  useDocumentTitle('AI agents');
  const [windowChoice, setWindowChoice] = useState(1440);
  const { data, error, loading, reload } = useLoad(async get => {
    const [pulse, metrics, health] = await Promise.all([
      get<CityPulse>('/api/analytics/city-pulse'),
      get<MetricsResponse>(`/api/agents/metrics?window_minutes=${windowChoice}`),
      get<{ gemini_configured: boolean }>('/api/health'),
    ]);
    // ai_degraded is the server's live answer to "are AI calls working", repeated on every ticket.
    const tickets = await get<{ ai_degraded?: boolean }[]>('/api/tickets');
    const mode = !health.gemini_configured ? 'no-key' : tickets.some(t => t.ai_degraded) ? 'failing' : 'live';
    return { pulse, metrics, mode };
  }, 30_000);
  useEffect(() => { reload(); }, [windowChoice, reload]);

  if (loading) return <Spinner label="Loading the agents" shape={['heading', 'list']} />;
  if (!data) return <LoadError title="The agents did not load" message={error!} onRetry={reload} />;

  const { pulse, metrics, mode } = data;
  const period = PERIODS.find(([minutes]) => minutes === metrics.window_minutes)?.[1] ?? `${metrics.window_minutes} minutes`;
  const most = Math.max(1, ...metrics.agents.map(a => a.invocations));

  return (
    <Page
      title={metrics.total_invocations === 0 ? `No agent has run in the last ${period}` : `${metrics.online_count} of ${metrics.agent_count} agents ran in the last ${period}`}
      lead="What each agent actually did, refreshed every 30 seconds."
      actions={(
        <label className="flex items-center gap-3">
          <span className="font-semibold">Period</span>
          <select value={windowChoice} onChange={e => setWindowChoice(Number(e.target.value))} className={`${fieldClass} !w-44`}>
            {PERIODS.map(([minutes, label]) => <option key={minutes} value={minutes}>Last {label}</option>)}
          </select>
        </label>
      )}
    >
      <RefreshError error={error} onRetry={reload} />
      {mode !== 'live' && (
        <Notice title="AI is running in fallback mode">
          {mode === 'no-key'
            ? 'No AI key is set, so reports are sorted by fixed rules and repair photos go to a person.'
            : 'Recent AI calls have been failing, so fixed rules are used until they recover.'}
          {' '}The runs below include fallback runs.
        </Notice>
      )}

      <Section title="The agents">
        <ul className="border-t-[1.5px] border-sage">
          {metrics.agents.map(agent => (
            <li key={agent.name} className="grid items-center gap-x-8 gap-y-2 border-b border-line py-4 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_140px_130px]">
              <div>
                <h3 className="font-semibold">{agent.name}</h3>
                <p className="text-sm text-muted">{JOBS[agent.name]}</p>
              </div>
              <div>
                <p className="mb-1.5 text-sm"><strong className="tnum">{agent.invocations.toLocaleString()}</strong> {agent.invocations === 1 ? 'run' : 'runs'}</p>
                <div className="h-2.5 overflow-hidden rounded-full bg-line/70">
                  <div className="h-full rounded-full bg-forest transition-[width] duration-700 ease-out" style={{ width: `${(agent.invocations / most) * 100}%` }} />
                </div>
              </div>
              <p className="text-sm text-muted tnum" title="Average time for one run">{typicalTime(agent)}</p>
              <p className="text-sm text-muted">{agent.last_active ? timeAgo(agent.last_active) : ''}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="What they see in the city">
        <Figures items={[
          { label: 'Runs in this period', value: metrics.total_invocations.toLocaleString() },
          { label: 'Areas covered', value: pulse.wards.length },
          { label: 'Critical areas', value: pulse.critical_wards, late: pulse.critical_wards > 0 },
          { label: 'Types trending', value: pulse.trending_categories.length },
        ]} />
        {pulse.pulse_alerts.length > 0 && (
          <div className="mt-8"><Notice late title="Needs attention">{pulse.pulse_alerts.map(alert => <p key={alert}>{alert}</p>)}</Notice></div>
        )}
      </Section>
    </Page>
  );
};
