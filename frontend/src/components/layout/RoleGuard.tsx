import React, { useRef } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Spinner } from '../ui/kit';
import { useAuth } from '../../context/AuthContext';
import { rememberReturnTo, sessionHasEnded } from '../../lib/auth';
import type { UserRole } from '../../lib/auth';

interface Props {
  allow: UserRole[];
  children: React.ReactNode;
}

export const Loading: React.FC<{ label?: string }> = ({ label = 'Loading your pages' }) => <Spinner label={label} />;

/** The server did not say who this is, so no page is chosen for them. */
export const ProfileError: React.FC = () => {
  const { profileError, refreshProfile, signOut } = useAuth();
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-5 py-24 text-center" role="alert">
      <h1 className="text-[2.1rem]">We couldn&apos;t load your account</h1>
      <p className="mb-6 mt-3 text-lg text-muted">{profileError}</p>
      <div className="flex gap-3">
        <button type="button" onClick={refreshProfile} className="btn btn-main">Try again</button>
        <button type="button" onClick={signOut} className="btn">Sign out</button>
      </div>
    </div>
  );
};

/** Sign-in and sign-up pages send signed-in people on to their own area. */
export const GuestOnly: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (user) return <Navigate to="/auth/post-login" replace />;
  if (loading) return <Loading label="Loading…" />;
  return children;
};

export const RoleGuard: React.FC<Props> = ({ allow, children }) => {
  const { user, role, loading, profileError } = useAuth();
  const location = useLocation();
  // Someone who signs out here should not be brought back to this page.
  const wasSignedIn = useRef(false);
  if (user) wasSignedIn.current = true;

  if (loading) return <Loading />;

  if (!user) {
    const target = allow.includes('citizen') ? '/auth/citizen-login' : '/auth/staff-login';
    if (!wasSignedIn.current || sessionHasEnded()) {
      rememberReturnTo(location.pathname + location.search);
    }
    return <Navigate to={target} replace />;
  }

  if (profileError) return <ProfileError />;

  if (!role || !allow.includes(role)) {
    return <Navigate to={homeForRole(role)} replace />;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
};

export function homeForRole(role: UserRole | null): string {
  switch (role) {
    case 'citizen': return '/citizen';
    case 'officer': return '/officer';
    case 'dept_head': return '/dept';
    case 'admin': return '/admin/city-analytics';
    case 'super_admin': return '/super-admin';
    default: return '/';
  }
}
