import React from 'react';
import { statusLabel } from '../../lib/ticketStatus';

const STOPS = ['Received', 'Assigned', 'In progress', 'Fixed'];

/** Which stop a report stands at. Verified is past the last one. */
const AT: Record<string, number> = { reported: 0, assigned: 1, in_progress: 2, needs_review: 3, resolved: 3, verified: 4 };

/** The way of a report on one line. The pink dot is where it is now. */
export const JourneyLine: React.FC<{ status: string }> = ({ status }) => {
  const at = AT[status] ?? 0;
  const last = STOPS.length - 1;
  return (
    <div role="img" aria-label={`Progress: ${statusLabel(status)}, stop ${Math.min(at, last) + 1} of ${STOPS.length}`} className="px-1.5">
      <div className="relative h-4">
        <span className="absolute inset-x-0 top-[7px] h-[2.5px] rounded bg-line" />
        <span className="absolute left-0 top-[7px] h-[2.5px] rounded bg-forest" style={{ width: `${(Math.min(at, last) / last) * 100}%` }} />
        {STOPS.map((stop, i) => (
          <span
            key={stop}
            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${i === at ? 'h-4 w-4 bg-pink ring-[1.5px] ring-ink' : i < at ? 'h-2.5 w-2.5 bg-forest' : 'h-2.5 w-2.5 bg-paper ring-[1.5px] ring-sage'}`}
            style={{ left: `${(i / last) * 100}%` }}
          />
        ))}
      </div>
    </div>
  );
};
