import { useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { t } from '../../lib/i18n';
import type { Building, CityEngine } from './engine';

interface Props {
  engine: CityEngine;
  building: Building;
  /** Open reports close by. */
  open: number;
  canReport: boolean;
  onClose: () => void;
}

/** What is known of one building. Its use is only named where the map data has it. */
export function BuildingCard({ engine, building, open, canReport, onClose }: Props) {
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    engine.hold(box.current, building.at);
    return () => engine.hold(null);
  }, [engine, building]);

  // Many of the lowest buildings were never measured: the map draws them 4 to 6 m high.
  const low = building.height <= 6;
  const floors = low ? t('Low building') : t('About {n} floors', { n: Math.floor(building.height / 3.1) });
  const use = [undefined, t('Shops or offices'), t('School or hospital'), t('Place of worship')][building.kind];
  const title = building.name || use || floors;
  return (
    <section ref={box} className="city-building" aria-live="polite" aria-label={t('Chosen building')}>
      <div>
        <button type="button" aria-label={t('Close')} onClick={onClose}>×</button>
        <h2>{title}</h2>
        {title !== floors && <p>{floors}</p>}
        {low ? <p>{t('Its exact height is not known')}</p> : <p>{t('About {n} m high', { n: Math.round(building.height) })}<em>{t('estimate')}</em></p>}
        <p>{open === 0 ? t('No open reports within 100 m') : open === 1 ? t('1 open report within 100 m') : t('{n} open reports within 100 m', { n: open })}</p>
        {canReport && <Link to={`/citizen/report?at=${building.lat.toFixed(5)},${building.lng.toFixed(5)}`}>{t('Report a problem here')}</Link>}
      </div>
    </section>
  );
}
