import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { friendlyAuthError, signInWithPassword } from '../../lib/auth';
import { ResendConfirmation, SessionEndedNotice } from './parts';
import { Button } from '../../components/ui/Button';
import { AuthAlert, AuthLayout, AuthLink, PasswordField, TextField } from '../../components/layout/AuthLayout';

export default function StaffLogin() {
  useDocumentTitle('Staff sign-in');
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remember, setRemember] = useState(true);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { user, error } = await signInWithPassword(email.trim(), password, remember);

    if (error || !user) {
      setNeedsConfirmation(/not confirmed/i.test(error ?? ''));
      setError(error ? friendlyAuthError(error) : 'Login failed. Please verify credentials.');
      setLoading(false);
      return;
    }
    setLoading(false);
    navigate('/auth/post-login');
  }

  return (
    <AuthLayout
      variant="staff"
      title="Sign in to your work"
      subtitle="Officers, department heads and administrators all start here."
      switcher
      footer={
        <>
          New to the team? <AuthLink to="/auth/staff-register">Ask for access</AuthLink>
        </>
      }
    >
      <SessionEndedNotice />
      <form onSubmit={handleLogin} noValidate={false}>
        <TextField
          id="staff-email"
          label="Work email address"
          type="email"
          value={email}
          onChange={setEmail}
          placeholder="officer@municipality.gov.in"
          autoComplete="email"
          required
        />

        <PasswordField
          id="staff-password"
          label="Password"
          value={password}
          onChange={setPassword}
          placeholder="••••••••"
          required
        />

        <div className="flex items-center justify-between gap-3 mb-5">
          <label className="flex items-center cursor-pointer select-none gap-2.5">
            <input
              type="checkbox"
              name="remember"
              checked={remember}
              onChange={e => setRemember(e.target.checked)}
              className="h-5 w-5"
            />
            Keep me signed in
          </label>
          <AuthLink to="/auth/forgot-password">Forgot password?</AuthLink>
        </div>

        {error && (
          <div className="mb-4">
            <AuthAlert variant="error" message={error} />
            {needsConfirmation && <ResendConfirmation email={email.trim()} />}
          </div>
        )}

        <Button
          id="staff-login-btn"
          type="submit"
          disabled={loading}
          fullWidth
          variant="primary"
          loading={loading}
        >
          Sign in
        </Button>
      </form>
    </AuthLayout>
  );
}
