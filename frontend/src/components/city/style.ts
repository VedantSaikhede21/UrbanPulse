import type { DataDrivenPropertyValueSpecification, LayerSpecification, RasterDEMSourceSpecification, StyleSpecification } from 'maplibre-gl';
import { satelliteAttribution, satelliteTileUrl } from '../../lib/mapTiles';

type Rule = DataDrivenPropertyValueSpecification<any> & any[];
type Layer = LayerSpecification;

/** Map data, cut by us from open sources. A new version gets a new folder, because browsers keep it. */
export const DATA = '/city/v1/';
export const CREDITS = '© OpenStreetMap contributors, Overture Maps, Google Open Buildings';
/** Hills are drawn a little taller than they are. */
export const HILLS = 1.35;
/** Everything there is to see: west, south, east, north. */
export const EDGES: [number, number, number, number] = [72.82, 18.86, 73.32, 19.30];

/** Name, longitude, latitude. */
export const AREAS: [string, number, number][] = [
  ['Kharghar', 73.0665, 19.0455],
  ['CBD Belapur', 73.0385, 19.019],
  ['Nerul', 73.0175, 19.0365],
  ['Vashi', 72.9985, 19.0765],
  ['Sanpada', 73.0117, 19.0607],
  ['Kopar Khairane', 73.0041, 19.1019],
  ['Ghansoli', 72.9995, 19.1205],
  ['Airoli', 72.9967, 19.1555],
  ['Taloja', 73.105, 19.0755],
  ['Kalamboli', 73.1035, 19.0310],
  ['Kamothe', 73.096, 19.0165],
  ['Panvel', 73.1165, 18.9895],
  ['Ulwe', 73.0215, 18.9708],
  ['Seawoods', 73.0185, 19.0135],
];

const hills = {
  type: 'raster-dem', tiles: [`${location.origin}${DATA}dem-{z}-{x}-{y}.png`], tileSize: 512, minzoom: 10, maxzoom: 12,
  bounds: [72.69, 18.735, 73.47, 19.39], encoding: 'terrarium',
} satisfies RasterDEMSourceSpecification;

const kind = (...k: string[]): Rule => ['in', ['get', 'k'], ['literal', k]];
const grow = (...stops: unknown[]): Rule => ['interpolate', ['exponential', 1.6], ['zoom'], ...stops];
const width = (k: number) => grow(10, ['*', k * .3, ['max', .6, ['get', 'w']]], 14, ['*', k * .95, ['+', .5, ['get', 'w']]], 18, ['*', k * 9, ['+', .9, ['get', 'w']]]);
const fill = (id: string, color: string, ...k: string[]): Layer => ({ id, type: 'fill', source: 'ground', filter: kind(...k), paint: { 'fill-color': color } } as Layer);
/** Colors of the names on the map. */
export const ink = (dark: boolean) => (dark ? { 'text-color': '#E8EFE2', 'text-halo-color': 'rgba(13,38,29,.88)' } : { 'text-color': '#08231A', 'text-halo-color': 'rgba(243,246,239,.92)' });
const words = (font: string, dark: boolean) => (id: string, filter: Rule, layout: object, paint: object, more: object): Layer => ({ id, type: 'symbol', source: 'ground', filter, layout: { 'text-font': [font], 'text-padding': 6, ...layout }, paint: { ...ink(dark), 'text-halo-width': 1.6, ...paint }, ...more } as Layer);

