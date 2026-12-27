import { supabase, setRememberSession } from './supabase';
import type { User } from '@supabase/supabase-js';

export type UserRole = 'citizen' | 'officer' | 'dept_head' | 'admin' | 'super_admin';

/** GET /api/me. The server decides the role; login metadata is user-editable. */
export interface Me {
  id: string;
  role: UserRole;
  email: string | null;
  phone: string | null;
  name: string | null;
  department: string | null;
  officer_status: 'active' | 'pending' | 'inactive' | null;
}

export const DEPARTMENTS = ['Roads', 'Water', 'Sanitation', 'Electrical'];

export const PASSWORD_HINT = 'At least 8 characters, with at least one letter and one number.';

export function passwordProblem(password: string): string | null {
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) return PASSWORD_HINT;
  return null;
}

const postLoginUrl = () => `${window.location.origin}/auth/post-login`;

export function friendlyAuthError(message: string): string {
  if (/invalid login credentials/i.test(message)) {
    return "That email and password don't match. Try again, or reset your password.";
  }
  if (/email not confirmed/i.test(message)) {
    return 'Please confirm your email first. We can send you the link again.';
  }
  if (/failed to fetch|network/i.test(message)) {
    return "We couldn't reach the sign-in service. Check your connection and try again.";
  }
  return message;
}

// Sign in with Google (citizen login)
export async function signInWithGoogle(): Promise<{ error: string | null }> {
  setRememberSession(true);
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: postLoginUrl()
    }
  });
  return { error: error?.message ?? null };
}

export async function signInWithPassword(
  email: string,
  password: string,
  remember = true,
): Promise<{ user: User | null; error: string | null }> {
  setRememberSession(remember);
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  return { user: data.user ?? null, error: error?.message ?? null };
}

/** `signedIn` is false when the account still has to confirm its email. */
export async function signUpWithPassword(
  email: string,
  password: string,
  metadata: Record<string, unknown>,
): Promise<{ signedIn: boolean; error: string | null }> {
  setRememberSession(true);
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: metadata, emailRedirectTo: postLoginUrl() },
  });
  return { signedIn: !!data.session, error: error?.message ?? null };
}

export async function resendConfirmation(email: string): Promise<{ error: string | null }> {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: postLoginUrl() },
  });
  return { error: error?.message ?? null };
}

// Password reset
export async function sendPasswordResetEmail(email: string): Promise<{ error: string | null }> {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/auth/reset-password`
  });
  return { error: error?.message ?? null };
}

// The page a signed-out visitor asked for, kept across OAuth and email links.
const RETURN_KEY = 'up:return-to';
export const rememberReturnTo = (path: string) => sessionStorage.setItem(RETURN_KEY, path);
export const peekReturnTo = () => sessionStorage.getItem(RETURN_KEY);
export const clearReturnTo = () => sessionStorage.removeItem(RETURN_KEY);

const ENDED_KEY = 'up:session-ended';
export const markSessionEnded = () => sessionStorage.setItem(ENDED_KEY, '1');
export const clearSessionEnded = () => sessionStorage.removeItem(ENDED_KEY);
export const sessionHasEnded = () => sessionStorage.getItem(ENDED_KEY) === '1';

/** The API rejected our token: renew it, or sign out if it cannot be renewed. */
export async function expireDeadSession(): Promise<void> {
  const { error } = await supabase.auth.refreshSession();
  // No status or a 5xx means the auth service is unreachable, not that we are signed out.
  if (error?.status && error.status < 500) await supabase.auth.signOut({ scope: 'local' });
}
