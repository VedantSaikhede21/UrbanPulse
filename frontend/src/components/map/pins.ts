import { divIcon, type DivIcon } from 'leaflet';
import { statusMarkSvg } from '../../lib/ticketStatus';

/** A report on a map: the same ring that stands beside its status in a list. */
export const statusPin = (status: string, late = false, size = 24): DivIcon =>
  divIcon({
    className: 'custom-map-marker',
    html: `<span style="display:block;border-radius:50%;box-shadow:0 0 0 2.5px #fbfcf8,0 3px 8px rgb(8 35 26/.55)">${statusMarkSvg(status, late, size)}</span>`,
    iconSize: [size, size],
  });

/** One chosen place, as a drop with its point on the spot. */
export const placePin: DivIcon = divIcon({
  className: 'custom-map-marker',
  html: '<svg xmlns="http://www.w3.org/2000/svg" width="38" height="48" viewBox="0 0 38 48"><path d="M19 46C9 33 3 26 3 18a16 16 0 0 1 32 0c0 8-6 15-16 28z" fill="#0b5a3c" stroke="#fbfcf8" stroke-width="3"/><circle cx="19" cy="18" r="6.5" fill="#f2709c"/></svg>',
  iconSize: [38, 48],
  iconAnchor: [19, 47],
});
