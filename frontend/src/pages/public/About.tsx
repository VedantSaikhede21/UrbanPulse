import React from 'react';
import { Link } from 'react-router-dom';
import { Page, Section } from '../../components/ui/kit';
import { useAuth } from '../../context/AuthContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

/** Every line below states only what the running system does. */
const WAY = [
  ['You report', 'On the website or by WhatsApp, with a photo, a place and a few words. Voice notes work too.'],
  ['It is read', 'Gemini 2.5 Flash reads the words and looks at the photo. If the AI is not available, simple rules take over and the report says so.'],
  ['It is compared', 'Reports of the same kind within 100 metres are joined. Accounts that send an unusual number of reports are flagged.'],
  ['It is weighed', 'It gets a severity, a priority and the deadline for its kind of problem.'],
  ['It is sent', 'To the right department, and there to the officer with the least open work.'],
  ['It is fixed and checked', 'The officer adds a photo of the repair. It is compared with yours. If that is unsure, a person decides. Nothing counts as checked by default.'],
];

const FEATURES = [
  ['A deadline on every report', 'Each kind of problem has its own. The queue shows the time left and marks what has run over.'],
  ['Late reports move up', 'When a deadline passes, the report is raised with the department without anyone asking.'],
  ['A score for each area', 'From 0 to 100, from real reports: how many are fixed and how many are late. Below 5 reports there is no score.'],
  ['One public map', 'Anyone can see what is open, without an account.'],
  ['Numbers for the city', 'Department heads and city administrators see trends, a heat map, the load of each officer and where work gets stuck.'],
  ['A reason for everything', 'Each automatic decision is recorded. A department head can answer why a report was urgent and who picked it up.'],
];

const BUILT_WITH = [
  ['Server', 'FastAPI'],
  ['Agents', 'LangGraph'],
  ['AI model', 'Gemini 2.5 Flash'],
  ['Website', 'React and Tailwind CSS'],
  ['Database', 'PostgreSQL with PostGIS'],
  ['Maps', 'Leaflet'],
];

export const About: React.FC = () => {
  useDocumentTitle('How it works', 'How one photo of a street problem becomes a checked repair: read, compared, weighed, sent to the right department and fixed by a deadline.');
  const { user } = useAuth();
  return (
    <Page
      title="A complaint box hides the work. This shows it."
      lead="UrbanPulse takes a street problem from a photo to a checked repair, and writes down every decision on the way. It is built for city councils in India."
    >
      <figure className="grid overflow-hidden rounded-2xl md:grid-cols-2">
        {[['block-broken', 'A street with a pothole full of water', 'Reported'], ['block-fixed', 'The same street with a fresh, dry surface', 'Fixed and checked']].map(([file, alt, label]) => (
          <div key={file} className="relative">
            <img src={`/story/v2/img/${file}-1280.webp`} alt={alt} width={1280} height={800} className="h-full max-h-[420px] w-full object-cover" />
            <figcaption className="absolute bottom-4 left-4 rounded-full bg-ink px-4 py-1.5 font-semibold text-paper">{label}</figcaption>
          </div>
        ))}
      </figure>

      <Section title="The way of one report">
        <ol className="grid gap-x-12 md:grid-cols-2 lg:grid-cols-3">
          {WAY.map(([title, text], i) => (
            <li key={title} className="border-t-[1.5px] border-sage pb-9 pt-5">
              <h3 className="flex items-baseline gap-3 text-xl font-semibold"><span aria-hidden="true" className="font-display text-3xl font-normal text-forest">{i + 1}</span>{title}</h3>
              <p className="mt-2 text-muted">{text}</p>
            </li>
          ))}
        </ol>
        <Link to="/trace" className="btn">Watch the agents on a real report</Link>
      </Section>

      <Section title="What it does for the city">
        <dl className="border-t-[1.5px] border-sage">
          {FEATURES.map(([title, text]) => (
            <div key={title} className="grid gap-x-12 gap-y-1 border-b border-line py-5 md:grid-cols-[320px_1fr]">
              <dt className="text-lg font-semibold">{title}</dt>
              <dd className="max-w-[62ch] text-muted">{text}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="What it is built with">
        <dl className="grid grid-cols-2 gap-x-12 md:grid-cols-3">
          {BUILT_WITH.map(([label, value]) => (
            <div key={label} className="border-t border-line py-3"><dt className="text-sm text-muted">{label}</dt><dd className="text-lg font-semibold">{value}</dd></div>
          ))}
        </dl>
      </Section>

      <section className="on-forest flex flex-wrap items-center justify-between gap-6 rounded-2xl bg-forest px-8 py-10 text-paper">
        <div>
          <h2 className="text-[2.1rem]">See what is open right now</h2>
          <p className="mt-2 text-mist">The map is live, and you do not need an account.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link to="/public-map" className="btn btn-main">Open the city map</Link>
          {!user && <Link to="/auth/citizen-login" className="btn border-paper/40 text-paper hover:border-paper">Sign in to report</Link>}
        </div>
      </section>
    </Page>
  );
};
