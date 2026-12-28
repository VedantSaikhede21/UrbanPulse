import { t } from '../../lib/i18n';
import { kindOf } from '../app/kinds';

/** Plain name for each type of report. */
const NAMES: Record<string, string> = {
  'Water Leak': 'Water leaks',
  'Roads & Potholes': 'Roads and potholes',
  'Garbage & Sanitation': 'Garbage',
  'Streetlight & Electrical': 'Streetlights',
  'Signage & Hazards': 'Signs and hazards',
};

export const kindName = (category: string) => t(NAMES[category] ?? category);
/** The street scene for a type, as a round picture. */
export const iconFor = (category: string) => `/app/v1/${kindOf(category).id}.svg`;
