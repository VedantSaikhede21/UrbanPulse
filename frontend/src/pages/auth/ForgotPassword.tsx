import React, { useState } from 'react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { friendlyAuthError, sendPasswordResetEmail } from '../../lib/auth';
import { Button } from '../../components/ui/Button';
import { AuthAlert, AuthLayout, AuthLink, AuthSuccess, TextField } from '../../components/layout/AuthLayout';

export default function ForgotPassword() {
  useDocumentTitle('Reset your password');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { error } = await sendPasswordResetEmail(email.trim());
    setLoading(false);
    if (error) {
      setError(friendlyAuthError(error));
    } else {
      setSuccess(true);
    }
  }

  return (
    <AuthLayout
      variant="citizen"
      title={success ? 'Check your email' : 'Reset your password'}
      subtitle={
        success
          ? 'If that address has an account, the link is on its way.'
          : 'Enter your account email and we will send a one-time reset link.'
      }
      footer={
        success ? (
          <>
            <AuthLink to="/auth/citizen-login">Back to sign in</AuthLink>
            <br />
            <AuthLink to="/auth/staff-login">Staff sign-in</AuthLink>
          </>
        ) : (
          <>
            Remember your password? <AuthLink to="/auth/staff-login">Staff sign-in</AuthLink>
            <br />
            <AuthLink to="/auth/citizen-login">Resident sign-in</AuthLink>
          </>
        )
      }
    >
      {success ? (
        <AuthSuccess title="Check your inbox">
          <p>
            Check <strong className="text-ink">{email}</strong> for the reset link. It expires in
            60 minutes. After that, ask for a new one.
          </p>
        </AuthSuccess>
      ) : (
        <form onSubmit={handleSubmit}>
          <TextField
            id="reset-email"
            label="Email address"
            type="email"
            value={email}
            onChange={setEmail}
            placeholder="you@example.com"
            autoComplete="email"
            required
          />

          {error && (
            <div className="mb-4">
              <AuthAlert variant="error" message={error} />
            </div>
          )}

          <Button
            id="reset-btn"
            type="submit"
            disabled={loading}
            fullWidth
            variant="primary"
            loading={loading}
          >
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
