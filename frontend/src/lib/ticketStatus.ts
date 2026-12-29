import { t } from './i18n';

/**
 * Canonical ticket-status vocabulary.
 *
 * Status maps used to be duplicated in five page components. They drifted:
 * `needs_review` — a real status the pipeline writes when it will not auto-
 * classify a report — existed only in CitizenDashboard, so analytics rendered
 * the raw snake_case string and, worse, PublicMap had no colour, label or
 * radius for it, which meant those tickets drew no dot on the public map at all.
 *
 * One source of truth for the label and the mark drawn beside it.
 */

/** Statuses that still need work. `needs_review` is open: it awaits a human. */
export const OPEN_TICKET_STATUSES = [
  'reported',
  'assigned',
  'in_progress',
  'needs_review',
] as const;

/** Statuses that are closed. */
export const RESOLVED_TICKET_STATUSES = ['resolved', 'verified'] as const;

const DISPLAY: Record<string, string> = {
  reported: 'Reported',
  assigned: 'Assigned',
  in_progress: 'In progress',
  needs_review: 'Being checked',
  resolved: 'Resolved',
  verified: 'Verified',
};

/** How much of the journey is behind a report, in quarters. */
const QUARTERS: Record<string, number> = {
  reported: 0,
  assigned: 1,
  in_progress: 2,
  needs_review: 3,
  resolved: 4,
  verified: 4,
};

/**
 * The mark for a status, as SVG text so that a map marker and the page draw the
 * same thing. It is a ring that fills up as the work moves on, with a tick once
 * the repair was checked, so a status never depends on telling colors apart.
 * A late report gets a pink ground.
 */
export function statusMarkSvg(status: string, late = false, size = 18): string {
  const quarters = QUARTERS[status] ?? 0;
  const ring = `<circle cx="10" cy="10" r="8.75" fill="${late ? '#f2709c' : '#fbfcf8'}" stroke="${quarters === 4 ? '#0b5a3c' : '#08231a'}" stroke-width="2"/>`;
  const fill = quarters === 4
    ? '<circle cx="10" cy="10" r="9" fill="#0b5a3c"/>'
    : quarters
      ? `<circle cx="10" cy="10" r="3" fill="none" stroke="#08231a" stroke-width="6" stroke-dasharray="${quarters * 4.712} 99" transform="rotate(-90 10 10)"/>`
      : '';
  const tick = status === 'verified'
    ? '<path d="M5.8 10.4l2.9 2.9 5.6-6" fill="none" stroke="#f3f6ef" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 20 20" aria-hidden="true" style="display:block;flex:none">${ring}${fill}${tick}</svg>`;
}

/** Human label, e.g. "Being checked". Never returns an empty string. */
export function statusLabel(status: string): string {
  return t(DISPLAY[status] ?? status ?? 'Unknown');
}

/** Label used by the public map, where a new report reads better than "Reported". */
export function mapStatusLabel(status: string): string {
  return status === 'reported' ? t('New') : statusLabel(status);
}

export function isOpenStatus(status: string): boolean {
  return (OPEN_TICKET_STATUSES as readonly string[]).includes(status);
}

export function isResolvedStatus(status: string): boolean {
  return (RESOLVED_TICKET_STATUSES as readonly string[]).includes(status);
}

/** One plain sentence on what each status means for the person who reported. */
const PLAIN: Record<string, string> = {
  reported: 'Received. Waiting to be given to a department.',
  assigned: 'Given to a field officer who has not started yet.',
  in_progress: 'A field officer is working on it.',
  needs_review: 'The repair could not be confirmed automatically, so a person has to check it.',
  resolved: 'Marked as fixed. The repair has not been verified yet.',
  verified: 'The repair was checked and the report is closed.',
};

export function statusDescription(status: string): string {
  return t(PLAIN[status] ?? 'Waiting for the next update.');
}

interface Deadline {
  status: string;
  expected_resolution_at?: string | null;
  escalated_at?: string | null;
}

/** Past the deadline and not yet fixed. */
export function isOverdue(ticket: Deadline, now: Date = new Date()): boolean {
  if (isResolvedStatus(ticket.status) || !ticket.expected_resolution_at) return false;
  return now.getTime() > Date.parse(ticket.expected_resolution_at);
}

/** "Escalated" outranks "Overdue"; a fixed report shows neither. */
export function deadlineFlag(ticket: Deadline): 'Escalated' | 'Overdue' | null {
  if (isResolvedStatus(ticket.status)) return null;
  if (ticket.escalated_at) return 'Escalated';
  return isOverdue(ticket) ? 'Overdue' : null;
}
