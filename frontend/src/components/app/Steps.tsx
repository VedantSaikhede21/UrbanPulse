import { t } from '../../lib/i18n';

const STEPS = ['Sent', 'Sorted', 'Officer', 'Repairing', 'Checked'];

/** Which step a report stands at; past the last one when it is closed. */
const AT: Record<string, number> = { reported: 1, assigned: 2, in_progress: 3, needs_review: 4, resolved: 4, verified: 5 };

export const stepOf = (status: string): number => AT[status] ?? 0;

/** The way of a report as five bars. The pink one is where it is now. */
export const Steps = ({ status, onForest, words = true }: { status: string; onForest?: boolean; words?: boolean }) => {
  const at = stepOf(status);
  return (
    <ol aria-label={t('The way of this report')} className="flex gap-1.5">
      {STEPS.map((step, i) => {
        const now = i === at;
        const bar = now ? (onForest ? 'bg-petal' : 'bg-pink') : i < at ? (onForest ? 'bg-white' : 'bg-forest') : onForest ? 'bg-white/20' : 'bg-sage/40';
        return (
          <li key={step} aria-current={now ? 'step' : undefined} className={`min-w-0 ${now ? 'flex-[1.35]' : 'flex-1'}`}>
            <span aria-hidden="true" className={`block h-3 rounded-full ${bar}`} />
            <span className={words ? `mt-1.5 block truncate text-sm ${now ? 'font-bold' : 'opacity-80'}` : 'sr-only'}>{t(step)}</span>
          </li>
        );
      })}
    </ol>
  );
};
