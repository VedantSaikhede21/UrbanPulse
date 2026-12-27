import { useEffect, useState } from 'react';
import { apiStream } from '../lib/api';

export interface AgentStep {
  id?: string;
  agent: string;
  action: string;
  reasoning: string;
  node: string;
  status: 'running' | 'done' | 'error' | 'waiting';
  result?: Record<string, unknown>;
}

/**
 * - following: connected, or about to reconnect because triage is still going
 * - failed: the server gave up sorting the report
 * - lost: we could not read the stream; triage may still be running
 */
export type TriagePhase = 'idle' | 'following' | 'done' | 'failed' | 'lost';

const RECONNECT_MS = 2000;
const MAX_NETWORK_ERRORS = 3;
const MAX_CONNECTIONS = 20;

/** Follow one ticket's agent trace until it finishes. Bump `run` to start over. */
export function useTriageStream(ticketId: string | null, run: number) {
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [phase, setPhase] = useState<TriagePhase>('idle');
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!ticketId) {
      setPhase(p => (p === 'following' ? 'idle' : p));
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    setSteps([]);
    setResult(null);
    setError(null);
    setConnected(false);
    setPhase('following');

    const finish = (next: TriagePhase, message: string | null = null) => {
      setPhase(next);
      setError(message);
    };

    (async () => {
      let networkErrors = 0;
      for (let connection = 0; connection < MAX_CONNECTIONS && !signal.aborted; connection++) {
        let ended = false;
        try {
          await apiStream(
            `/api/tickets/${ticketId}/process`,
            raw => {
              let data: AgentStep;
              try {
                data = JSON.parse(raw);
              } catch {
                return;
              }
              if (data.node === 'END') {
                ended = true;
                if (data.status === 'error') return finish('failed', data.reasoning);
                setResult(data.result ?? null);
                return finish('done');
              }
              if (data.status === 'waiting') return;
              // A reconnect or a second attempt sends steps again: replace, do not repeat.
              const key = (s: AgentStep) => (s.node.endsWith('_agent') && s.node !== 'verification_agent' ? s.node : s.id);
              setSteps(prev =>
                prev.some(s => key(s) === key(data))
                  ? prev.map(s => (key(s) === key(data) ? data : s))
                  : [...prev, data],
              );
            },
            { signal, onOpen: () => setConnected(true) },
          );
          networkErrors = 0;
        } catch (e) {
          if (signal.aborted) return;
          setConnected(false);
          const status = e instanceof Error ? e.message.match(/\((\d{3})\)/)?.[1] : undefined;
          if (status === '401') return finish('lost', 'Please sign in to see this report.');
          if (status === '403' || status === '404') return finish('lost', 'We could not find this report on your account.');
          if (++networkErrors >= MAX_NETWORK_ERRORS) break;
        }
        if (ended) return;
        await new Promise(resolve => setTimeout(resolve, RECONNECT_MS));
      }
      if (!signal.aborted) {
        finish('lost', 'We lost touch while sorting your report. It is saved, and you can check again.');
      }
    })();

    return () => controller.abort();
  }, [ticketId, run]);

  return { steps, phase, result, error, connected };
}
