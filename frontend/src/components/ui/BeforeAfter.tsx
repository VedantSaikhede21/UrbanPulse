import React, { useState } from 'react';

interface Shot { url: string; title: string }

/** Two photos of one place. Drag the line, or use the arrow keys, to go from the problem to the repair. */
export const BeforeAfter: React.FC<{ before: Shot; after: Shot; onError: () => void }> = ({ before, after, onError }) => {
  const [at, setAt] = useState(50);
  const photo = 'absolute inset-0 h-full w-full object-cover';
  const tag = 'absolute top-3 rounded-full bg-ink px-3 py-1 text-sm font-semibold text-paper';
  return (
    <figure>
      <div className="relative aspect-[16/10] overflow-hidden rounded-xl bg-sage/25 outline-offset-4 outline-forest focus-within:outline focus-within:outline-[3px]">
        <img src={after.url} alt={after.title} onError={onError} className={photo} />
        <img src={before.url} alt={before.title} onError={onError} className={photo} style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }} />
        <span className={`${tag} left-3`} style={{ opacity: at > 15 ? 1 : 0 }}>Before</span>
        <span className={`${tag} right-3`} style={{ opacity: at < 85 ? 1 : 0 }}>After</span>
        <span aria-hidden="true" className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-paper" style={{ left: `${at}%` }}>
          <span className="absolute left-1/2 top-1/2 h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-paper bg-pink" />
        </span>
        <input
          type="range" min={0} max={100} value={at} onChange={e => setAt(Number(e.target.value))}
          aria-label="Compare before and after" aria-valuetext={`${at}% before, ${100 - at}% after`}
          className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
        />
      </div>
      <figcaption className="mt-2.5 flex flex-wrap gap-x-5 text-sm">
        <a className="link" href={before.url} target="_blank" rel="noreferrer">{before.title}</a>
        <a className="link" href={after.url} target="_blank" rel="noreferrer">{after.title}</a>
      </figcaption>
    </figure>
  );
};
