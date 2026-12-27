import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation, useNavigationType, type Location } from 'react-router-dom';
import { wantsMotion } from '../lib/motion';
import './pageChange.css';

/** Longest time the old page may stay still while the next one downloads. */
const MAX_WAIT_MS = 700;
const OPEN_MS = 720;
/** People work in these pages all day, so they change without a show. */
const WORK_PAGES = /^\/(officer|dept|admin|super-admin)(\/|$)/;

type Transition = { ready: Promise<void>; finished: Promise<void> };
type WithTransitions = Document & { startViewTransition?: (update: () => Promise<void>) => Transition };

/** Where the last press was; the next page opens from there. */
let press = { x: 0, y: 0, at: -Infinity };
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', e => { press = { x: e.clientX, y: e.clientY, at: performance.now() }; }, { capture: true, passive: true });
}

function origin() {
  if (performance.now() - press.at < 1500) return press;
  // Opened from the keyboard: start at the link that has the focus.
  const box = document.activeElement?.closest('a, button')?.getBoundingClientRect();
  return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

/** Resolves when the page's code has arrived. Timers, because frames stop while the browser holds the old picture. */
async function pageArrived() {
  const until = performance.now() + MAX_WAIT_MS;
  while (document.querySelector('[data-page-loading]') && performance.now() < until) await new Promise(r => setTimeout(r, 30));
}

/**
 * The address to show. It follows the real one, but holds the old page until
 * the browser has a picture of it, so the next page can open out of the click.
 * Browsers without view transitions simply switch.
 */
export function usePageChange(): { shown: Location; opens: boolean } {
  const live = useLocation();
  const how = useNavigationType();
  const [state, setState] = useState({ shown: live, opens: false });
  const current = useRef(live);

  useLayoutEffect(() => {
    const from = current.current;
    if (from === live) return;
    current.current = live;
    const doc = document as WithTransitions;
    const quiet = from.pathname === live.pathname || how === 'REPLACE' || !doc.startViewTransition || !wantsMotion()
      || (WORK_PAGES.test(from.pathname) && WORK_PAGES.test(live.pathname));
    if (quiet) {
      setState({ shown: live, opens: false });
      return;
    }

    const html = document.documentElement;
    const { x, y } = origin();
    const far = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    html.style.setProperty('--page-x', `${x}px`);
    html.style.setProperty('--page-y', `${y}px`);
    const change = doc.startViewTransition!(async () => {
      // A redirect may have moved on already.
      if (current.current === live) flushSync(() => setState({ shown: live, opens: true }));
      await pageArrived();
    });
    change.ready
      .then(() => html.animate({ '--page-r': ['0px', `${far}px`] } as PropertyIndexedKeyframes, { duration: OPEN_MS, easing: 'cubic-bezier(0.6, 0, 0.2, 1)', fill: 'forwards' }))
      .then(async animation => { await change.finished; animation.cancel(); })
      .catch(() => { /* skipped by a newer change; the page itself is already right */ });
  }, [live, how]);

  return state;
}
