import { t } from '../../lib/i18n';
import { KINDS, UNSORTED } from '../app/kinds';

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
/** The street scene for a type, as a round picture. */
export const iconFor = (category: string) => `/app/v1/${KINDS.find(k => k.category === category)?.id ?? 'sign'}.svg`;
