import React from 'react';
import type { AgentStep } from '../../hooks/useTriageStream';

/** What each agent does, in the words of the front page. */
const VERBS: Record<string, string> = {
  'CX Agent': 'Reads it',
  'Vision Agent': 'Looks at it',
  'Trust & Fraud Agent': 'Trusts it',
  'Deduplication Agent': 'Compares it',
  'Priority Agent': 'Weighs it',
  'Routing Agent': 'Sends it',
  'Escalation Agent': 'Times it',
  'Verification Agent': 'Checks it',
  'Analytics Agent': 'Counts it',
};

/** The agents on one line, top to bottom. The pink dot waits where the next answer will appear. */
export const AgentTrace: React.FC<{ steps: (AgentStep & { title?: string })[]; running: boolean }> = ({ steps, running }) => (
  <ol className="relative">
    {steps.map((step, i) => (
      <li key={step.id ?? `${step.node}-${i}`} className="relative grid animate-rise gap-x-8 gap-y-1 pb-9 pl-9 md:grid-cols-[190px_1fr]">
        {(running || i < steps.length - 1) && <span aria-hidden="true" className="absolute bottom-0 left-[7px] top-3 w-[2.5px] bg-forest" />}
        <span aria-hidden="true" className="absolute left-0 top-2 h-[17px] w-[17px] rounded-full bg-forest" />
        <div>
          <p className="font-display text-2xl leading-tight">{step.title ?? VERBS[step.agent] ?? step.agent}</p>
          <p className="text-sm text-muted">{step.agent}</p>
        </div>
        <div className="max-w-[62ch]">
          <p className="font-semibold">{step.action}</p>
          <p className="text-muted">{step.reasoning}</p>
        </div>
      </li>
    ))}
    {running && (
      <li className="relative pb-2 pl-9" role="status">
        <span aria-hidden="true" className="absolute left-0 top-1 h-[17px] w-[17px]">
          <span className="absolute inset-0 animate-ping2 rounded-full bg-pink/60" />
          <span className="absolute inset-0 rounded-full bg-pink" />
        </span>
        <p className="text-muted">{steps.length ? 'The next agent is thinking.' : 'Connecting to the agents.'}</p>
      </li>
    )}
  </ol>
);