/** The city from above: ground, water, roads and names, by day or after sunset. */
export function cityStyle(ground: GeoJSON.FeatureCollection, fonts: { text: string; title: string }, dark = false): StyleSpecification {
  const by = (day: string, evening: string) => (dark ? evening : day);
  const lane = by('#A3A9A2', '#46544D');
  const named = words(fonts.text, dark);
  const road = (lo: number): Rule => ['all', kind('road'), ['>=', ['get', 'w'], lo]];
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  return {
    version: 8,
    sources: {
      ground: { type: 'geojson', data: ground, tolerance: .2, attribution: CREDITS },
      hills,
      shade: hills,
      heat: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      photo: { type: 'raster', tiles: [satelliteTileUrl], tileSize: 256, maxzoom: 18, attribution: satelliteAttribution },
      areas: { type: 'geojson', data: { type: 'FeatureCollection', features: AREAS.map(([n, x, y]) => ({ type: 'Feature', properties: { n, big: n === 'Kharghar' ? 1 : 0 }, geometry: { type: 'Point', coordinates: [x, y] } })) } },
    },
    terrain: { source: 'hills', exaggeration: HILLS },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': by('#C9CDBF', '#24372F') } },
      fill('urban', by('#CDD0C6', '#283B33'), 'urban'),
      fill('shrub', by('#AEBF9F', '#1C3229'), 'shrub'), fill('forest', by('#8CA886', '#183127'), 'forest'), fill('mangrove', by('#86A587', '#1A3329'), 'mangrove', 'wetland'),
      fill('school', by('#D6D8CB', '#2B3E36'), 'school'), fill('park', by('#93B187', '#1A3A2B'), 'park'), fill('sand', by('#EDEFE4', '#33463D'), 'sand'), fill('pitch', by('#83A67C', '#1D4030'), 'pitch'),
      { id: 'relief', type: 'hillshade', source: 'shade', paint: { 'hillshade-shadow-color': '#0B5A3C', 'hillshade-highlight-color': by('#DDE8CF', '#3B5248'), 'hillshade-accent-color': '#0B5A3C', 'hillshade-exaggeration': .55, 'hillshade-illumination-direction': 125 } },
      fill('water', by('#17503B', '#0A2B20'), 'water'),
      { id: 'shore', type: 'line', source: 'ground', filter: kind('water'), paint: { 'line-color': by('#F3F6EF', '#7C8A82'), 'line-opacity': .5, 'line-width': grow(10, .4, 16, 2) } },
      { id: 'stream', type: 'line', source: 'ground', filter: kind('stream'), layout: round, paint: { 'line-color': by('#17503B', '#0A2B20'), 'line-width': grow(11, .5, 15, 3, 18, 14) } },
      { id: 'lanes', type: 'line', source: 'ground', minzoom: 13.8, filter: ['all', kind('road'), ['<', ['get', 'w'], 1]], layout: round, paint: { 'line-color': lane, 'line-width': grow(14, .5, 18, ['case', ['<', ['get', 'w'], 0], 4, 9]), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 13.8, 0, 14.6, .85] } },
      { id: 'edge', type: 'line', source: 'ground', minzoom: 12.5, filter: road(1), layout: round, paint: { 'line-color': by('#E4E5DC', '#7C8A82'), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 12.2, ['case', ['>', ['get', 'w'], 1.6], 1, 0], 13.2, 1], 'line-width': width(1.22) } },
      { id: 'road', type: 'line', source: 'ground', filter: road(1), layout: { ...round, 'line-sort-key': ['get', 'w'] }, paint: { 'line-color': ['case', ['>=', ['get', 'w'], 5], by('#969D96', '#515F58'), lane], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 12.2, ['case', ['>', ['get', 'w'], 1.6], 1, 0], 13.2, 1], 'line-width': width(1) } },
      { id: 'dash', type: 'line', source: 'ground', minzoom: 15.4, filter: road(3), paint: { 'line-color': '#F6F7F1', 'line-width': grow(15, .7, 18, 3), 'line-dasharray': [4, 5] } },
      { id: 'rail', type: 'line', source: 'ground', filter: kind('rail'), paint: { 'line-color': by('#08231A', '#9DB79A'), 'line-width': grow(10, .6, 14, 1.6, 18, 7), 'line-dasharray': [3, 1] } },
      { id: 'photo', type: 'raster', source: 'photo', layout: { visibility: 'none' } },
      {
        id: 'heat', type: 'heatmap', source: 'heat', maxzoom: 16.1, layout: { visibility: 'none' },
        paint: {
          'heatmap-weight': ['get', 'weight'],
          'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 10, 26, 14, 60],
          'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 14.5, .8, 16, 0],
          'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(255,143,178,0)', .15, 'rgba(255,143,178,.35)', .5, 'rgba(242,112,156,.75)', 1, '#F2709C'],
        },
      },
      named('road-names', ['all', kind('road'), ['has', 'n'], ['!', ['in', ' - ', ['get', 'n']]]], { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-size': grow(14, 13, 18, 17), 'symbol-spacing': 420 }, {}, { minzoom: 14.8 }),
      named('places', ['all', kind('park', 'water', 'school', 'pitch', 'spot'), ['has', 'n']], { 'text-field': ['get', 'n'], 'text-size': 15, 'text-max-width': 8 }, { 'text-color': by('#0B5A3C', '#B9CDB2') }, { minzoom: 14.2 }),
      { id: 'area-names', type: 'symbol', source: 'areas', maxzoom: 14.2, layout: { 'text-field': ['get', 'n'], 'text-font': [fonts.title], 'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, ['case', ['==', ['get', 'big'], 1], 24, 15], 14, ['case', ['==', ['get', 'big'], 1], 46, 28]], 'text-allow-overlap': ['step', ['zoom'], false, 11, true] }, paint: { ...ink(dark), 'text-halo-width': 2 } },
    ] as Layer[],
  };
}
