import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { friendlyAuthError, signInWithPassword } from '../../lib/auth';
import { GoogleButton, ResendConfirmation, SessionEndedNotice } from './parts';
import { Button } from '../../components/ui/Button';
import { AuthAlert, AuthLayout, AuthLink, PasswordField, TextField } from '../../components/layout/AuthLayout';
import { CheckCircle2, FileText, MapPin, ShieldCheck } from 'lucide-react';

const CITIZEN_STEPS = [
  { icon: FileText, label: 'Describe the issue', detail: 'Category, description and a photo if you have one' },
  { icon: MapPin, label: 'Pin the exact location', detail: 'Drop a pin or use your phone GPS' },
  { icon: CheckCircle2, label: 'AI triages and assigns it', detail: 'Department, priority and SLA are set automatically' },
];

export default function CitizenLogin() {
  useDocumentTitle('Citizen Login');
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { user, error } = await signInWithPassword(email.trim(), password);
    setLoading(false);
    if (error || !user) {
      setNeedsConfirmation(/not confirmed/i.test(error ?? ''));
      setError(error ? friendlyAuthError(error) : 'Login failed. Please verify your email and password.');
      return;
    }
    navigate('/auth/post-login');
  }

  return (
    <AuthLayout
      variant="citizen"
      eyebrow="Citizen Portal"
      title="Sign in to report and track issues"
      subtitle="Use Google, or sign in with the email and password you registered with."
      footer={
        <>
          Municipal staff?{' '}
          <Link
            to="/auth/staff-login"
            className="text-brand-lime font-medium hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime"
          >
            Staff Login
          </Link>
        </>
      }
    >
      {error && (
        <div className="mb-4">
          <AuthAlert variant="error" message={error} />
          {needsConfirmation && <ResendConfirmation email={email.trim()} />}
        </div>
      )}

      <SessionEndedNotice />
      <GoogleButton onError={setError} />

      <form onSubmit={handleEmailLogin} noValidate={false}>
        <TextField
          id="citizen-email"
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={setEmail}
        />
        <PasswordField
          id="citizen-password"
          label="Password"
          autoComplete="current-password"
          required
          value={password}
          onChange={setPassword}
        />
        <Button
          id="citizen-login-btn"
          type="submit"
          disabled={loading}
          fullWidth
          size="lg"
          variant="secondary"
          loading={loading}
        >
          {loading ? 'Signing in…' : 'Sign in with email'}
        </Button>
      </form>
      <div className="mt-4 flex justify-between gap-3 text-sm">
        <AuthLink to="/auth/sign-up">Create an account</AuthLink>
        <AuthLink to="/auth/forgot-password">Forgot password?</AuthLink>
      </div>

      {/* Onboarding: tell first-time users what happens after sign-in */}
      <div className="mt-6 pt-5 border-t border-border-subtle">
        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-text-quaternary mb-3">
          How it works
        </p>
        <ol className="space-y-3">
          {CITIZEN_STEPS.map((step, i) => (
            <li key={step.label} className="flex items-start gap-3">
              <div className="shrink-0 w-7 h-7 rounded-md bg-brand-soft border border-brand-lime/20 flex items-center justify-center">
                <step.icon size={14} className="text-brand-lime" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-body-sm text-text-primary font-medium leading-tight">
                  <span className="font-mono text-text-quaternary mr-1.5">{String(i + 1).padStart(2, '0')}</span>
                  {step.label}
                </p>
                <p className="text-caption text-text-tertiary mt-0.5">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <p className="mt-5 flex items-start gap-2 text-caption text-text-quaternary">
        <ShieldCheck size={14} className="shrink-0 mt-px" aria-hidden="true" />
        Your email is used only for ticket updates. We never share it with third parties.
      </p>
    </AuthLayout>
  );
}
