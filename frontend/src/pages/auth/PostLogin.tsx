import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { homeForRole, Loading, ProfileError } from '../../components/layout/RoleGuard';
import { clearReturnTo, clearSessionEnded, peekReturnTo } from '../../lib/auth';
import type { UserRole } from '../../lib/auth';
import { AuthAlert, AuthLayout, AuthLink, TextField } from '../../components/layout/AuthLayout';
import { ResendConfirmation } from './parts';

const AREAS: [string, UserRole[]][] = [
  ['/citizen/processing', ['citizen', 'officer', 'dept_head', 'admin', 'super_admin']],
  ['/citizen', ['citizen']],
  ['/officer', ['officer', 'dept_head', 'admin', 'super_admin']],
  ['/dept', ['dept_head', 'admin', 'super_admin']],
  ['/admin', ['admin', 'super_admin']],
  ['/super-admin', ['super_admin']],
];

function canOpen(role: UserRole, path: string): boolean {
  if (!path.startsWith('/') || path.startsWith('//') || path.startsWith('/auth/')) return false;
  const area = AREAS.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`));
  return area ? area[1].includes(role) : true;
}

export default function PostLogin() {
  useDocumentTitle('Redirecting...');
  const { user, me, role, requestRejected, loading, profileError } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  // A confirmation or Google link that failed comes back with the reason in the URL.
  const [linkError] = useState(() => {
    const params = new URLSearchParams(window.location.hash.slice(1) || window.location.search);
    return params.get('error_description');
  });

  useEffect(() => {
    if (loading) return;
    if (!user) {
      if (!linkError) navigate('/auth/citizen-login', { replace: true });
      return;
    }
    if (!me || !role) return;
    clearSessionEnded();
    const staffNotice = me.officer_status === 'pending' || me.officer_status === 'inactive' || requestRejected;
    if (role === 'citizen' && staffNotice) {
      navigate('/auth/staff-access', { replace: true });
      return;
    }
    const wanted = peekReturnTo();
    navigate(wanted && canOpen(role, wanted) ? wanted : homeForRole(role), { replace: true });
    clearReturnTo();
  }, [user, me, role, requestRejected, loading, linkError, navigate]);

  if (!loading && !user && linkError) {
    return (
      <AuthLayout
        variant="citizen"
        eyebrow="Sign in"
        title="That link didn't work"
        subtitle="It may have expired or been used already."
        footer={<AuthLink to="/auth/citizen-login">Back to sign in</AuthLink>}
      >
        <AuthAlert variant="error" message={linkError} />
        <div className="mt-4">
          <TextField id="relink-email" label="Signing up? Enter your email" type="email" value={email} onChange={setEmail} autoComplete="email" />
          <ResendConfirmation email={email.trim()} />
        </div>
      </AuthLayout>
    );
  }
  if (profileError) return <ProfileError />;
  return <Loading label="Signing you in…" />;
}
