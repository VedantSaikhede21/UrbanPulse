import React, { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Loader, CheckCircle2, AlertCircle, AlertTriangle, Sparkles, Activity, Wifi, WifiOff } from 'lucide-react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiFetch } from '../../lib/api';
import { useTriageStream } from '../../hooks/useTriageStream';
import { Skeleton, SkeletonText } from '../../components/ui/Skeleton';
import type { Ticket } from '../../lib/types';

const AGENT_ICONS: Record<string, string> = {
  'CX Agent': '🌐',
  'Vision Agent': '👁️',
  'Trust & Fraud Agent': '🛡️',
  'Deduplication Agent': '🔍',
  'Priority Agent': '⚡',
  'Routing Agent': '🗺️',
  'Escalation Agent': '⏰',
  'Verification Agent': '✅',
  'Analytics Agent': '📊',
  'Pipeline': '🤖',
};

function ProcessingSkeleton() {
  return (
    <div className="p-5 space-y-4 max-h-[420px] overflow-y-auto" role="status" aria-label="Loading pipeline steps">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="flex gap-4">
          <div className="flex flex-col items-center">
            <Skeleton className="w-8 h-8 rounded-full" />
            <Skeleton className="w-px h-12 bg-panel-border/60 mt-2" />
          </div>
          <div className="pb-4 flex-1 min-w-0">
            <SkeletonText lines={2} className="w-full" />
          </div>
        </div>
      ))}
      <div className="flex items-center gap-3 text-gray-400 py-2">
        <Loader size={16} className="animate-spin text-brand-lime" />
        <SkeletonText lines={1} className="w-48" />
      </div>
    </div>
  );
}

