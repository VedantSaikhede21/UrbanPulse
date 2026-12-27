import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/Toast';

/** Signs out, says so, and opens the sign-in page the person came from. */
export function useSignOut() {
  const { role, signOut } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);

  const leave = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
      toast({ type: 'success', title: 'Signed out' });
      navigate(role === 'citizen' ? '/auth/citizen-login' : '/auth/staff-login', { replace: true });
    } catch {
      toast({ type: 'error', title: 'Sign out failed', message: 'Please try again.' });
    } finally {
      setSigningOut(false);
    }
  };
  return { leave, signingOut };
}
