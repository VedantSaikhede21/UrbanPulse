import React from 'react';

/** The nine agents and the one person a report passes, shown for an example streetlight. */
interface Step {
  verb: string;
  result: string;
  detail: string;
  who: string;
  person?: boolean;
  picture: React.ReactNode;
}

/** Colors come from home.css: hm-a is the accent, hm-d a darker panel, hm-w white, hm-l lamp light. */
const CITY_DOTS = Array.from({ length: 36 }, (_, i) => ({
  x: 10 + (i % 12) * 31,
  y: 22 + Math.floor(i / 12) * 43,
  tone: i === 19 ? 'hm-a' : i % 5 === 1 ? 'hm-d' : 'hm-w',
}));

export const STEPS: Step[] = [
  {
    verb: 'Reads it', result: 'Streetlight', who: 'Report agent',
    detail: '“The light outside our gate is dead” becomes a streetlight report.',
    picture: <><path d="M4 20H300M4 58H90M236 58H340M4 96H220" /><path className="hm-al" strokeWidth="9" d="M112 58H214" /></>,
  },
  {
    verb: 'Looks at it', result: 'Lamp is out', who: 'Vision agent',
    detail: 'The lamp head is dark while the shops behind it are lit.',
    picture: (
      <>
        <rect className="hm-d" x="2" y="4" width="180" height="122" rx="8" />
        <path d="M60 126V52C60 34 78 28 96 28H112" />
        <path className="hm-w" d="M112 20h34l8 14h-42z" />
        <circle className="hm-al" cx="133" cy="28" r="34" />
        <path className="hm-al" d="M178 28H250" />
        <path d="M262 28H350M262 56H326" />
      </>
    ),
  },
  {
    verb: 'Trusts it', result: 'Genuine', who: 'Trust agent',
    detail: 'The photo and the words describe the same thing.',
    picture: (
      <>
        <rect className="hm-d" x="2" y="16" width="120" height="96" rx="8" />
        <path d="M34 112V56q0-16 18-16h18M238 34H356M238 64H330M238 94H344" />
        <path className="hm-al" d="M122 64H232" />
        <circle className="hm-w" cx="177" cy="64" r="21" />
        <path className="hm-tick" d="M168 64l7 7 12-14" />
      </>
    ),
  },
  {
    verb: 'Compares it', result: 'First report', who: 'Duplicates agent',
    detail: 'No open report within 100 metres looks like this one.',
    picture: (
      <>
        <circle className="hm-d" cx="180" cy="65" r="60" />
        <circle cx="180" cy="65" r="60" strokeDasharray="3 8" />
        {[[40, 30], [318, 22], [296, 108], [74, 104]].map(([x, y]) => <circle key={x} className="hm-w" cx={x} cy={y} r="7" />)}
        <circle className="hm-a" cx="180" cy="65" r="10" />
      </>
    ),
  },
  {
    verb: 'Weighs it', result: 'High', who: 'Priority agent',
    detail: 'A dark pole beside a crossing, on a road people walk at night.',
    picture: (
      <>
        <rect className="hm-d" x="2" y="90" width="108" height="38" rx="6" />
        <rect className="hm-d" x="126" y="54" width="108" height="74" rx="6" />
        <rect className="hm-a" x="250" y="8" width="108" height="120" rx="6" />
      </>
    ),
  },
  {
    verb: 'Sends it', result: 'Electrical', who: 'Routing agent',
    detail: 'Streetlights belong to the electrical team, so it goes to one of their officers.',
    picture: (
      <>
        <path d="M4 65H70C130 65 120 14 180 14H350M70 65C130 65 120 82 180 82H350M70 65C130 65 120 116 180 116H350" />
        <path className="hm-al" d="M4 65H70C130 65 120 48 180 48H342" />
        <circle className="hm-a" cx="350" cy="48" r="9" />
      </>
    ),
  },
  {
    verb: 'Times it', result: '12 hours', who: 'Deadline agent',
    detail: 'That is the limit for streetlights. Past it, the report moves up on its own.',
    picture: (
      <>
        <path className="hm-dl" strokeWidth="12" d="M6 100H354" />
        <path className="hm-al" strokeWidth="12" d="M6 100H180" />
        <path d="M6 72V48M93 72V60M180 72V48M267 72V60M354 72V48" />
      </>
    ),
  },
  {
    verb: 'Repairs it', result: 'An officer', who: 'Not an agent', person: true,
    detail: 'A person. They fix the lamp and upload a photo of it.',
    picture: (
      <>
        <circle className="hm-w" cx="60" cy="38" r="24" />
        <path className="hm-w" d="M14 126c2-36 20-50 46-50s44 14 46 50z" />
        <path className="hm-ll" d="M130 84H230" />
        <rect className="hm-d" x="246" y="20" width="112" height="106" rx="8" />
        <path d="M276 126V62q0-16 16-16h12" />
        <path className="hm-l" d="M304 40h26l6 12h-32z" />
      </>
    ),
  },
  {
    verb: 'Checks it', result: 'Fixed', who: 'Verification agent',
    detail: 'The new photo is compared with the first one. If unsure, a supervisor decides.',
    picture: (
      <>
        <rect className="hm-d" x="2" y="6" width="168" height="118" rx="8" />
        <rect className="hm-d" x="190" y="6" width="168" height="118" rx="8" />
        <path className="hm-l" opacity=".3" d="M272 46l-28 78h96l-30-78z" />
        <path d="M50 124V58q0-18 18-18h14M238 124V58q0-18 18-18h14" />
        <path className="hm-w" opacity=".35" d="M82 32h32l7 13H82z" />
        <path className="hm-l" d="M270 32h32l7 13h-39z" />
      </>
    ),
  },
  {
    verb: 'Counts it', result: 'City updated', who: 'Analytics agent',
    detail: 'The live numbers and the map change for everyone.',
    picture: <>{CITY_DOTS.map(({ x, y, tone }) => <circle key={`${x}-${y}`} className={tone} cx={x} cy={y} r="8" />)}</>,
  },
];
