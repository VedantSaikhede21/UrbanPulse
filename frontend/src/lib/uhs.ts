/** A row of `/api/analytics/wards`. The score is computed by the backend. */
export interface WardHealthRow {
  id: string;
  name: string;
  /** null when there are too few reports to score. */
  uhs_score: number | null;
  total: number;
  open: number;
  fixed: number;
  overdue: number;
  civic_body: string | null;
  helplines: string[];
  note: string | null;
}

/** Mean of the areas that have a score, or null when none has one. */
export function avgUhs(wards: { uhs_score: number | null }[]): number | null {
  const scores = wards.flatMap(w => (w.uhs_score === null ? [] : [w.uhs_score]));
  return scores.length ? scores.reduce((s, v) => s + v, 0) / scores.length : null;
}

/** The "Critical" line matches the backend's alert threshold. */
export function uhsBand(score: number | null) {
  if (score === null) return { label: 'Not enough reports yet', text: 'text-text-tertiary', bar: 'bg-border-default', badge: 'none' };
  if (score >= 80) return { label: 'Healthy', text: 'text-status-resolved', bar: 'bg-status-resolved', badge: 'healthy' };
  if (score >= 50) return { label: 'Needs attention', text: 'text-status-progress', bar: 'bg-status-progress', badge: 'moderate' };
  return { label: 'Critical', text: 'text-status-escalated', bar: 'bg-status-escalated', badge: 'critical' };
}
