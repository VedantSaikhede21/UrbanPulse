import { t } from '../../lib/i18n';
import { UNSORTED } from '../app/kinds';

/** Plain name for each type of report. */
const NAMES: Record<string, string> = {
  'Water Leak': 'Water leaks',
  'Roads & Potholes': 'Roads and potholes',
  'Garbage & Sanitation': 'Garbage',
  'Streetlight & Electrical': 'Streetlights',
  'Signage & Hazards': 'Signs and hazards',
  [UNSORTED]: 'Not sorted yet',
};

export const kindName = (category: string) => t(NAMES[category] ?? category);

/** One line drawing for each type, on a square of 24. */
const DRAWINGS: Record<string, string> = {
  'Water Leak': 'M12 3.5c3.6 4.4 5.6 7.2 5.6 10.2a5.6 5.6 0 0 1-11.2 0c0-3 2-5.8 5.6-10.2z',
  'Roads & Potholes': 'M8.5 4 4.5 20M15.5 4l4 16M12 4.5v3M12 10.5v3M12 16.5v3',
  'Garbage & Sanitation': 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.3 11v5.5M13.7 11v5.5',
  'Streetlight & Electrical': 'M9.5 20.5h5M9.5 17.5c0-2.5-3-4-3-7.5a5.5 5.5 0 0 1 11 0c0 3.5-3 5-3 7.5z',
  'Signage & Hazards': 'M12 4 3.5 19.5h17zM12 10v4.5M12 17v.2',
};

export const drawingOf = (category: string) => DRAWINGS[category] ?? 'M9 9.5a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 17.8v.2';
