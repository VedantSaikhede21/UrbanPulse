import { CITY_CENTER } from '../../lib/city';

const RAD = Math.PI / 180;

/** How high the sun stands over the city, in degrees. Good to a fraction of a degree. */
export function sunHeight(now: Date): number {
  const d = now.getTime() / 86400000 - 10957.5; // days since noon on 1 January 2000
  const g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
  const along = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, tilt = 23.439 * RAD;
  const right = Math.atan2(Math.cos(tilt) * Math.sin(along), Math.cos(along)), up = Math.asin(Math.sin(tilt) * Math.sin(along));
  const turned = (280.46062 + 360.98564737 * d + CITY_CENTER.lng) * RAD - right, lat = CITY_CENTER.lat * RAD;
  return Math.asin(Math.sin(lat) * Math.sin(up) + Math.cos(lat) * Math.cos(up) * Math.cos(turned)) / RAD;
}

/** After sunset in the city. `?light=evening` or `?light=day` in the address shows the other one. */
export function isDark(now = new Date()): boolean {
  const asked = new URLSearchParams(window.location.search).get('light');
  return asked === 'evening' || (asked !== 'day' && sunHeight(now) < -0.833);
}
