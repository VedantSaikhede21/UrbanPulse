import React, { useEffect, useState } from 'react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useSignOut } from '../../hooks/useSignOut';
import { AccountTabs } from '../../components/layout/AccountTabs';
import { Notice, Page, Section, fieldClass, plainButton } from '../../components/ui/kit';
import { Toggle } from '../../components/ui/Toggle';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { supabase } from '../../lib/supabase';
import {
  fetchPreferences, getDefaultMap, savePreferences, setDefaultMap, type MapStyle, type Preferences,
} from '../../lib/preferences';
import { apiJson, type Me } from '../../lib/staff';

export const Settings: React.FC = () => {
  useDocumentTitle('Settings');
  const { user } = useAuth();
  const { leave, signingOut } = useSignOut();
  const { toast } = useToast();
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [prefsError, setPrefsError] = useState<string | null>(null);
  const [mapStyle, setMapStyle] = useState<MapStyle>(getDefaultMap);
  const [me, setMe] = useState<Me | null>(null);
  const [name, setName] = useState('');
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [saving, setSaving] = useState<string | null>(null);

  const loadAccount = () => {
    setPrefsError(null);
    fetchPreferences().then(
      p => { setPrefs(p); setMapStyle(p.default_map); },
      (e: Error) => setPrefsError(e.message),
    );
    apiJson<Me>('/api/me').then(m => { setMe(m); setName(m.name ?? ''); }, (e: Error) => setPrefsError(e.message));
  };

  // Keyed on the id so a token refresh does not overwrite what is being typed.
  useEffect(() => {
    if (user) loadAccount();
    else { setPrefs(null); setMe(null); }
  }, [user?.id]);

  const isStaff = Boolean(me && me.role !== 'citizen');
  const providers: string[] = user?.app_metadata?.providers ?? [];
  const hasPassword = providers.length === 0 || providers.includes('email');

  const attempt = async (what: string, action: () => Promise<void>, done: string) => {
    setSaving(what);
    try {
      await action();
      toast({ type: 'success', title: done });
    } catch (err) {
      toast({ type: 'error', title: 'Not saved', message: (err as Error).message });
    } finally {
      setSaving(null);
    }
  };

  const updatePrefs = (patch: Partial<Preferences>) => {
    if (!prefs) return;
    attempt('prefs', async () => setPrefs(await savePreferences({ ...prefs, ...patch })), 'Setting saved');
  };

  const chooseMap = (style: MapStyle) => {
    setMapStyle(style);
    setDefaultMap(style);
    if (prefs) updatePrefs({ default_map: style });
    else toast({ type: 'success', title: 'Saved on this device' });
  };

  const saveName = (e: React.FormEvent) => {
    e.preventDefault();
    attempt('name', async () => {
      const saved = await apiJson<{ name: string }>('/api/me/name', { method: 'PUT', body: JSON.stringify({ name }) });
      setName(saved.name);
      setMe(m => (m ? { ...m, name: saved.name } : m));
      // Keeps the sign-in profile in step; the name above is already saved if this fails.
      await supabase.auth.updateUser({ data: { name: saved.name } }).catch(() => {});
    }, 'Name updated');
  };

  const savePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (passwords.next !== passwords.confirm) {
      toast({ type: 'error', title: 'Passwords do not match' });
      return;
    }
    attempt('password', async () => {
      // Ask for the current password so an unattended screen cannot take over the account.
      const check = await supabase.auth.signInWithPassword({ email: user!.email!, password: passwords.current });
      if (check.error) throw new Error('Your current password is not correct.');
      const { error } = await supabase.auth.updateUser({ password: passwords.next });
      if (error) throw new Error(error.message);
      setPasswords({ current: '', next: '', confirm: '' });
    }, 'Password changed');
  };

  const loadFailed = user && prefsError && (
    <Notice late role="alert" title="Your settings could not be loaded" action={<button type="button" onClick={loadAccount} className={plainButton}>Try again</button>}>
      {prefsError}
    </Notice>
  );

  return (
    <Page
      narrow
      title="Settings"
      lead="Changes are saved as you make them."
      actions={me?.role === 'citizen' && <AccountTabs />}
    >
      {loadFailed}

      <Section title="On screen">
        <Rows>
          <Row label="Default map" detail={user ? 'Used whenever a map opens.' : 'Saved on this device.'}>
            <div role="group" aria-label="Default map" className="segmented">
              {(['street', 'satellite'] as const).map(style => (
                <button key={style} type="button" aria-pressed={mapStyle === style} disabled={saving === 'prefs'} onClick={() => chooseMap(style)}>
                  {style === 'street' ? 'Street' : 'Satellite'}
                </button>
              ))}
            </div>
          </Row>
          <Row label="Language" detail="Translations are not available yet.">English</Row>
          <Row label="Theme" detail="The app has one light theme.">Light</Row>
        </Rows>
      </Section>

      <Section title="What we tell you">
        <Rows>
          {isStaff ? (
            <Row label="Notices in the app" detail="These go to the resident who sent the report. New and late work shows up in your queue, so there is nothing to switch off here." />
          ) : prefs && (
            <>
              <Row label="Report updates" detail="A notice in the app when your report moves on.">
                <Toggle aria-label="Report updates" checked={prefs.notify_status} disabled={saving === 'prefs'} onChange={e => updatePrefs({ notify_status: e.target.checked })} />
              </Row>
              <Row label="Late reports" detail="A notice in the app when your report passes its deadline.">
                <Toggle aria-label="Late reports" checked={prefs.notify_escalation} disabled={saving === 'prefs'} onChange={e => updatePrefs({ notify_escalation: e.target.checked })} />
              </Row>
            </>
          )}
          <Row label="Push and email" detail="Browser push and email digests are not available yet.">Not available</Row>
        </Rows>
      </Section>

      {user && (
        <Section title="Your account">
          <div className="space-y-8 border-t-[1.5px] border-sage pt-6">
            <form onSubmit={saveName} className="flex flex-wrap items-end gap-3">
              <label className="field-label min-w-0 flex-1 !mb-0">Display name
                <input value={name} onChange={e => setName(e.target.value)} required maxLength={100} className={`${fieldClass} mt-1.5 font-normal`} />
              </label>
              <button type="submit" className="btn" disabled={!me || !name.trim() || name.trim() === me.name || saving !== null}>
                {saving === 'name' ? 'Saving…' : 'Save name'}
              </button>
            </form>

            {hasPassword ? (
              <form onSubmit={savePassword}>
                <h3 className="text-xl font-semibold">Change your password</h3>
                <div className="mt-3 grid gap-4 md:grid-cols-3">
                  {([['current', 'Current password', 'current-password'], ['next', 'New password', 'new-password'], ['confirm', 'New password again', 'new-password']] as const)
                    .map(([key, label, autoComplete]) => (
                      <label key={key} className="field-label">{label}
                        <input type="password" autoComplete={autoComplete} required minLength={key === 'current' ? undefined : 8}
                          value={passwords[key]} onChange={e => setPasswords({ ...passwords, [key]: e.target.value })}
                          className={`${fieldClass} mt-1.5 font-normal`} />
                      </label>
                    ))}
                </div>
                <button type="submit" className="btn mt-3" disabled={saving !== null}>{saving === 'password' ? 'Changing…' : 'Change password'}</button>
              </form>
            ) : (
              <p><span className="font-semibold">Password.</span> <span className="text-muted">You sign in with Google, so your password is managed there.</span></p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
              <p>Signed in as <strong>{user.email ?? user.phone}</strong></p>
              <button type="button" onClick={leave} disabled={signingOut} aria-busy={signingOut} aria-label="Sign out of your account" className="btn">
                {signingOut ? 'Signing out…' : 'Sign out'}
              </button>
            </div>
          </div>
        </Section>
      )}
    </Page>
  );
};

const Rows: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="border-t-[1.5px] border-sage">{children}</div>;

const Row: React.FC<{ label: string; detail: string; children?: React.ReactNode }> = ({ label, detail, children }) => (
  <div className="flex items-center justify-between gap-8 border-b border-line py-4">
    <div>
      <p className="font-semibold">{label}</p>
      <p className="max-w-[56ch] text-muted">{detail}</p>
    </div>
    <div className="shrink-0 text-muted">{children}</div>
  </div>
);
