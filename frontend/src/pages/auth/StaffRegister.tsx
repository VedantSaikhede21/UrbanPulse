import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';
import { DEPARTMENTS, friendlyAuthError, passwordProblem, PASSWORD_HINT, signUpWithPassword } from '../../lib/auth';
import { Button } from '../../components/ui/Button';
import { AuthAlert, AuthLayout, AuthLink, AuthSuccess, PasswordField, TextField } from '../../components/layout/AuthLayout';
import { Loading, ProfileError } from '../../components/layout/RoleGuard';
import { ResendConfirmation } from './parts';

const FIELD = 'focus-ring w-full bg-surface-raised border border-border-default rounded-lg px-4 py-2.5 text-body text-text-primary';
const LABEL = 'block text-label uppercase tracking-wider text-text-secondary mb-2';

export default function StaffRegister() {
  useDocumentTitle('Staff Registration');
  const navigate = useNavigate();
  const { user, me, loading: authLoading, profileError, refreshProfile } = useAuth();
  const [name, setName] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [department, setDepartment] = useState(DEPARTMENTS[0]);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  // While submitting, the new session is loading; keep the form on screen.
  if (!loading) {
    if (authLoading) return <Loading label="Loading…" />;
    if (profileError) return <ProfileError />;
    if (me && me.role !== 'citizen') return <Navigate to="/auth/post-login" replace />;
    if (me?.officer_status) return <Navigate to="/auth/staff-access" replace />;
  }

  const fullName = name ?? me?.name ?? '';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!fullName.trim()) { setError('Please enter your name.'); return; }
    const request = { name: fullName.trim(), department, reason: reason.trim() || null };

    if (!user) {
      const problem = passwordProblem(password);
      if (problem) { setError(problem); return; }
      setLoading(true);
      // The request travels with the account and is sent at first sign-in.
      const result = await signUpWithPassword(email.trim(), password, { name: request.name, staff_request: request });
      setLoading(false);
      if (result.error) { setError(friendlyAuthError(result.error)); return; }
      if (result.signedIn) navigate('/auth/post-login');
      else setCheckEmail(true);
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch('/api/staff-requests', { method: 'POST', body: JSON.stringify(request) });
      if (!res.ok && res.status !== 409) {
        const body = await res.json().catch(() => null);
        throw new Error(typeof body?.detail === 'string' ? body.detail : 'Your request could not be sent. Please try again.');
      }
      await refreshProfile();
      navigate('/auth/staff-access');
    } catch (err) {
      setError(err instanceof Error ? friendlyAuthError(err.message) : 'Your request could not be sent.');
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      variant="staff"
      eyebrow="Staff Operations"
      title={checkEmail ? 'Check your email' : user ? 'Ask for staff access' : 'Create your staff account'}
      subtitle={
        checkEmail
          ? 'One more step before your request is sent.'
          : 'An administrator reviews every request before you can work on tickets.'
      }
      footer={
        user ? (
          <AuthLink to="/citizen">Back to my reports</AuthLink>
        ) : (
          <>
            Already have an account? <AuthLink to="/auth/staff-login">Staff Login</AuthLink>
            <span className="mx-2 text-text-quaternary" aria-hidden="true">·</span>
            <AuthLink to="/auth/citizen-login">Citizen Portal</AuthLink>
          </>
        )
      }
    >
      {checkEmail ? (
        <>
          <AuthSuccess title="Confirm your email">
            <p>
              We sent a link to <strong className="text-text-primary">{email.trim()}</strong>. Open it and sign in;
              your request is sent for approval at that first sign-in.
            </p>
            <p className="mt-2">
              Already had an account with this address? <AuthLink to="/auth/staff-login">Sign in</AuthLink>, then
              ask for access from this page.
            </p>
          </AuthSuccess>
          <ResendConfirmation email={email.trim()} />
        </>
      ) : (
        <form onSubmit={handleSubmit}>
          {user && <p className="mb-4 text-body-sm text-text-secondary">Signed in as {user.email}.</p>}
          <TextField id="reg-name" label="Full name" value={fullName} onChange={setName} autoComplete="name" required />
          {!user && (
            <>
              <TextField
                id="reg-email"
                label="Work email"
                type="email"
                value={email}
                onChange={setEmail}
                placeholder="officer@municipality.gov.in"
                autoComplete="email"
                required
              />
              <PasswordField
                id="reg-password"
                label="Password"
                value={password}
                onChange={setPassword}
                autoComplete="new-password"
                minLength={8}
                hint={PASSWORD_HINT}
                required
              />
            </>
          )}
          <div className="mb-4">
            <label htmlFor="reg-department" className={LABEL}>Department</label>
            <select id="reg-department" value={department} onChange={e => setDepartment(e.target.value)} className={`${FIELD} min-h-[44px]`}>
              {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div className="mb-4">
            <label htmlFor="reg-reason" className={LABEL}>Your job (optional)</label>
            <textarea
              id="reg-reason"
              value={reason}
              onChange={e => setReason(e.target.value)}
              maxLength={1000}
              rows={2}
              placeholder="For example: field officer, ward 4"
              className={FIELD}
            />
          </div>

          {error && (
            <div className="mb-4">
              <AuthAlert variant="error" message={error} />
            </div>
          )}

          <Button type="submit" fullWidth size="lg" variant="primary" loading={loading}>
            {user ? 'Send request' : 'Create account and request access'}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
