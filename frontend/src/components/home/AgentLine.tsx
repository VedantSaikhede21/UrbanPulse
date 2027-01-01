import React, { useEffect, useRef, useState } from 'react';
import { STEPS } from './steps';

/** "Sends it": far enough along to show what is done and what is still to come. */
const RESTING_STEP = 5;
const STEP_MS = 650;

/** The workflow as one line. It plays once when first seen; after that the visitor taps. */
export const AgentLine: React.FC = () => {
  const root = useRef<HTMLElement>(null);
  const timer = useRef<number>();
  const [current, setCurrent] = useState(RESTING_STEP);

  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      && !document.documentElement.classList.contains('full-motion');
    if (still) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      let step = 0;
      setCurrent(step);
      timer.current = window.setInterval(() => {
        step += 1;
        setCurrent(step);
        if (step === RESTING_STEP) window.clearInterval(timer.current);
      }, STEP_MS);
    }, { threshold: 0.45 });
    observer.observe(root.current!);
    return () => {
      observer.disconnect();
      window.clearInterval(timer.current);
    };
  }, []);

  const choose = (index: number) => {
    window.clearInterval(timer.current);
    setCurrent(index);
  };

  return (
    <section ref={root} id="how-it-works" className="hm-flow">
      <div className="hm-head">
        <h2>How a report gets sorted</h2>
        <p>Nine AI agents and one officer handle each report. Tap a step to see what it does.</p>
      </div>
      <ol className="hm-line">
        {STEPS.map(({ verb, result, detail, who, person, picture }, i) => (
          <li key={verb} className={`${i === current ? 'is-on' : i < current ? 'is-done' : ''} ${person ? 'is-person' : ''}`}>
            <button type="button" aria-expanded={i === current} onClick={() => choose(i)}>
              <b>{verb}</b>
              <span className="hm-short">{result}</span>
            </button>
            {i === current && (
              <div className="hm-open">
                <h3>{result}</h3>
                <p>{detail}</p>
                <svg viewBox="0 0 360 130" aria-hidden="true">{picture}</svg>
                <small>{who}</small>
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
};
