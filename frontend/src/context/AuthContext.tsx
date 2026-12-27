import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { User, Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { apiFetch, forgetAnswers } from '../lib/api';
import { clearReturnTo, markSessionEnded } from '../lib/auth';
import type { Me, UserRole } from '../lib/auth';

interface Profile {
  me: Me;
  /** Set when this person asked for staff access and was turned down. */
  requestRejected: boolean;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  me: Me | null;
  role: UserRole | null;
  requestRejected: boolean;
  loading: boolean;
  /** Set when the server could not tell us who this is; `role` is then null. */
  profileError: string | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  session: null,
  me: null,
  role: null,
  requestRejected: false,
  loading: true,
  profileError: null,
  refreshProfile: async () => {},
  signOut: async () => {},
});

const UNREACHABLE =
  "We can't reach UrbanPulse right now, so we don't know which pages are yours. Check your connection and try again.";

async function getJson<T>(path: string, options?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await apiFetch(path, options);
  } catch {
    throw new Error(UNREACHABLE);
  }
  if (res.status === 401) throw new Error('Your sign-in could not be verified. Sign out and sign in again.');
  if (!res.ok) throw new Error(UNREACHABLE);
  return res.json();
}

const PROFILE_KEY = 'urbanpulse.profile';

/**
 * Who this was a moment ago, so a reload opens the page without waiting for
 * the server. It only picks which pages to show; the server checks each request.
 */
function savedProfile(userId: string): Profile | null {
  try {
    const saved: Profile | null = JSON.parse(sessionStorage.getItem(PROFILE_KEY) ?? 'null');
    return saved?.me.id === userId ? saved : null;
  } catch {
    return null;
  }
}

function saveProfile(profile: Profile | null) {
  try {
    // Someone waiting for staff access may be let in at any time, so always ask.
    if (profile && profile.me.officer_status !== 'pending') sessionStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    else sessionStorage.removeItem(PROFILE_KEY);
  } catch {
    // Without storage the next reload just waits for the server.
  }
}

async function loadFromServer(user: User): Promise<Profile> {
  let me = await getJson<Me>('/api/me');
  let requestRejected = false;
  // A staff sign-up that had to confirm its email had no session to send the
  // request with, so it is sent here, at the first sign-in.
  const wanted = user.user_metadata?.staff_request;
  if (wanted && me.role === 'citizen' && me.officer_status === null) {
    const latest = await getJson<{ status: string } | null>('/api/staff-requests/mine');
    if (!latest) {
      const res = await apiFetch('/api/staff-requests', { method: 'POST', body: JSON.stringify(wanted) });
      // 409: another tab sent it. 422: unusable details; they can use the form.
      if (!res.ok && res.status !== 409 && res.status !== 422) throw new Error(UNREACHABLE);
      me = await getJson<Me>('/api/me');
    } else {
      requestRejected = latest.status === 'rejected';
    }
  }
  return { me, requestRejected };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const userRef = useRef<User | null>(null);
  const leaving = useRef(false);

  useEffect(() => {
    const apply = (next: Session | null) => {
      userRef.current = next?.user ?? null;
      setSession(next);
      setReady(true);
    };
    supabase.auth.getSession()
      .then(({ data }) => apply(data.session))
      .catch(() => apply(null));

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'SIGNED_OUT' && userRef.current && !leaving.current) markSessionEnded();
      apply(next);
    });

    return () => subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;

  const refreshProfile = useCallback(async () => {
    const user = userRef.current;
    if (!user) return;
    setProfileError(null);
    try {
      const loaded = await loadFromServer(user);
      if (userRef.current?.id === user.id) {
        setProfile(loaded);
        saveProfile(loaded);
      }
    } catch (error) {
      if (userRef.current?.id === user.id) setProfileError(error instanceof Error ? error.message : UNREACHABLE);
    }
  }, []);

  useEffect(() => {
    forgetAnswers();
    setProfile(userId ? savedProfile(userId) : null);
    setProfileError(null);
    if (userId) refreshProfile();
    else if (ready) saveProfile(null);
  }, [userId, ready, refreshProfile]);

  const handleSignOut = async () => {
    leaving.current = true;
    try {
      const { error } = await supabase.auth.signOut();
      // Signing out of this browser must work even when the server is down.
      if (error) await supabase.auth.signOut({ scope: 'local' });
      clearReturnTo();
    } finally {
      leaving.current = false;
    }
  };

  const current = profile && profile.me.id === userId ? profile : null;

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        session,
        me: current?.me ?? null,
        role: current?.me.role ?? null,
        requestRejected: current?.requestRejected ?? false,
        loading: !ready || (!!userId && !current && !profileError),
        profileError: userId && !current ? profileError : null,
        refreshProfile,
        signOut: handleSignOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
