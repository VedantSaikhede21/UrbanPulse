import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import type { WardHealthRow } from '../../lib/uhs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useBreadcrumbs } from '../../hooks/useBreadcrumbs';
import { Breadcrumbs } from '../../components/ui/Breadcrumbs';
import {
  HelpCircle, ChevronDown, ChevronRight, Mail, MessageCircle, ExternalLink,
  FileText, LifeBuoy, AlertTriangle, Map, User, Phone
} from 'lucide-react';

/**
 * FAQ answers describe the flow that actually exists. An earlier version
 * promised OTP login (the app uses Google sign-in), officer contact details
 * that are never rendered, hospital-proximity priority scoring, and an
 * escalation agent that raises alerts — none of which are implemented.
 */
const FAQ_ITEMS = [
  {
    q: 'How do I report a civic issue?',
    a: 'Sign in (with Google, or with an email and password), choose Report an issue, pick a category, describe the problem, add a photo if you have one, and mark the spot on the map. WhatsApp reporting works only where it has been set up for this site.',
  },
  {
    q: 'What types of issues can I report?',
    a: 'Roads and potholes, water leaks, garbage and sanitation, streetlights and electrical faults, and broken signs or other hazards.',
  },
  {
    q: 'How is the priority of my report determined?',
    a: 'Severity is scored automatically and sets a priority from 1 to 3. If the AI is unavailable, simple rules are used and the report says so. Higher priority reports are listed first for officers.',
  },
  {
    q: 'Can I track the status of my report?',
    a: 'Yes. Your dashboard lists every report with its stage and the time left against its target, and Notifications records each change. A report past its target is marked overdue, then escalated.',
  },
  {
    q: 'What is the Urban Health Score (UHS)?',
    a: 'A 0–100 score for each area, worked out from its reports in the last 90 days plus older ones still open: half is the share fixed, half is the share not open past the deadline. Areas with fewer than 5 reports have no score yet.',
  },
  {
    q: 'What happens after I file a report?',
    a: 'It is sorted, checked for duplicates, given a priority and sent to a department and an officer. When the officer marks it fixed, the repair is checked; if the check cannot be done automatically a person reviews it before it counts as verified.',
  },
];

const ISSUES_URL = 'https://github.com/vedantsaikhede21/urbanpulse/issues';
/** Set at build time once somebody actually reads the mailbox. */
const SUPPORT_EMAIL = ((import.meta as any).env.VITE_SUPPORT_EMAIL as string | undefined)?.trim();

