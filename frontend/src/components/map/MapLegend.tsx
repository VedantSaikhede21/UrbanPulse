import { mapStatusLabel } from '../../lib/ticketStatus';
import { StatusMark } from '../ui/StatusBadge';

/** What the marks on a map mean. */
export function MapLegend({ statuses, heat, late }: { statuses: string[]; heat?: boolean; late?: boolean }) {
  return (
    <ul className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted">
      {statuses.map(status => <li key={status} className="flex items-center gap-2"><StatusMark status={status} />{mapStatusLabel(status)}</li>)}
      {late && <li className="flex items-center gap-2"><StatusMark status="reported" late />Late</li>}
      {heat && (
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-2.5 w-16 rounded-full bg-gradient-to-r from-sage via-forest to-pink" />
          Fewer to more open reports
        </li>
      )}
    </ul>
  );
}
