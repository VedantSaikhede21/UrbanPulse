import { uhsBand } from '../../lib/uhs';
import { Bars, Section } from '../ui/kit';

/** Areas by health score, best first. Areas without enough reports come last. */
export function WardLeaderboard({ wards }: { wards: { name: string; uhs_score: number | null }[] }) {
  const sorted = [...wards].sort((a, b) => (b.uhs_score ?? -1) - (a.uhs_score ?? -1));
  return (
    <Section title="Area scores" note="Out of 100. Pink areas are critical.">
      <Bars
        max={100}
        empty="No areas are set up."
        rows={sorted.map(({ name, uhs_score }) => {
          const { label, critical } = uhsBand(uhs_score);
          return { label: name, value: uhs_score ?? 0, text: uhs_score?.toFixed(0) ?? 'No score', note: label, late: critical };
        })}
      />
    </Section>
  );
}
