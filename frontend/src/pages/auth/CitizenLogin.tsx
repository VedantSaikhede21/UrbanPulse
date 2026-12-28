import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import * as T from 'three';
import { MotionButton, OnCard, useDesk } from '../../components/desk/Desk';
import { loadPicture, photoSide, signInSide } from '../../components/desk/paper';
import { turn } from '../../components/desk/places';
import { Card, pen } from '../../components/desk/things';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { friendlyAuthError, signInWithGoogle, signInWithPassword } from '../../lib/auth';
import { ResendConfirmation, SessionEndedNotice } from './parts';

/** The photos on the cards around the form. */
const AROUND: [url: string, x: number, y: number, tilt: number][] = [
  ['/app/v2/pothole.webp', -4.45, 1, -14],
  ['/app/v2/garbage.webp', 5.5, -1.9, 11],
];

/** Signing in is filling in the back of a postcard. */
export default function CitizenLogin() {
  useDocumentTitle('Sign in');
  const navigate = useNavigate();
  const { world } = useDesk();
  const [card, setCard] = useState<Card | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<'email' | 'google' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);

  useEffect(() => {
    if (!world) return;
    const group = world.stage('signin');
    const form = new Card(signInSide(), null, 1.9, 0.03).lay(0.95, 0.22, 0.1, turn(1, -0.6, -2.5));
    group.add(form, pen(new T.Vector3(-3.15, -2.2, 0.1), new T.Vector3(-2.75, 0.2, 0.1)));
    let here = true;
    for (const [url, x, y, tilt] of AROUND) {
      const photo = new Card(null, null, 1, 0.06).lay(x, y, 0.03, turn(0, 0, tilt));
      group.add(photo);
      loadPicture(url).then(image => { if (here) { photo.show(photoSide(image)); world.wake(); } }, () => { /* a blank card is fine */ });
    }
    setCard(form);
    world.go('signin');
    return () => { here = false; };
  }, [world]);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy('email');
    const { user, error } = await signInWithPassword(email.trim(), password);
    setBusy(null);
    if (error || !user) {
      setNeedsConfirmation(/not confirmed/i.test(error ?? ''));
      setError(error ? friendlyAuthError(error) : 'Login failed. Please verify your email and password.');
      return;
    }
    navigate('/auth/post-login');
  }

  async function google() {
    setError(null);
    setBusy('google');
    const { error } = await signInWithGoogle();
    setBusy(null);
    if (error) setError(friendlyAuthError(error));
  }

  return (
    <div className="desk on-forest">
      <header className="absolute inset-x-0 top-0 z-[5] flex flex-wrap items-center gap-x-[clamp(14px,2.1vw,34px)] px-[clamp(20px,3.5vw,56px)] py-[clamp(10px,1.4vw,22px)]">
        <Link to="/" aria-label="UrbanPulse, front page" className="mr-auto py-2 text-[1.45rem] font-semibold leading-none [font-stretch:112%]">
          UrbanPulse<span aria-hidden="true" className="ml-1 inline-block h-[0.35em] w-[0.35em] rounded-full bg-pink" />
        </Link>
        <MotionButton />
        <nav aria-label="Who is signing in" className="flex gap-x-[clamp(14px,2.1vw,34px)]">
          <Link to="/auth/citizen-login" aria-current="page" className="pb-1 pt-2.5 leading-tight shadow-[0_3px_#f2709c]">Resident</Link>
          <Link to="/auth/staff-login" className="pb-1 pt-2.5 leading-tight hover:shadow-[0_1px_currentColor]">City staff</Link>
        </nav>
      </header>

      <OnCard card={card} paper={signInSide}>
        <form onSubmit={signIn} className="desk-sign absolute inset-0">
          <h1 className="sr-only">Sign in to your postcards</h1>
          <button type="button" id="google-login-btn" onClick={google} disabled={!!busy} className="absolute left-[100px] top-[760px] rounded-full border-[3px] border-ink bg-white px-[56px] pb-[26px] pt-[32px] text-[40px] font-semibold leading-none text-ink hover:bg-paper">
            {busy === 'google' ? 'Connecting…' : 'Continue with Google'}
          </button>
          <p className="absolute left-[100px] top-[610px] w-[700px] text-[32px] leading-[1.3]">Your email is used only for your reports. We never share it.</p>
          <p className="absolute left-[100px] top-[990px]">New here? <Link to="/auth/sign-up" className="desk-link">Create an account</Link></p>
          <label htmlFor="citizen-email" className="top-[510px]">Email
            <input id="citizen-email" name="citizen-email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} className="desk-hand" />
          </label>
          <label htmlFor="citizen-password" className="top-[680px]">Password
            <input id="citizen-password" name="citizen-password" type={show ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} className="desk-hand" />
          </label>
          <button type="button" onClick={() => setShow(s => !s)} aria-pressed={show} aria-label={show ? 'Hide password' : 'Show password'} className="desk-link absolute right-[100px] top-[672px] !py-0 text-[32px]">{show ? 'Hide' : 'Show'}</button>
          <button id="citizen-login-btn" type="submit" disabled={!!busy} aria-busy={busy === 'email'} className="desk-go absolute left-[1000px] top-[900px] text-[44px]">{busy === 'email' ? 'Signing in…' : 'Sign in'}</button>
          <Link to="/auth/forgot-password" className="desk-link absolute right-[100px] top-[914px]">Forgot password?</Link>
        </form>
      </OnCard>

      <div className="absolute inset-x-0 top-[84px] z-[6] mx-auto w-fit max-w-[90vw] text-ink [&>*]:rounded-[22px] [&>*]:bg-paper [&>*]:p-3">
        <SessionEndedNotice />
        {error && (
          <div role="alert">
            <p className="px-3 pt-1">{error}</p>
            {needsConfirmation && <ResendConfirmation email={email.trim()} />}
          </div>
        )}
      </div>

    </div>
  );
}