export const ProcessingPage: React.FC = () => {
  useDocumentTitle('Processing Report');
  const { ticketId } = useParams<{ ticketId: string }>();
  const navigate = useNavigate();
  const [run, setRun] = useState(0);
  const { steps, phase, result, error: streamError, connected } = useTriageStream(ticketId ?? null, run);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [aiDegraded, setAiDegraded] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const done = phase === 'done';
  const error = retryError ?? streamError;
  const connectionStatus = phase === 'lost' ? 'error' : connected ? 'connected' : 'connecting';

  useEffect(() => {
    if (!done) return;
    // Whether triage ran without AI is the server's answer, not the stream's.
    apiFetch(`/api/tickets/${ticketId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((t: Ticket | null) => setAiDegraded(Boolean(t?.ai_degraded)))
      .catch(() => {
        // best-effort; banner just won't appear
      });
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
    if (done) {
      const timer = setTimeout(() => {
        navigate(`/citizen/report/${ticketId}`);
      }, 30000);
      return () => clearTimeout(timer);
    }
  }, [done, navigate, ticketId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [steps]);

  return (
    <div className="p-6 max-w-3xl mx-auto min-h-screen text-foreground font-sans space-y-6">

      <div className="border-b border-panel-border pb-6">
        <div className="flex items-center gap-2 text-brand-lime mb-1">
          <Sparkles size={18} className={done || error ? '' : 'animate-pulse'} />
          <h1 className="text-xl font-serif italic font-bold">
            {done ? 'AI Pipeline Complete' : error ? 'Your report is saved' : 'Processing Your Report...'}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-gray-500 text-xs flex-1">
            {done
              ? 'Your report has been fully processed by the AI pipeline.'
              : error
              ? 'Sorting it did not finish. See below.'
              : `Running 8-agent LangGraph pipeline for ticket ${ticketId?.slice(0, 8)}...`}
          </p>
          {!done && !error && (
            <span className={`flex items-center gap-1 text-[10px] font-mono ${
              connectionStatus === 'connected' ? 'text-status-resolved' :
              connectionStatus === 'error' ? 'text-status-escalated' : 'text-status-progress'
            }`}>
            {connectionStatus === 'connected' && <Wifi size={10} />}
            {connectionStatus === 'connecting' && <Loader size={10} className="animate-spin" />}
            {connectionStatus === 'error' && <WifiOff size={10} />}
            {connectionStatus === 'connected' && 'Connected'}
            {connectionStatus === 'connecting' && 'Connecting...'}
            {connectionStatus === 'error' && 'Disconnected'}
          </span>
        )}
        </div>
      </div>

      <div
        className="bg-panel-card border border-panel-border rounded-lg overflow-hidden"
        aria-live="polite"
        aria-label="Pipeline processing status"
      >
        <div className="flex items-center gap-2 px-5 py-3 border-b border-panel-border bg-panel-bg">
          <Activity size={14} className={`${done ? 'text-status-resolved' : error ? 'text-status-escalated' : 'text-brand-lime animate-pulse'}`} />
          <span className="font-mono text-[10px] uppercase tracking-widest text-gray-400">
            {done ? 'Pipeline Complete' : error ? 'Error' : 'Processing...'}
          </span>
          <span className="ml-auto font-mono text-[10px] text-gray-600">
            {steps.length} agent{steps.length !== 1 ? 's' : ''}
          </span>
        </div>

        <div className="p-5 space-y-4 max-h-[420px] overflow-y-auto">
          {steps.length === 0 && !done && !error ? (
            <ProcessingSkeleton />
          ) : (
            <>
              {steps.map((step, i) => (
                <div key={`step-${i}`} className="flex gap-4">
                  <div className="flex flex-col items-center">
                    <div className="w-8 h-8 rounded-full bg-brand-soft border border-brand-lime/20 flex items-center justify-center text-base shrink-0">
                      {AGENT_ICONS[step.agent] || '🤖'}
                    </div>
                    {i < steps.length - 1 && (
                      <div className="w-px flex-1 bg-panel-border/60 mt-2" />
                    )}
                  </div>
                  <div className="pb-4 flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-bold text-gray-100">{step.agent}</span>
                      <span className="text-[10px] font-mono text-brand-lime bg-brand-soft px-2 py-0.5 rounded-full border border-brand-lime/10">
                        {step.action}
                      </span>
                      <CheckCircle2 size={12} className="text-brand-lime ml-auto shrink-0" />
                    </div>
                    <p className="text-[11px] text-gray-400 leading-relaxed">{step.reasoning}</p>
                  </div>
                </div>
              ))}

              {!done && !error && (
                <div className="flex items-center gap-3 text-gray-400 py-2">
                  <Loader size={16} className="animate-spin text-brand-lime" />
                  <span className="text-xs font-mono">AI agents analyzing your report...</span>
                </div>
              )}

              <div ref={bottomRef} />
            </>
          )}
        </div>
      </div>

      {done && (
        <div className="bg-brand-soft border border-brand-lime/20 rounded-lg p-5 text-center space-y-3">
          {aiDegraded && (
            <div
              role="status"
              data-testid="ai-degraded-banner"
              className="flex items-start gap-3 bg-status-progress/10 border border-status-progress/30 rounded-lg p-3 text-left"
            >
              <AlertTriangle size={16} className="text-status-progress mt-0.5 shrink-0" />
              <p className="text-[11px] text-status-progress leading-relaxed">
                AI reasoning unavailable, using basic triage. An officer will review.
              </p>
            </div>
          )}
          <CheckCircle2 size={28} className="text-status-resolved mx-auto" />
          <p className="text-sm font-serif italic text-status-resolved font-bold">Report Processed Successfully!</p>
          <div className="bg-background/50 border border-panel-border rounded px-4 py-3 inline-flex items-center gap-4 text-xs">
            <span className="text-gray-400">
              Ticket ID: <span className="font-mono text-foreground">{ticketId?.slice(0, 8)}</span>
            </span>
            <span className="w-px h-4 bg-panel-border" />
            <span className="text-gray-400">
              Status: <span className="text-status-new font-semibold capitalize">
                {result?.status === 'reported'
                  ? 'Reported, waiting for an officer'
                  : String(result?.status ?? 'reported').replace('_', ' ')}
              </span>
            </span>
          </div>
          <button
            onClick={() => navigate(`/citizen/report/${ticketId}`)}
            className="inline-flex items-center gap-1.5 px-5 py-2 bg-brand-lime text-background font-semibold text-sm rounded hover:bg-brand-lime-hover transition-all active:scale-[0.97]"
          >
            View Report
          </button>
          <p className="text-[10px] text-gray-500">Auto-redirect in 30s if no action taken</p>
        </div>
      )}

      {error && (
        <div className="bg-status-escalated/10 border border-status-escalated/30 rounded-lg p-5 text-center space-y-3">
          <AlertCircle size={24} className="text-status-escalated mx-auto" />
          <p className="text-sm text-status-escalated">{error}</p>
          <button
            onClick={tryAgain}
            disabled={retrying}
            className="bg-brand-lime text-background font-semibold px-5 py-2 rounded text-xs mr-2 disabled:opacity-50"
          >
            {retrying ? 'Restarting...' : 'Try again'}
          </button>
          <button
            onClick={() => navigate(`/citizen/report/${ticketId}`)}
            className="bg-panel-card border border-panel-border text-gray-300 hover:text-foreground px-5 py-2 rounded text-xs"
          >
            View Report Anyway
          </button>
        </div>
      )}
    </div>
  );
};
