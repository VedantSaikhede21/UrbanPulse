import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { CHECKS } from './checks';
import { CHAPTERS, TIDE_BANDS, startStory } from './engine';
import { BRANCHES, LAMPS, PIPE } from './math';
import './story.css';

const MOTION_KEY = 'up:story-motion';
const SMALL_SCREEN = '(max-width: 900px)';
const REPORT_PATH = '/citizen/report';

/** The visitor's own choice wins; otherwise follow the computer's setting. */
function startsMoving() {
  if (window.matchMedia(SMALL_SCREEN).matches) return false;
  const chosen = localStorage.getItem(MOTION_KEY);
  if (chosen) return chosen === 'on';
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const Logo = () => (
  <Link className="sd-logo" to="/" onClick={() => window.scrollTo({ top: 0 })}>
    <svg aria-hidden="true" width="32" height="25" viewBox="0 0 34 26">
      <path d="M3 23A15 15 0 0 1 31 23" fill="none" stroke="currentColor" strokeWidth="3" />
      <circle cx="17" cy="7.5" r="5" fill="#F2709C" />
    </svg>
    UrbanPulse
  </Link>
);

/**
 * Opening of the home page: the view falls from the sky to one pothole, follows
 * the report under the road through its checks, and comes back up to a repair.
 */
export const StraightDown: React.FC = () => {
  const root = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  const [moving, setMoving] = useState(startsMoving);
  const [past, setPast] = useState(false);

  const chooseMotion = (on: boolean) => {
    localStorage.setItem(MOTION_KEY, on ? 'on' : 'off');
    window.scrollTo({ top: 0 });
    setMoving(on);
  };

  // Lets the story's own transitions run for someone whose computer asks for
  // less motion but who chose to play it (see the rule in index.css).
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('full-motion', moving);
    return () => document.documentElement.classList.remove('full-motion');
  }, [moving]);

  useEffect(() => (moving ? startStory(root.current!) : undefined), [moving]);

  // The page behind the splash screen matches the sky; restore it on the way
  // out, and start the next page at its top instead of thirteen screens down.
  useLayoutEffect(() => {
    document.documentElement.classList.add('is-home');
    return () => {
      document.documentElement.classList.remove('is-home');
      window.scrollTo({ top: 0 });
    };
  }, []);

  useEffect(() => {
    const onScroll = () => {
      // Leaving the page scrolls to the top after the story is already gone.
      if (root.current) setPast(root.current.getBoundingClientRect().bottom < 80);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div ref={root} className={`sd ${moving ? '' : 'is-still'}`}>
      <a className="sd-skip" href="#after-story">Skip the story</a>
      <header className={`sd-nav ${past ? 'is-past' : ''}`}>
        <Logo />
        <nav aria-label="Main">
          <Link to="/public-map">City map</Link>
          <a href="#how-it-works">How it works</a>
          <Link to="/about">About</Link>
        </nav>
        <div className="sd-nav-right">
          <button type="button" className="sd-motion" aria-pressed={moving} onClick={() => chooseMotion(!moving)}>
            {moving ? 'Motion on' : 'Motion off'}
          </button>
          {user ? <Link to="/auth/post-login">My dashboard</Link> : <Link to="/auth/citizen-login">Sign in</Link>}
          <Link className="sd-pill" to={REPORT_PATH}>Report a problem</Link>
        </div>
      </header>
      {moving ? <MovingStory /> : <StillStory onPlay={() => chooseMotion(true)} />}
      <p id="after-story" className="sd-note" tabIndex={-1}>
        The city is a 3D model and the pothole is an example, not a real report.
      </p>
    </div>
  );
};

/** Static markup only: engine.ts moves it, so React must never re-render it. */
const MovingStory = React.memo(() => (
  <div className="sd-story">
    <div className="sd-view">
      <div className="sd-stage">
        <canvas className="sd-film sd-full" width="1440" height="900" aria-hidden="true" />
        <img className="sd-block sd-full" src="/story/v2/img/block-broken.webp" alt="A cut-out piece of road with a water-filled pothole and a pink cone" />
        <div className="sd-under" aria-hidden="true">
          <img src="/story/v2/img/ground-1.webp" alt="" />
          <img src="/story/v2/img/ground-2.webp" alt="" />
          <svg className="sd-water" style={PIPE} viewBox={`0 0 ${PIPE.width} ${PIPE.height}`}>
            <path fill="#A9C2B0" />
            <path fill="#D3E2D6" fillOpacity="0.8" />
            {[3, 2, 4, 2.5, 3.5, 2].map((r, i) => <circle key={i} r={r} fill="#F3F7EE" />)}
          </svg>
          <div className="sd-glass" style={PIPE} />
          {LAMPS.map(({ x, left, top }) => <i key={x} className="sd-lamp" style={{ left, top }} />)}
          {BRANCHES.map(({ team, left, top }) => <span key={team} className="sd-branch" style={{ left, top }}>{team}</span>)}
        </div>
        <div className="sd-compare sd-full">
          <img className="sd-fixed sd-full" src="/story/v2/img/block-fixed.webp" alt="The same road, repaired" />
          <img className="sd-before sd-full" src="/story/v2/img/block-broken.webp" alt="The road before the repair" />
          <div className="sd-cutline" aria-hidden="true" />
          <span className="sd-tag sd-tag-before">Before</span>
          <span className="sd-tag sd-tag-after">After</span>
        </div>
        <div className="sd-creek sd-full">
          <img className="sd-full" src="/story/v2/img/creek-day.webp" alt="The city across a creek, with flamingos in the shallow water" />
          <img className="sd-night sd-full" src="/story/v2/img/creek-night.webp" alt="" />
          <div className="sd-dusk sd-full" />
        </div>
        <svg className="sd-tide sd-full" viewBox="0 0 1440 900" aria-hidden="true">
          {TIDE_BANDS.map(color => <path key={color} fill={color} />)}
          <path fill="none" stroke="#F6F8F1" strokeWidth="3" />
        </svg>
        <canvas className="sd-birds sd-full" width="1440" height="900" aria-hidden="true" />

        <section className="sd-text sd-text-hero">
          <h1>From up here,<br />everything<br />looks fine<span className="sd-stop-first">.</span></h1>
          <p>One photo of a street problem becomes a repair with a deadline.</p>
          <button type="button" className="sd-pill sd-big sd-start">Take me down</button>
        </section>
        <p className="sd-text sd-say sd-text-here">From here, too.</p>
        <h2 className="sd-text sd-say sd-text-street">Down here, it doesn’t.</h2>
        <h2 className="sd-text sd-say sd-text-photo">So you take one photo.</h2>
        <h2 className="sd-text sd-say sd-on-dark sd-text-under">The rest happens underneath.</h2>
        <div className="sd-veil" aria-hidden="true" />
        <div className="sd-cards">
          {CHECKS.map(check => (
            <article key={check.question} className="sd-card">
              <h3>{check.question}</h3>
              <div>{check.picture}</div>
              <p><b>{check.answer}</b> {check.detail}</p>
            </article>
          ))}
        </div>
        <section className="sd-text sd-text-fix"><h2>Someone<br />fixes it.</h2></section>
        <section className="sd-text sd-text-check">
          <h2>Then it<br />gets checked.</h2>
          <p>The repair photo is compared with yours. If the AI is not sure, a person decides.</p>
          <p className="sd-hint">Drag the pink dot</p>
        </section>
        <section className="sd-text sd-on-dark sd-text-end">
          <h2>Now look again<span className="sd-stop-last">.</span></h2>
          <p>Every report has an owner, a deadline and a page you can follow.</p>
          <div className="sd-actions">
            <Link className="sd-pill sd-big" to={REPORT_PATH}>Report a problem</Link>
            <Link className="sd-underlined" to="/public-map">Open the city map</Link>
          </div>
        </section>

        <div className="sd-finder" aria-hidden="true"><b /><b /><b /><b /></div>
        <div className="sd-flash" aria-hidden="true" />
        <figure className="sd-photo">
          <img src="/story/v2/img/photo.webp" alt="Your photo of the pothole" />
          <figcaption>Your part is done.</figcaption>
        </figure>
        <svg className="sd-ring" viewBox="-150 -80 300 160" aria-hidden="true">
          <ellipse rx="40" ry="17" />
          <ellipse rx="40" ry="17" />
        </svg>
        <div className="sd-ticket" aria-hidden="true">
          <img src="/story/v2/img/photo.webp" alt="" />
          <div>
            <b className="sd-ticket-name">Your report</b>
            <div className="sd-stamps">
              {CHECKS.map(check => (
                <svg key={check.question} className="sd-stamp" viewBox="0 0 24 24">
                  <circle className="sd-stamp-place" cx="12" cy="12" r="10" />
                  <g><circle cx="12" cy="12" r="11" /><path d="M7 12.5l3.4 3.4L17 9" /></g>
                </svg>
              ))}
            </div>
          </div>
        </div>
        <div className="sd-streak" aria-hidden="true" />
        <div className="sd-height" aria-hidden="true" />
        <div className="sd-dot">
          <button
            type="button" className="sd-grab" role="slider" aria-label="Compare before and after"
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={50} tabIndex={-1}
          />
        </div>
      </div>
      <nav className="sd-rail" aria-label="Chapters">
        {CHAPTERS.map(chapter => <button key={chapter.name} type="button"><span>{chapter.name}</span></button>)}
      </nav>
      <div className="sd-loading" aria-hidden="true" />
    </div>
  </div>
));

/** The same story without movement: for small screens and for less motion. */
const StillStory: React.FC<{ onPlay: () => void }> = ({ onPlay }) => {
  const scene = (image: string) => ({ backgroundImage: `url(/story/v2/img/${image}.webp)` });
  return (
    <div className="sd-scenes">
      <section style={scene('sky')}>
        <h1>From up here,<br />everything looks fine.</h1>
        <p>One photo of a street problem becomes a repair with a deadline.</p>
        <button type="button" className="sd-pill sd-big sd-play" onClick={onPlay}>Play the full version</button>
      </section>
      <section className="sd-scene-block" style={scene('block-broken')}>
        <h2>Down here,<br />it doesn’t.</h2>
        <p>So you take one photo.</p>
      </section>
      <section className="sd-scene-dark" style={scene('ground-1')}>
        <h2>The rest happens<br />underneath.</h2>
        <ul>
          {CHECKS.map(check => (
            <li key={check.question}>
              <h3>{check.question}</h3>
              <p><b>{check.answer}</b> {check.detail}</p>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2>Then it gets checked.</h2>
        <p>The repair photo is compared with yours. If the AI is not sure, a person decides.</p>
        <div className="sd-pair">
          <img src="/story/v2/img/block-broken.webp" alt="Before the repair" />
          <img src="/story/v2/img/block-fixed.webp" alt="After the repair" />
        </div>
      </section>
      <section className="sd-scene-dark" style={scene('creek-night')}>
        <h2>Now look again.</h2>
        <p>Every report has an owner, a deadline and a page you can follow.</p>
        <div className="sd-actions">
          <Link className="sd-pill sd-big" to={REPORT_PATH}>Report a problem</Link>
          <Link className="sd-underlined" to="/public-map">Open the city map</Link>
        </div>
      </section>
    </div>
  );
};
