import React from 'react';
import { Link } from 'react-router-dom';

const LINKS = [
  ['/public-map', 'City map'], ['/about', 'About'], ['/support', 'Support'],
  ['/auth/citizen-login', 'Sign in'], ['/auth/staff-login', 'City staff'],
];

/** The last screen: the same city from the first one, now by the water, and the footer. */
export const Morning: React.FC = () => (
  <>
    <section className="hm-morning">
      <img src="/story/v2/img/creek-day.webp" alt="The city across a creek in the morning, with flamingos in the water" loading="lazy" />
      <div className="hm-head">
        <h2>Something broken on your street?</h2>
        <p>Send a photo and follow your report until it is fixed.</p>
        <div className="sd-actions">
          <Link className="sd-pill sd-big" to="/citizen/report">Report a problem</Link>
          <Link className="sd-underlined" to="/public-map">Open the city map</Link>
        </div>
      </div>
    </section>
    <footer className="hm-footer">
      <span>UrbanPulse</span>
      <nav aria-label="Footer">{LINKS.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}</nav>
    </footer>
  </>
);
