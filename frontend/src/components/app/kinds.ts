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

/** Sent without a type: the resident only said what is wrong, and the agents pick the type. */
export const UNSORTED = 'Uncategorized';
const ANYTHING: Kind = { id: 'other', category: UNSORTED, name: 'Not sorted yet', examples: '', ask: 'Is it fixed?' };

export const kindOf = (category: string): Kind => KINDS.find(k => k.category === category) ?? ANYTHING;
export const kindName = (category: string): string => t(kindOf(category).name);

// The words that the server looks for when no AI answers, so the card shows the same team while the resident writes.
const WORDS: [id: string, words: RegExp][] = [
  ['water', /\b(water|leak|pipe|pipeline|burst|sewage|drain|paani|pani)s?\b|पानी|पाणी|गळती|रिसाव|पाइप|नाली|गटार/gi],
  ['garbage', /\b(garbage|trash|waste|rubbish|litter|dustbin|dump|smell|sanitation|kachra|kachara|kooda)s?\b|कचरा|कूड़ा|घाण|गंदगी|दुर्गंध/gi],
  ['light', /\b(streetlight|street light|light|lamp|electric|electricity|wire|transformer|bijli|batti)s?\b|बिजली|बत्ती|वीज|दिवा|दिवे|तार/gi],
  ['road', /\b(pothole|road|tar|asphalt|footpath|pavement|speed breaker|gaddha|khadda|sadak|rasta)s?\b|गड्ढा|गड्ढे|खड्डा|खड्डे|सड़क|रस्ता/gi],
  ['sign', /\b(sign|signboard|signal|hazard|manhole|fallen tree|barricade)s?\b|साइनबोर्ड|संकेत|फलक|मैनहोल|पेड़|झाड/gi],
];

/** The type that the words point to, or null. */
export function guessKind(text: string): Kind | null {
  const hits = WORDS.map(([id, words]) => [id, new Set(text.toLowerCase().match(words) ?? []).size] as const);
  const [id, count] = hits.reduce((best, next) => (next[1] > best[1] ? next : best));
  return count ? KINDS.find(k => k.id === id)! : null;
}
