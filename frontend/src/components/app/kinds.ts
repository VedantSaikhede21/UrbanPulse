import { t } from '../../lib/i18n';

/** The five kinds of problem: a short name, and how to ask whether it is gone. */
export interface Kind {
  id: string;
  category: string;
  name: string;
  examples: string;
  ask: string;
}

export const KINDS: Kind[] = [
  { id: 'road', category: 'Roads & Potholes', name: 'Road', examples: 'Potholes, cracks, broken footpaths', ask: 'Is the road fixed?' },
  { id: 'water', category: 'Water Leak', name: 'Water', examples: 'Leaks, burst pipes, no supply', ask: 'Has the leak stopped?' },
  { id: 'garbage', category: 'Garbage & Sanitation', name: 'Garbage', examples: 'Uncollected waste, blocked drains', ask: 'Is the garbage gone?' },
  { id: 'light', category: 'Streetlight & Electrical', name: 'Streetlight', examples: 'Dead lamps, loose wires', ask: 'Is the light back on?' },
  { id: 'sign', category: 'Signage & Hazards', name: 'Danger', examples: 'Missing signs, open manholes', ask: 'Is it safe now?' },
];

export const kindOf = (category: string): Kind => KINDS.find(k => k.category === category) ?? KINDS[KINDS.length - 1];
export const kindName = (category: string): string => t(kindOf(category).name);