export const Support: React.FC = () => {
  useDocumentTitle('Support');
  const breadcrumbs = useBreadcrumbs();
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [areas, setAreas] = useState<WardHealthRow[] | null>(null);
  const { user, role } = useAuth();
  const isStaff = Boolean(user) && role !== 'citizen';

  useEffect(() => {
    apiFetch('/api/analytics/wards')
      .then(res => (res.ok ? res.json() : []))
      .then(setAreas)
      .catch(() => setAreas([]));
  }, []);

  const quickLinks = [
    { label: 'Report an issue', path: role === 'citizen' ? '/citizen/report' : '/auth/citizen-login', icon: AlertTriangle, desc: 'Submit a new civic issue (sign-in required)' },
    { label: 'My dashboard', path: isStaff ? '/auth/post-login' : user ? '/citizen' : '/auth/citizen-login', icon: User, desc: 'Track your reports' },
    { label: 'City incident map', path: '/public-map', icon: Map, desc: 'See what is open across the city' },
    { label: 'Settings', path: '/settings', icon: FileText, desc: 'Manage your account' },
  ];

  const toggleFaq = (index: number) => {
    setOpenIndex(openIndex === index ? null : index);
  };

  return (
    <div className="p-6 max-w-5xl mx-auto min-h-screen space-y-8">
      <Breadcrumbs items={breadcrumbs} />

      {/* Header */}
      <section className="border-b border-border-default pb-6">
        <div className="flex items-center gap-2 text-brand-lime mb-2">
          <LifeBuoy size={18} />
          <h1 className="text-xl font-serif italic font-bold">Help & Support</h1>
        </div>
        <p className="text-text-secondary text-xs max-w-2xl">
          Answers to common questions, how the platform works, and who to contact.
        </p>
      </section>

      {/* FAQ Section */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded bg-brand-soft flex items-center justify-center text-brand-lime">
            <HelpCircle size={18} />
          </div>
          <h2 className="font-serif italic font-bold text-lg">Frequently Asked Questions</h2>
        </div>

        <div className="bg-surface-card border border-border-default rounded-lg divide-y divide-border-default">
          {FAQ_ITEMS.map((item, index) => {
            const isOpen = openIndex === index;
            const buttonId = `faq-button-${index}`;
            const panelId = `faq-panel-${index}`;
            return (
              <div key={index}>
                <button
                  type="button"
                  id={buttonId}
                  onClick={() => toggleFaq(index)}
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  className="w-full flex min-h-[44px] items-center gap-3 px-5 py-4 text-left hover:bg-panel-bg/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime focus-visible:-outline-offset-2"
                >
                  {isOpen ? (
                    <ChevronDown size={14} className="text-brand-lime shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronRight size={14} className="text-gray-500 shrink-0" aria-hidden="true" />
                  )}
                  <span className="text-sm font-medium text-foreground">{item.q}</span>
                </button>
                {isOpen && (
                  <div id={panelId} role="region" aria-labelledby={buttonId} className="px-5 pb-4 pl-12">
                    <p className="text-text-secondary text-xs leading-relaxed">{item.a}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Quick Links */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded bg-brand-soft flex items-center justify-center text-brand-lime">
            <ExternalLink size={18} />
          </div>
          <h2 className="font-serif italic font-bold text-lg">Quick Links</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {quickLinks.map((link) => (
            <Link
              key={link.label}
              to={link.path}
              className="bg-surface-card border border-border-default/60 p-4 rounded hover:border-brand-lime/20 transition-all duration-300 group"
            >
              <div className="w-8 h-8 rounded bg-brand-soft flex items-center justify-center text-brand-lime mb-2 group-hover:bg-brand-lime group-hover:text-background transition-all duration-200">
                <link.icon size={16} />
              </div>
              <h3 className="font-serif italic font-bold text-sm mb-0.5">{link.label}</h3>
              <p className="text-text-secondary text-xs">{link.desc}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* Contact Section */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded bg-brand-soft flex items-center justify-center text-brand-lime">
            <Mail size={18} />
          </div>
          <h2 className="font-serif italic font-bold text-lg">Contact</h2>
        </div>

        <div className="bg-surface-card border border-border-default rounded-lg p-5 space-y-4">
          <div className="rounded border border-status-progress/30 bg-status-progress/10 p-3 flex items-start gap-3">
            <AlertTriangle size={14} className="text-status-progress shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-status-progress text-xs leading-relaxed">
              For an immediate danger (gas leak, collapse, electrical fire) call{' '}
              <a href="tel:112" className="underline">112</a> first. A report here is not an emergency call.
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold mb-1">Your municipal corporation</h3>
            <p className="text-text-secondary text-xs mb-3">
              These are the civic bodies' own helplines. UrbanPulse does not answer them.
            </p>
            {areas === null ? (
              <p className="text-xs text-text-tertiary">Loading…</p>
            ) : areas.length === 0 ? (
              <p className="text-xs text-text-tertiary">Helplines could not be loaded right now.</p>
            ) : (
              <ul className="space-y-2">
                {areas.filter(a => a.civic_body).map(a => (
                  <li key={a.id} className="text-xs text-text-secondary">
                    <span className="font-semibold text-foreground">{a.name}</span>: {a.civic_body}
                    <span className="ml-2 inline-flex items-center gap-2">
                      <Phone size={11} aria-hidden="true" />
                      {a.helplines.map(n => <a key={n} href={`tel:${n}`} className="underline hover:text-brand-lime">{n}</a>)}
                    </span>
                    {a.note && <span className="block text-text-tertiary">{a.note}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-t border-border-default pt-4">
            <h3 className="text-sm font-semibold mb-1">About this website</h3>
            <p className="text-text-secondary text-xs mb-3 leading-relaxed">
              UrbanPulse has no staffed support desk. Report a bug or suggest a change on the
              project's public issue tracker (needs a GitHub account; do not post personal details).
            </p>
            <div className="flex flex-wrap gap-3">
              <a
                href={ISSUES_URL}
                target="_blank"
                rel="noreferrer"
                className="focus-ring inline-flex h-11 items-center gap-2 rounded border border-border-default bg-surface-raised px-4 text-xs font-semibold hover:border-brand-lime/30"
              >
                <MessageCircle size={16} aria-hidden="true" />
                Open the issue tracker
              </a>
              {SUPPORT_EMAIL && (
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=UrbanPulse%20support%20request`}
                  className="focus-ring inline-flex h-11 items-center gap-2 rounded border border-border-default bg-surface-raised px-4 text-xs font-semibold hover:border-brand-lime/30"
                >
                  <Mail size={16} aria-hidden="true" />
                  Email {SUPPORT_EMAIL}
                </a>
              )}
            </div>
          </div>
        </div>
      </section>

    </div>
  );
};
