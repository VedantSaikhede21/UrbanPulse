import { t } from './i18n';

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

/** The band of an area. Without a score it says how many reports are open instead. */
export function areaWords({ uhs_score, open, total }: Pick<WardHealthRow, 'uhs_score' | 'open' | 'total'>): string {
  if (uhs_score !== null) return t(uhsBand(uhs_score).label);
  if (total === 0) return t('No reports yet');
  return open === 1 ? t('1 open report, no score yet') : t('{n} open reports, no score yet', { n: open });
}

/** The "Critical" line matches the backend's alert threshold. */
export function uhsBand(score: number | null) {
  if (score === null) return { label: 'No score yet', critical: false };
  if (score >= 80) return { label: 'Healthy', critical: false };
  if (score >= 50) return { label: 'Needs attention', critical: false };
  return { label: 'Critical', critical: true };
}
