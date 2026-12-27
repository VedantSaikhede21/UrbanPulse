import { OPEN_TICKET_STATUSES, RESOLVED_TICKET_STATUSES, statusLabel } from './ticketStatus';
import type { Ticket } from './types';

/** How many items fall under each label, most first. */
export function countBy<T>(items: T[], label: (item: T) => string): { label: string; value: number }[] {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(label(item), (counts.get(label(item)) ?? 0) + 1);
  return [...counts].map(([key, value]) => ({ label: key, value })).sort((a, b) => b.value - a.value);
}

/** Reports per stage, in the order a report goes through them. */
export function statusRows(tickets: Ticket[]) {
  const order: string[] = [...OPEN_TICKET_STATUSES, ...RESOLVED_TICKET_STATUSES];
  return countBy(tickets, t => t.status)
    .sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label))
    .map(row => ({ ...row, label: statusLabel(row.label) }));
}
