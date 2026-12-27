import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { friendlyAuthError, passwordProblem, PASSWORD_HINT, signUpWithPassword } from '../../lib/auth';
import { Button } from '../../components/ui/Button';
import { AuthAlert, AuthLayout, AuthLink, AuthSuccess, PasswordField, TextField } from '../../components/layout/AuthLayout';
import { GoogleButton, ResendConfirmation } from './parts';

export default function SignUp() {
  useDocumentTitle('Create account');
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!name.trim()) { setError('Please enter your name.'); return; }
    const problem = passwordProblem(password);
    if (problem) { setError(problem); return; }
    setLoading(true);
    const result = await signUpWithPassword(email.trim(), password, { name: name.trim() });
    setLoading(false);
    if (result.error) { setError(friendlyAuthError(result.error)); return; }
    if (result.signedIn) navigate('/auth/post-login');
    else setCheckEmail(true);
  }

  return (
    <AuthLayout
      variant="citizen"
      eyebrow="Citizen Portal"
      title={checkEmail ? 'Check your email' : 'Create your account'}
      subtitle={checkEmail ? 'One more step before you can sign in.' : 'Report street problems and follow them until they are fixed.'}
      footer={<>Already have an account? <AuthLink to="/auth/citizen-login">Sign in</AuthLink></>}
    >
      {checkEmail ? (
        <>
          <AuthSuccess title="Confirm your email">
            <p>
              We sent a link to <strong className="text-text-primary">{email.trim()}</strong>. Open it to finish
              creating your account.
            </p>
            <p className="mt-2">
              Nothing arriving? Check your spam folder. If you already have an account,{' '}
              <AuthLink to="/auth/forgot-password">reset your password</AuthLink>.
            </p>
          </AuthSuccess>
          <ResendConfirmation email={email.trim()} />
        </>
      ) : (
        <>
          <GoogleButton onError={setError} />
          <form onSubmit={handleSubmit}>
            <TextField id="signup-name" label="Your name" value={name} onChange={setName} autoComplete="name" required />
            <TextField id="signup-email" label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" required />
            <PasswordField
              id="signup-password"
              label="Password"
              value={password}
              onChange={setPassword}
              autoComplete="new-password"
              minLength={8}
              hint={PASSWORD_HINT}
              required
            />
            {error && (
              <div className="mb-4">
                <AuthAlert variant="error" message={error} />
              </div>
            )}
            <Button type="submit" fullWidth size="lg" variant="secondary" loading={loading}>
              Create account
            </Button>
          </form>
        </>
      )}
    </AuthLayout>
  );
}
