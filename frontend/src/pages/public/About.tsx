import React from 'react';
import { Link } from 'react-router-dom';
import { Page, Section } from '../../components/ui/kit';
import { useAuth } from '../../context/AuthContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

/** Every line below states only what the running system does. */
const WAY = [
  ['You report', 'Add a photo, mark the place and write a few words, or record a voice note.'],
  ['AI reads it', 'Gemini reads the words and looks at the photo. If it is not available, fixed rules sort the report instead, and the report says so.'],
  ['Duplicates are joined', 'Reports of the same kind within 100 metres are linked. Accounts that send an unusual number of reports are flagged.'],
  ['It gets a deadline', 'The severity sets its priority, and the type of problem sets the deadline.'],
  ['An officer gets it', 'It goes to the right department, to the officer with the fewest open reports.'],
  ['The repair is checked', 'The officer adds a photo of the repair, which is compared with yours. If the AI is not sure, a supervisor decides.'],
];

const FEATURES = [
  ['A deadline on every report', 'Each kind of problem has its own. Officers see the time left, and late reports are marked.'],
  ['Late reports move up', 'When a deadline passes, the report is raised with the department automatically.'],
  ['A score for each area', 'From 0 to 100, from real reports: how many are fixed and how many are late. Below 5 reports there is no score.'],
  ['One public map', 'Anyone can see what is open, without an account.'],
  ['Analytics for staff', 'Department heads and city administrators see trends, a heat map, the load of each officer and where work gets stuck.'],
  ['A log of every decision', 'A department head can look up why a report was marked urgent and who picked it up.'],
];

const BUILT_WITH = [
  ['Server', 'FastAPI'],
  ['Agents', 'LangGraph'],
  ['AI model', 'Google Gemini'],
  ['Website', 'React and Tailwind CSS'],
  ['Database', 'PostgreSQL with PostGIS'],
  ['Maps', 'MapLibre and Leaflet'],
];

export const About: React.FC = () => {
  useDocumentTitle('How it works', 'How one photo of a street problem becomes a checked repair: sorted by AI, sent to the right department and fixed by a deadline.');
  const { user } = useAuth();
  return (
    <Page
      title="How UrbanPulse works"
      lead="You send a photo of a street problem. UrbanPulse sorts it, sends it to the right department and keeps track of it until the repair is checked."
    >
      <figure className="grid overflow-hidden rounded-2xl md:grid-cols-2">
        {[['block-broken', 'A street with a pothole full of water', 'Reported'], ['block-fixed', 'The same street with a fresh, dry surface', 'Fixed and checked']].map(([file, alt, label]) => (
          <div key={file} className="relative">
            <img src={`/story/v2/img/${file}-1280.webp`} alt={alt} width={1280} height={800} className="h-full max-h-[420px] w-full object-cover" />
            <figcaption className="absolute bottom-4 left-4 rounded-full bg-ink px-4 py-1.5 font-semibold text-paper">{label}</figcaption>
          </div>
        ))}
      </figure>

      <Section title="From photo to repair">
        <ol className="grid gap-x-12 md:grid-cols-2 lg:grid-cols-3">
          {WAY.map(([title, text], i) => (
            <li key={title} className="border-t-[1.5px] border-sage pb-9 pt-5">
              <h3 className="flex items-baseline gap-3 text-xl font-semibold"><span aria-hidden="true" className="font-display text-3xl font-normal text-forest">{i + 1}</span>{title}</h3>
              <p className="mt-2 text-muted">{text}</p>
            </li>
          ))}
        </ol>
        <Link to="/trace" className="btn">See the AI agents step by step</Link>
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

      <Section title="Built with">
        <dl className="grid grid-cols-2 gap-x-12 md:grid-cols-3">
          {BUILT_WITH.map(([label, value]) => (
            <div key={label} className="border-t border-line py-3"><dt className="text-sm text-muted">{label}</dt><dd className="text-lg font-semibold">{value}</dd></div>
          ))}
        </dl>
      </Section>

      <section className="on-forest flex flex-wrap items-center justify-between gap-6 rounded-2xl bg-forest px-8 py-10 text-paper">
        <div>
          <h2 className="text-[2.1rem]">See what is open today</h2>
          <p className="mt-2 text-mist">The map is open to everyone. You do not need an account.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link to="/public-map" className="btn btn-main">Open the city map</Link>
          {!user && <Link to="/auth/citizen-login" className="btn border-paper/40 text-paper hover:border-paper">Sign in to report</Link>}
        </div>
      </section>
    </Page>
  );
};
