import { MapPin } from 'lucide-react';
import { uhsBand } from '../../lib/uhs';

/** Areas by health score, best first. Areas without enough reports come last. */
export function WardLeaderboard({ wards }: { wards: { name: string; uhs_score: number | null }[] }) {
  const sorted = [...wards].sort((a, b) => (b.uhs_score ?? -1) - (a.uhs_score ?? -1));
  return (
    <div className="bg-surface-card border border-border-default rounded-lg p-5 space-y-4">
      <h2 className="text-sm font-semibold flex items-center gap-2">
        <MapPin size={16} className="text-brand-lime" />
        Area health scores
      </h2>
      <div className="space-y-3">
        {sorted.length === 0 && <p className="text-xs text-text-tertiary">No areas are set up.</p>}
        {sorted.map((ward, i) => {
          const band = uhsBand(ward.uhs_score);
          return (
            <div key={ward.name} className="flex items-center gap-4">
              <span className="text-xs font-mono text-text-tertiary w-6 shrink-0">{ward.uhs_score === null ? '' : `#${i + 1}`}</span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-foreground truncate">{ward.name}</span>
                  <span className="font-mono font-bold ml-2">{ward.uhs_score?.toFixed(1)}</span>
                </div>
                <div className="h-2 bg-gray-800 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full ${band.bar}`} style={{ width: `${ward.uhs_score ?? 0}%` }} />
                </div>
              </div>
              <span className={`w-28 shrink-0 text-right text-[11px] ${band.text}`}>{band.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
