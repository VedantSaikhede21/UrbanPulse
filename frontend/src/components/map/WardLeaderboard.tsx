import { areaWords, uhsBand, type WardHealthRow } from '../../lib/uhs';
import { Bars, Section } from '../ui/kit';

/** Areas by health score, best first. Areas without enough reports come last. */
export function WardLeaderboard({ wards }: { wards: WardHealthRow[] }) {
  const sorted = [...wards].sort((a, b) => (b.uhs_score ?? -1) - (a.uhs_score ?? -1));
  return (
    <Section title="Area scores" note="Out of 100. Pink areas are critical. An area gets a score once it has 5 reports.">
      <Bars
        max={100}
        empty="No areas are set up."
        rows={sorted.map(ward => ({
          label: ward.name, value: ward.uhs_score ?? 0, text: ward.uhs_score?.toFixed(0) ?? 'No score',
          note: areaWords(ward), late: uhsBand(ward.uhs_score).critical,
        }))}
      />
    </Section>
  );
}
