import { useState, type ReactNode } from 'react';
import { Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import { divIcon, latLngBounds } from 'leaflet';

export interface MapItem {
  id: string;
  lat: number;
  lng: number;
  color: string;
  radius: number;
  /** Read out for the marker and shown on hover. */
  label: string;
  popup: ReactNode;
}

const MERGE_PX = 36;

function dot(color: string, radius: number) {
  const size = radius * 2;
  return divIcon({
    className: '',
    html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 0 4px rgba(0,0,0,.6)"></span>`,
    iconSize: [size, size],
  });
}

function bubble(count: number) {
  return divIcon({
    className: '',
    html: `<span style="display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;background:#C6F135;color:#0d0d0d;font:700 13px sans-serif;border:2px solid #161616">${count}</span>`,
    iconSize: [34, 34],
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
            <Marker key={first.id} position={[first.lat, first.lng]} icon={dot(first.color, first.radius)} title={first.label} alt={first.label}>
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
