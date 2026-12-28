/** Plain name and drawing for each type of report. */
const KINDS: Record<string, [string, string]> = {
  'Water Leak': ['Water leaks', 'M12 3s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11z'],
  'Roads & Potholes': ['Roads and potholes', 'M7 21 10 3M17 21 14 3M12 5v2M12 11v2M12 17v2'],
  'Garbage & Sanitation': ['Rubbish', 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5'],
  'Signage & Hazards': ['Signs and hazards', 'M12 4 2.5 20h19zM12 10v4M12 17v.1'],
};

export const kindName = (category: string) => KINDS[category]?.[0] ?? category;
export const iconFor = (category: string) => KINDS[category]?.[1] ?? 'M12 7v6M12 17v.1';
