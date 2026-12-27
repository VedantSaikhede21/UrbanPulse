import { Link } from 'react-router-dom';

/** The arch with its pink dot, as on the front page. */
export const Logo = ({ to = '/', label = 'UrbanPulse home' }: { to?: string; label?: string }) => (
  <Link to={to} aria-label={label} className="flex w-fit items-center gap-2.5 text-[1.3rem] font-semibold">
    <svg aria-hidden="true" width="32" height="25" viewBox="0 0 34 26">
      <path d="M3 23A15 15 0 0 1 31 23" fill="none" stroke="currentColor" strokeWidth="3" />
      <circle cx="17" cy="7.5" r="5" fill="#F2709C" />
    </svg>
    UrbanPulse
  </Link>
);
