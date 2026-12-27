import React from 'react';

/** The six checks a report goes through, shown for the example pothole. */
interface Check {
  question: string;
  answer: string;
  detail: string;
  picture: React.ReactNode;
}

const FOREST = '#0B5A3C';
const SAGE = '#9DB79A';
const PALE = '#DCE6D6';
const PINK = '#F2709C';
const INK = '#08231A';

const Picture: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <svg viewBox="0 0 388 140" fill="none" stroke={FOREST} strokeWidth={2.5} aria-hidden="true">{children}</svg>
);

const NEARBY = [[70, 30], [318, 40], [300, 118], [88, 112], [356, 84], [36, 72]];
const LEVELS = ['Low', 'Medium', 'High'];
/** Open jobs per officer in the example; the new one goes to the shortest list. */
const OPEN_JOBS = [4, 3, 1, 4];
const HOURS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i * Math.PI) / 6;
  const at = (r: number) => `${(194 + r * Math.sin(angle)).toFixed(1)} ${(70 - r * Math.cos(angle)).toFixed(1)}`;
  return `M${at(46)}L${at(51)}`;
}).join('');

export const CHECKS: Check[] = [
  {
    question: 'What is it?',
    answer: 'A pothole.',
    detail: 'Deep, and holding water.',
    picture: (
      <Picture>
        <image
          href="/story/v2/img/photo.webp" x="0" y="-86" width="388" height="256"
          preserveAspectRatio="xMidYMid slice" style={{ clipPath: 'inset(86px 0 30px 0 round 8px)' }}
        />
        <path
          className="sd-line" pathLength={1} stroke={PINK} strokeWidth={4}
          d="M58 70 C70 34 140 22 200 28 C262 34 314 58 308 86 C300 118 226 132 164 126 C104 120 48 106 58 70Z"
        />
      </Picture>
    ),
  },
  {
    question: 'Is it real?',
    answer: 'Looks genuine.',
    detail: 'The photo matches the words.',
    picture: (
      <Picture>
        <rect x="10" y="20" width="136" height="100" rx="8" fill={SAGE} stroke="none" />
        <path d="M40 84c10-22 66-24 78-4 6 16-18 24-42 24s-42-6-36-20Z" fill={FOREST} stroke="none" />
        <path d="M252 38h118M252 66h96M252 94h108" stroke={SAGE} strokeWidth={9} strokeLinecap="round" />
        <path className="sd-line" pathLength={1} stroke={PINK} strokeWidth={4} d="M152 70H238" />
        <circle className="sd-grow sd-wait-3" cx="195" cy="70" r="20" fill={FOREST} stroke="none" />
        <path className="sd-line sd-wait-4" pathLength={1} stroke="#F6F8F1" strokeWidth={4} d="M186 70l7 7 12-14" />
      </Picture>
    ),
  },
  {
    question: 'Already reported?',
    answer: 'No.',
    detail: 'Nothing else within 100 metres.',
    picture: (
      <Picture>
        <path d="M0 96L388 40M120 0L170 140M286 0L262 140" stroke="#C9D8C3" strokeWidth={9} />
        {NEARBY.map(([x, y]) => <circle key={x} cx={x} cy={y} r="6" fill={SAGE} stroke="none" />)}
        <circle className="sd-grow" cx="194" cy="70" r="66" fill={SAGE} fillOpacity={0.28} />
        <path className="sd-line sd-wait-2" pathLength={1} d="M194 70H260" />
        <text className="sd-fade sd-wait-3" x="205" y="60" fill={INK} stroke="none" fontSize="16" fontWeight="600">100 m</text>
        <circle cx="194" cy="70" r="9" fill={PINK} stroke={INK} />
      </Picture>
    ),
  },
  {
    question: 'How urgent?',
    answer: 'High.',
    detail: 'Wide enough to catch a wheel.',
    picture: (
      <Picture>
        {LEVELS.map((level, i) => {
          const box = { x: i * 132, y: 88 - i * 32, width: 120, height: 44 + i * 32, rx: 6, stroke: 'none' };
          const high = i === 2;
          return (
            <React.Fragment key={level}>
              <rect {...box} fill={PALE} />
              <rect {...box} className={`sd-fill sd-wait-${i + 1}`} fill={high ? FOREST : SAGE} />
              <text
                className={high ? 'sd-fade sd-wait-3' : undefined} x={box.x + 14} y={box.y + 28}
                fill={high ? '#F3F7EE' : INK} stroke="none" fontSize="17" fontWeight={high ? 600 : 400}
              >
                {level}
              </text>
            </React.Fragment>
          );
        })}
      </Picture>
    ),
  },
  {
    question: 'Whose job?',
    answer: 'The roads team.',
    detail: 'The least busy officer gets it.',
    picture: (
      <Picture>
        {OPEN_JOBS.map((jobs, i) => {
          const x = 52 + i * 95;
          const free = jobs === Math.min(...OPEN_JOBS);
          const color = free ? FOREST : SAGE;
          return (
            <React.Fragment key={x}>
              <circle cx={x} cy="16" r="11" fill={color} stroke="none" />
              <path d={`M${x - 21} 52c0-28 42-28 42 0Z`} fill={color} stroke="none" />
              {Array.from({ length: jobs }, (_, n) => (
                <rect key={n} x={x - 21} y={62 + n * 16} width="42" height="11" rx="3" fill={PALE} stroke="none" />
              ))}
              {free && <rect className="sd-fill sd-wait-3" x={x - 21} y={62 + jobs * 16} width="42" height="11" rx="3" fill={PINK} stroke="none" />}
            </React.Fragment>
          );
        })}
      </Picture>
    ),
  },
  {
    question: 'By when?',
    answer: '24 hours.',
    detail: 'If it runs late, it goes up a level.',
    picture: (
      <Picture>
        <circle cx="194" cy="70" r="62" fill={PALE} stroke="none" />
        <circle className="sd-line" pathLength={1} cx="194" cy="70" r="62" strokeWidth={8} transform="rotate(-90 194 70)" />
        <path d={HOURS} />
        <path className="sd-hand" d="M194 70V32" stroke={PINK} strokeWidth={5} strokeLinecap="round" />
        <circle cx="194" cy="70" r="6" fill={INK} stroke="none" />
      </Picture>
    ),
  },
];
