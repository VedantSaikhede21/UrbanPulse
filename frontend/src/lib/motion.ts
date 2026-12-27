import { type Variants, type Transition } from 'framer-motion';

export const springTransition: Transition = {
  type: 'spring',
  stiffness: 300,
  damping: 30,
  mass: 0.8,
};

export const pageTransition: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: springTransition },
};

/**
 * DESIGN: "Page transitions should skip animation on reduced motion."
 * Cross-fade only — no travel, no spring.
 */
export const reducedPageTransition: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.12 } },
};

export const MOTION_KEY = 'up:story-motion';

/** The visitor's own choice on the home page wins; otherwise follow the computer's setting. */
export function wantsMotion(): boolean {
  const chosen = localStorage.getItem(MOTION_KEY);
  return chosen ? chosen === 'on' : !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
