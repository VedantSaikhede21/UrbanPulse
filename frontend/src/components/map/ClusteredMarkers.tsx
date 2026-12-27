import { useState, type ReactNode } from 'react';
import { Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import { divIcon, latLngBounds } from 'leaflet';
import { statusPin } from './pins';

export interface MapItem {
  id: string;
  lat: number;
  lng: number;
  status: string;
  late?: boolean;
  /** Width of the mark in pixels. */
  size?: number;
  /** Read out for the marker and shown on hover. */
  label: string;
  popup: ReactNode;
}

const MERGE_PX = 34;

function bubble(count: number) {
  const size = Math.min(56, 34 + count);
  return divIcon({
    className: 'custom-map-marker',
    html: `<span style="display:grid;place-items:center;width:${size}px;height:${size}px;border-radius:50%;background:#0b5a3c;color:#f3f6ef;font-weight:600;font-size:15px;border:2.5px solid #fbfcf8;box-shadow:0 3px 8px rgb(8 35 26/.55)">${count}</span>`,
    iconSize: [size, size],
  });
}

/**
 * Keyboard-focusable markers that merge into a counted bubble when they would
 * overlap. Choosing a bubble zooms in; points that cannot be separated open as a
 * list instead.
 */
export function ClusteredMarkers({ items }: { items: MapItem[] }) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });

  // Greedy: join the first group whose starting point is within a marker's width.
  const groups: { x: number; y: number; items: MapItem[] }[] = [];
  for (const item of items) {
    const { x, y } = map.project([item.lat, item.lng], zoom);
    const near = groups.find(g => Math.hypot(g.x - x, g.y - y) < MERGE_PX);
    if (near) near.items.push(item);
    else groups.push({ x, y, items: [item] });
  }

  return (
    <>
      {groups.map(({ items: group }) => {
        const first = group[0];
        if (group.length === 1) {
          return (
            <Marker key={first.id} position={[first.lat, first.lng]} icon={statusPin(first.status, first.late, first.size)} title={first.label} alt={first.label}>
              <Popup>{first.popup}</Popup>
            </Marker>
          );
        }
        const bounds = latLngBounds(group.map(i => [i.lat, i.lng]));
        const canZoom = zoom < 17 && !bounds.getNorthEast().equals(bounds.getSouthWest());
        const label = `${group.length} reports here. ${canZoom ? 'Zoom in' : 'Open the list'}`;
        const zoomIn = () => { if (canZoom) map.fitBounds(bounds, { padding: [60, 60], maxZoom: 17 }); };
        return (
          <Marker
            key={`${first.id}-${group.length}`}
            position={bounds.getCenter()}
            icon={bubble(group.length)}
            title={label}
            alt={label}
            eventHandlers={{
              click: zoomIn,
              keypress: e => { if (e.originalEvent.key === 'Enter') zoomIn(); },
            }}
          >
            {!canZoom && (
              <Popup maxHeight={240}>
                <ul className="space-y-3">{group.map(i => <li key={i.id}>{i.popup}</li>)}</ul>
              </Popup>
            )}
          </Marker>
        );
      })}
    </>
  );
}
