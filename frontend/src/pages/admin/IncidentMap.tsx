import React, { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup } from 'react-leaflet';
import { AlertTriangle, Loader, Flame } from 'lucide-react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiFetch } from '../../lib/api';
import { HeatmapLayer, type HeatPoint } from '../../components/map/HeatmapLayer';
import { fetchPreferences, getDefaultMap, mapLayer, type MapStyle } from '../../lib/preferences';
import {
  OPEN_TICKET_STATUSES, RESOLVED_TICKET_STATUSES, isResolvedStatus, statusLabel, statusMapColor,
} from '../../lib/ticketStatus';
import { useAuth } from '../../context/AuthContext';
import type { Officer } from '../../lib/types';
import { apiJson, type StaffTicket } from '../../lib/staff';
import { TicketPanel } from '../dept/TicketPanel';
import { CITY_CENTER } from '../../lib/city';


const LEGEND = [...OPEN_TICKET_STATUSES, ...RESOLVED_TICKET_STATUSES];
/** Dot size follows priority; colour follows status. */
const PRIORITY_RADIUS: Record<number, number> = { 1: 7, 2: 10, 3: 14 };

export const IncidentMap: React.FC = () => {
  useDocumentTitle('Incident Map');
  const [tickets, setTickets] = useState<StaffTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [style, setStyle] = useState<MapStyle>(getDefaultMap);
  const [officers, setOfficers] = useState<Officer[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const { role } = useAuth();
  const layer = mapLayer(style);

  useEffect(() => {
    // The saved choice may come from another device.
    fetchPreferences().then(p => setStyle(p.default_map), () => {});
    apiJson<Officer[]>('/api/officers').then(setOfficers, () => {});
  }, []);

  const loadData = () => {
    setLoading(true);
    setError(null);
    apiFetch('/api/tickets')
      .then(async res => {
        if (!res.ok) throw new Error(`API error (${res.status})`);
        return res.json();
      })
      .then((data: StaffTicket[]) => {
        setTickets(data);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message || 'Failed to load tickets');
        setLoading(false);
      });
  };

  useEffect(() => { loadData(); }, []);

  const avgLat = tickets.length > 0
    ? tickets.reduce((s, t) => s + t.latitude, 0) / tickets.length
    : CITY_CENTER.lat;
  const avgLng = tickets.length > 0
    ? tickets.reduce((s, t) => s + t.longitude, 0) / tickets.length
    : CITY_CENTER.lng;

  const openCount = tickets.filter(t => !isResolvedStatus(t.status)).length;

  // Heatmap weights: open + priority. Same formula as PublicMap so the
  // two views share a comparable visual signal.
  const heatPoints: HeatPoint[] = useMemo(
    () => tickets.map(t => {
      const open = !isResolvedStatus(t.status) ? 0.5 : 0.0;
      const pri = Math.min(1, Math.max(0, t.priority_score / 3)) * 0.5;
      return { lat: t.latitude, lng: t.longitude, weight: Math.min(1, open + pri) };
    }),
    [tickets],
  );

  if (error) {
    return (
      <div className="p-6 max-w-6xl mx-auto min-h-screen">
        <div className="flex flex-col items-center justify-center py-24">
          <div className="w-14 h-14 rounded-full bg-status-escalated/10 border border-status-escalated/30 flex items-center justify-center mb-4">
            <AlertTriangle size={24} className="text-status-escalated" />
          </div>
          <h3 className="text-base font-semibold mb-1.5">Failed to load incident data</h3>
          <p className="text-sm text-gray-400 max-w-xs mb-5">{error}</p>
          <button type="button" onClick={loadData} className="px-4 py-2 bg-brand-lime text-background font-semibold text-xs rounded hover:bg-brand-dim">
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 min-h-screen">

      <div className="border-b border-panel-border pb-6">
        <h1 className="text-2xl font-serif italic font-bold">Incident Map</h1>
        <p className="text-gray-500 text-xs mt-1">
          Geospatial view of all reported incidents — colour shows status, size shows priority.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24" role="status" aria-label="Loading incidents">
          <Loader size={24} className="text-brand-lime animate-spin" />
        </div>
      ) : tickets.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="w-14 h-14 rounded-full bg-panel-card border border-panel-border flex items-center justify-center mb-4">
            <AlertTriangle size={24} className="text-gray-500" />
          </div>
          <h3 className="text-base font-semibold mb-1.5">No incidents to display</h3>
          <p className="text-sm text-gray-400 max-w-xs mb-5">
            When citizens file reports with location data, they will appear on this map.
          </p>
          <button type="button" onClick={loadData} className="px-4 py-2 bg-brand-lime text-background font-semibold text-xs rounded hover:bg-brand-dim">
            Refresh
          </button>
        </div>
      ) : (
        <>
          {/* Summary bar */}
          <div className="flex flex-wrap items-center gap-4 text-xs text-gray-400">
            <span className="font-mono">{tickets.length} total incidents</span>
            <span className="font-mono text-status-progress">{openCount} open</span>
            <span className="font-mono text-status-resolved">{tickets.length - openCount} resolved</span>
            <button
              type="button"
              onClick={() => setShowHeatmap(v => !v)}
              aria-pressed={showHeatmap}
              aria-label="Toggle heatmap layer"
              className={`focus-ring ml-auto inline-flex items-center gap-1.5 text-[10px] font-mono px-2.5 py-1 rounded border transition-colors ${
                showHeatmap
                  ? 'bg-brand-soft border-brand-lime/30 text-brand-lime'
                  : 'border-border-default text-text-tertiary hover:text-foreground'
              }`}
            >
              <Flame size={12} />
              {showHeatmap ? 'Heatmap on' : 'Heatmap off'}
            </button>
            <select aria-label="Map style" value={style} onChange={e => setStyle(e.target.value as MapStyle)}
              className="focus-ring rounded border border-border-default bg-background px-2 py-1 text-[10px] font-mono text-foreground">
              <option value="street">Street map</option>
              <option value="satellite">Satellite</option>
            </select>
            <div className="flex items-center gap-3 flex-wrap">
              {LEGEND.map(status => (
                <span key={status} className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: statusMapColor(status) }} />
                  {statusLabel(status)}
                </span>
              ))}
            </div>
          </div>

          {/* Map */}
          <div className="h-[600px] w-full rounded-lg overflow-hidden border border-panel-border relative">
            <MapContainer
              center={[avgLat, avgLng]}
              zoom={13}
              className={`h-full w-full ${layer.className}`}
              scrollWheelZoom={true}
            >
              <TileLayer key={style} attribution={layer.attribution} url={layer.url} />
              <HeatmapLayer points={heatPoints} visible={showHeatmap} />
              {tickets.map(t => (
                <CircleMarker
                  key={t.id}
                  center={[t.latitude, t.longitude]}
                  radius={PRIORITY_RADIUS[t.priority_score] ?? 10}
                  pathOptions={{
                    color: statusMapColor(t.status),
                    fillColor: statusMapColor(t.status),
                    fillOpacity: 0.5,
                    weight: 1.5,
                  }}
                >
                  <Popup>
                    <div className="text-xs space-y-1">
                      <p className="font-bold">{t.category}</p>
                      <p className="text-gray-500">{t.description?.slice(0, 100)}</p>
                      <p className="text-gray-400">
                        {t.latitude.toFixed(4)}, {t.longitude.toFixed(4)}
                      </p>
                      <p className="font-mono font-bold">{statusLabel(t.status)}</p>
                      <button type="button" className="underline" onClick={() => setOpenId(t.id)}>Open ticket</button>
                    </div>
                  </Popup>
                </CircleMarker>
              ))}
            </MapContainer>
          </div>
        </>
      )}
      {tickets.filter(t => t.id === openId).map(t => (
        <TicketPanel key={t.id} ticket={t} officers={officers} role={role} onClose={() => setOpenId(null)} onChanged={loadData} />
      ))}
    </div>
  );
};
