import React, { useState } from 'react';

const ENDINGS = [
  {
    title: 'Without anyone watching', lit: false,
    steps: [['Reported', '8:43 AM'], ['Forwarded'], ['Forwarded again'], ['No updates'], ['Day 11', 'Still dark']],
  },
  {
    title: 'With UrbanPulse', lit: true,
    steps: [['Reported', '8:43 AM'], ['Damage confirmed'], ['Officer assigned'], ['Repaired'], ['Resident told', '10:23 AM']],
  },
];

/** The same broken streetlight, ignored on the left and repaired on the right. */
export const StreetEndings: React.FC = () => {
  const [bothLit, setBothLit] = useState(false);

  /** The cursor is a torch: light falls on the street where it points. */
  const pointTorch = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--torch-x', `${e.clientX - box.left}px`);
    e.currentTarget.style.setProperty('--torch-y', `${e.clientY - box.top}px`);
  };

  return (
    <section className="hm-street">
      <div className="hm-street-pic" onPointerMove={pointTorch}>
        <img src="/story/v2/img/street.webp" alt="A street at night. The left streetlight is dead, the right one is lit." loading="lazy" />
        <img className={`hm-lit ${bothLit ? 'is-on' : ''}`} src="/story/v2/img/street-both.webp" alt="" loading="lazy" />
        <img className="hm-torch" src="/story/v2/img/street-both.webp" alt="" loading="lazy" />
        <div className="hm-head">
          <h2>One street. Two endings.</h2>
          <p>The same broken streetlight, reported at 8:43 in the morning.</p>
        </div>
        <button type="button" className="hm-switch" aria-pressed={bothLit} onClick={() => setBothLit(on => !on)}>
          <i aria-hidden="true" />{bothLit ? 'Fixed' : 'Fix this one too'}
        </button>
      </div>
      <div className="hm-endings">
        {ENDINGS.map(({ title, lit, steps }) => (
          <div key={title} className={lit ? 'is-lit' : undefined}>
            <h3>{title}{lit && <small>an example, not a real case</small>}</h3>
            <ol>{steps.map(([what, when], i) => <li key={what} style={{ '--n': i } as React.CSSProperties}>{what}{when && <><br />{when}</>}</li>)}</ol>
          </div>
        ))}
      </div>
    </section>
  );
};
