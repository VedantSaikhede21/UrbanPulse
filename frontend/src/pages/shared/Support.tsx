import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Page, Section } from '../../components/ui/kit';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiFetch, lastAnswer } from '../../lib/api';
import type { WardHealthRow } from '../../lib/uhs';

/** The answers describe only what the app really does. */
const QUESTIONS = [
  ['How do I report a problem?', 'Sign in with Google, or with an email and password. Choose Report a problem, add a photo if you have one, say what is wrong and mark the spot on the map. Reporting by WhatsApp works only where it has been set up for this site.'],
  ['What can I report?', 'Roads and potholes, water leaks, garbage and sanitation, streetlights and electrical faults, and broken signs or other hazards.'],
  ['What happens after I send it?', 'It is sorted, compared with earlier reports, given a priority and sent to a department and an officer. When the officer marks it fixed, the repair is checked. If that cannot be done automatically, a person looks at it before it counts as checked.'],
  ['Who decides how urgent it is?', 'The severity is scored automatically and sets a priority from 1 to 3. If the AI is not available, simple rules are used and the report says so. Officers see the most urgent reports first.'],
  ['Can I follow my report?', 'Yes. My reports lists each one with its stage and the time left, and Updates records every change. A report past its deadline is marked late and then raised with the department.'],
  ['What is the score of an area?', 'A number from 0 to 100, worked out from the reports of the last 90 days plus older ones still open. Half is the share that is fixed, half is the share not open past the deadline. Areas with fewer than 5 reports have no score yet.'],
];

const ISSUES_URL = 'https://github.com/vedantsaikhede21/urbanpulse/issues';
/** Set at build time once somebody actually reads the mailbox. */
const SUPPORT_EMAIL = ((import.meta as any).env.VITE_SUPPORT_EMAIL as string | undefined)?.trim();

export const Support: React.FC = () => {
  useDocumentTitle('Support', 'Answers about reporting a street problem in Navi Mumbai, and the helplines of the people who run your area.');
  const [areas, setAreas] = useState<WardHealthRow[] | null>(() => lastAnswer('/api/analytics/wards') ?? null);
  const { user, role } = useAuth();
  const isStaff = Boolean(user) && role !== 'citizen';

  useEffect(() => {
    apiFetch('/api/analytics/wards')
      .then(res => (res.ok ? res.json() : []))
      .then(setAreas)
      .catch(() => setAreas([]));
  }, []);

  return (
    <Page
      title="How can we help?"
      lead="Short answers first. Below them, the people who run your area and how to reach them."
      actions={(
        <>
          {!isStaff && <Link to={role === 'citizen' ? '/citizen/report' : '/auth/citizen-login'} className="btn">Report a problem</Link>}
          <Link to={isStaff ? '/auth/post-login' : user ? '/citizen' : '/auth/citizen-login'} className="btn">{isStaff ? 'My first page' : 'My reports'}</Link>
          <Link to="/public-map" className="btn">City map</Link>
          <Link to="/settings" className="btn">Settings</Link>
        </>
      )}
    >
      <p className="rounded-xl bg-pink/25 px-5 py-4 text-lg">
        <strong>In danger right now?</strong> For a gas leak, a collapse or an electrical fire call{' '}
        <a href="tel:112" className="link font-semibold !decoration-ink">112</a> first. A report here is not an emergency call.
      </p>

      <div className="grid gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Section title="Questions people ask">
          <div className="border-t-[1.5px] border-sage">
            {QUESTIONS.map(([question, answer]) => (
              <details key={question} className="group border-b border-line">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                  {question}
                  <Plus size={20} aria-hidden="true" className="shrink-0 transition-transform group-open:rotate-45" />
                </summary>
                <p className="max-w-[62ch] pb-5 text-muted">{answer}</p>
              </details>
            ))}
          </div>
        </Section>

        <div className="space-y-14">
          <Section title="Who runs your area" note="These are the helplines of the city bodies. UrbanPulse does not answer them.">
            {areas === null ? <SkeletonRows rows={5} className="h-12" />
              : areas.length === 0 ? <p className="text-muted">The helplines could not be loaded right now.</p>
              : (
                <ul className="border-t-[1.5px] border-sage">
                  {areas.filter(a => a.civic_body).map(a => (
                    <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-6 border-b border-line py-3">
                      <span><strong>{a.name}</strong><span className="block text-sm text-muted">{a.civic_body}</span></span>
                      <span className="flex gap-3 tnum">{a.helplines.map(n => <a key={n} href={`tel:${n}`} className="link">{n}</a>)}</span>
                      {a.note && <span className="w-full text-sm text-muted">{a.note}</span>}
                    </li>
                  ))}
                </ul>
              )}
          </Section>

          <Section title="Something wrong with this website?" note="There is no staffed help desk. Report a bug or an idea on the project's public list. You need a GitHub account, and please do not post personal details.">
            <div className="flex flex-wrap gap-3">
              <a href={ISSUES_URL} target="_blank" rel="noreferrer" className="btn">Open the list</a>
              {SUPPORT_EMAIL && <a href={`mailto:${SUPPORT_EMAIL}?subject=UrbanPulse%20support%20request`} className="btn">Email {SUPPORT_EMAIL}</a>}
            </div>
          </Section>
        </div>
      </div>
    </Page>
  );
};
