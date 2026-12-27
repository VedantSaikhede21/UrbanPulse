import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { friendlyAuthError, signInWithPassword } from '../../lib/auth';
import { GoogleButton, ResendConfirmation, SessionEndedNotice } from './parts';
import { Button } from '../../components/ui/Button';
import { AuthAlert, AuthLayout, AuthLink, PasswordField, TextField } from '../../components/layout/AuthLayout';

export default function CitizenLogin() {
  useDocumentTitle('Sign in');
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
      title="Sign in to your reports"
      subtitle="Use Google, or the email and password you signed up with."
      switcher
      footer={<>New here? <AuthLink to="/auth/sign-up">Create an account</AuthLink></>}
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
                    loading={loading}
        >
          {loading ? 'Signing in…' : 'Sign in with email'}
        </Button>
      </form>
      <div className="mt-4 text-center">
        <AuthLink to="/auth/forgot-password">Forgot password?</AuthLink>
      </div>

      <p className="mt-8 text-sm text-muted">Your email is used only for your reports. We never share it.</p>
    </AuthLayout>
  );
}
