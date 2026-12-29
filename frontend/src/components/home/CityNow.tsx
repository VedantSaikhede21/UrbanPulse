import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../lib/api';
import type { WardHealthRow } from '../../lib/uhs';

/** Counts from `/api/analytics/summary`, computed over all city reports. */
interface CityStats {
  total: number;
  open: number;
  fixed: number;
  high_priority_open: number;
  busiest_category: string | null;
  median_dispatch_minutes: number | null;
}

/** Where each area's pin stands on the 3D picture, in percent. */
const PINS = [
  { ward: 'Airoli & Digha', left: 13.3, top: 28.9 },
  { ward: 'Ghansoli & Mahape', left: 20.4, top: 31.1 },
  { ward: 'Kopar Khairane', left: 6.3, top: 56.3 },
  { ward: 'Vashi & Turbhe', left: 35.3, top: 72.6 },
  { ward: 'Nerul & Seawoods', left: 49.3, top: 27.8 },
  { ward: 'CBD Belapur', left: 58.8, top: 18.1 },
  { ward: 'Taloja', left: 68.7, top: 16.6 },
  { ward: 'Kharghar', left: 67.2, top: 49.1 },
  { ward: 'Kalamboli & Kamothe', left: 89.6, top: 27.2 },
  { ward: 'Panvel & Karanjade', left: 81.5, top: 59.9 },
];

/** "2h 14m", "45m", or a dash when unknown. */
function formatDuration(minutes: number | null) {
  if (minutes === null) return '–';
  const total = Math.max(1, Math.round(minutes));
  const hours = Math.floor(total / 60);
  if (hours === 0) return `${total}m`;
  return total % 60 ? `${hours}h ${total % 60}m` : `${hours}h`;
}

const reports = (count: number) => `${count} open report${count === 1 ? '' : 's'}`;

async function load<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(path);
  return response.json();
}

export const CityNow: React.FC = () => {
  const [stats, setStats] = useState<CityStats | null>(null);
  const [wards, setWards] = useState<WardHealthRow[]>([]);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState('Vashi & Turbhe');

  const refresh = useCallback(() => {
    setFailed(false);
    Promise.all([load<CityStats>('/api/analytics/summary'), load<WardHealthRow[]>('/api/analytics/wards')])
      .then(([summary, rows]) => {
        setStats(summary);
        setWards(rows);
      })
      // No numbers at all is better than zeros that look like a measurement.
      .catch(() => setFailed(true));
  }, []);
  useEffect(refresh, [refresh]);

  const openIn = (name: string) => wards.find(ward => ward.name === name);
  const area = openIn(chosen);
  const numbers = [
    { value: stats?.open, label: 'open right now', note: stats && `${stats.high_priority_open} of them urgent` },
    { value: stats?.fixed, label: 'fixed', note: stats && `of ${stats.total} report${stats.total === 1 ? '' : 's'} in total` },
    { value: stats && formatDuration(stats.median_dispatch_minutes), label: 'from report to officer', note: 'the typical wait' },
    { value: stats && (stats.busiest_category ?? 'None yet'), label: 'reported the most', note: 'of all categories', words: true },
  ];

  return (
    <section className="hm-city">
      <div className="hm-head">
        <h2>The city, right now.</h2>
        <p>Counted from every report, and open to anyone. No sign-in needed.</p>
      </div>
      {failed ? (
        <p className="hm-failed" role="alert">
          The live numbers did not load. <button type="button" className="sd-underlined" onClick={refresh}>Try again</button>
        </p>
      ) : (
        <dl className="hm-numbers" aria-busy={!stats}>
          {numbers.map(({ value, label, note, words }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className={words ? 'is-words' : undefined}>{value ?? <i className="hm-wait" />}</dd>
              <dd>{note ?? '\u00a0'}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="hm-air">
        <img src="/story/v2/img/air.webp" alt="A 3D model of the city seen from above" loading="lazy" />
        {PINS.map(({ ward, left, top }) => (
          <button
            key={ward} type="button" className="hm-pin" style={{ left: `${left}%`, top: `${top}%` }}
            aria-label={`${ward}, ${openIn(ward)?.open ?? '–'} open`} aria-pressed={ward === chosen} onClick={() => setChosen(ward)}
          >
            <i>{openIn(ward)?.open ?? '–'}</i>
          </button>
        ))}
        <div className="hm-area">
          <div aria-live="polite">
            <b>{chosen}</b>
            <small>{area ? reports(area.open) : 'No live count'}{area && area.overdue > 0 && `, ${area.overdue} late`}</small>
          </div>
          {area?.civic_body && <div><small>Responsible</small><span>{area.civic_body}</span></div>}
          <Link className="sd-pill" to="/public-map">Open the city map</Link>
        </div>
      </div>
    </section>
  );
};
