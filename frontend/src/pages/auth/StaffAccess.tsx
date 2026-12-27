import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Clock } from 'lucide-react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/Button';
import { AuthLayout, AuthLink } from '../../components/layout/AuthLayout';
import { Loading, ProfileError } from '../../components/layout/RoleGuard';

/** Where someone waits for staff access, or learns why they don't have it. */
export default function StaffAccess() {
  useDocumentTitle('Staff access');
  const navigate = useNavigate();
  const { user, me, requestRejected, loading, profileError, refreshProfile, signOut } = useAuth();
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState(false);
  const pending = me?.officer_status === 'pending';

  // Coming back to the tab is a natural moment to look for the approval.
  useEffect(() => {
    if (!pending) return;
    const onVisible = () => { if (document.visibilityState === 'visible') refreshProfile(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [pending, refreshProfile]);

  if (loading) return <Loading />;
  if (!user) return <Navigate to="/auth/staff-login" replace />;
  if (profileError) return <ProfileError />;
  if (!me) return <Loading />;
  if (me.role !== 'citizen') return <Navigate to="/auth/post-login" replace />;
  const inactive = me.officer_status === 'inactive';
  if (!pending && !inactive && !requestRejected) return <Navigate to="/auth/staff-register" replace />;

  async function check() {
    setChecking(true);
    await refreshProfile();
    setChecking(false);
    setChecked(true);
  }

  async function leave() {
    await signOut();
    navigate('/auth/staff-login', { replace: true });
  }

  const title = pending ? 'Waiting for approval' : inactive ? 'Staff access is switched off' : 'Request not approved';

  return (
    <AuthLayout
      variant="staff"
      eyebrow="Staff Operations"
      title={title}
      subtitle={`Signed in as ${user.email}`}
      footer={<AuthLink to="/citizen">Use UrbanPulse as a resident</AuthLink>}
    >
      <div className="text-center">
        <Clock size={28} className="mx-auto mb-3 text-brand-lime" aria-hidden="true" />
        <p className="text-body-sm text-text-secondary">
          {pending && `Your request to join the ${me.department} department has been sent. An administrator has to approve it.`}
          {inactive && 'An administrator has deactivated this staff account. Ask them to switch it back on.'}
          {!pending && !inactive && 'An administrator did not approve your request. You can send a new one.'}
        </p>
        {pending && checked && !checking && (
          <p className="mt-3 text-caption text-text-tertiary" role="status">Still waiting.</p>
        )}
        <div className="mt-5 space-y-3">
          {pending || inactive ? (
            <Button onClick={check} loading={checking} fullWidth variant="primary">Check again</Button>
          ) : (
            <Button onClick={() => navigate('/auth/staff-register')} fullWidth variant="primary">Send a new request</Button>
          )}
          <Button onClick={leave} fullWidth variant="secondary">Sign out</Button>
        </div>
      </div>
    </AuthLayout>
  );
}
