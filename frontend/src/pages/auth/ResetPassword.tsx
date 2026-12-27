import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { friendlyAuthError, passwordProblem, PASSWORD_HINT } from '../../lib/auth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useToast } from '../../components/ui/Toast';
import { Button } from '../../components/ui/Button';
import { AuthAlert, AuthLayout, AuthLink, PasswordField } from '../../components/layout/AuthLayout';

export default function ResetPassword() {
  useDocumentTitle('New password');
  const navigate = useNavigate();
  const { toast } = useToast();
  const [checking, setChecking] = useState(true);
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let mounted = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY' || session) {
        setReady(true);
        setError(null);
        setChecking(false);
      }
    });

    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!mounted) return;
      if (sessionError) {
        setError('This password reset link is invalid or has expired.');
      } else if (data.session) {
        setReady(true);
      } else {
        setError('This password reset link is invalid or has expired.');
      }
      setChecking(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (updateError) {
      setError(friendlyAuthError(updateError.message));
      return;
    }

    toast({ type: 'success', title: 'Password updated', message: 'Your new password is saved.' });
    navigate('/auth/post-login', { replace: true });
  }

  const expired = !checking && !ready;

  return (
    <AuthLayout
      variant="citizen"
      title={expired ? 'This link has expired' : 'Create a new password'}
      subtitle={
        expired
          ? 'A reset link works once, for a short time.'
          : 'Pick something you have not used on another service.'
      }
      footer={
        <AuthLink to={expired ? '/auth/forgot-password' : '/auth/citizen-login'}>
          {expired ? 'Ask for a new link' : 'Back to sign in'}
        </AuthLink>
      }
    >
      {checking ? (
        <div role="status" aria-label="Checking your reset link" className="skeleton h-40" />
      ) : expired ? (
        <AuthAlert variant="error" message={error ?? 'Ask for a new link below.'} />
      ) : (
        <form onSubmit={handleSubmit}>
          <PasswordField
            id="new-password"
            label="New password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            minLength={8}
            hint={PASSWORD_HINT}
            required
          />
          <PasswordField
            id="confirm-password"
            label="Confirm password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            autoComplete="new-password"
            minLength={8}
            required
          />

          {error && (
            <div className="mb-4">
              <AuthAlert variant="error" message={error} />
            </div>
          )}

          <Button type="submit" disabled={loading} fullWidth variant="primary" loading={loading}>
            Update password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
