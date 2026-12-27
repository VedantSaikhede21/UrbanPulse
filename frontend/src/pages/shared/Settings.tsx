import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Moon, Bell, Shield, LogOut, Globe, Monitor, Smartphone, Map as MapIcon, User, KeyRound } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useBreadcrumbs } from '../../hooks/useBreadcrumbs';
import { Breadcrumbs } from '../../components/ui/Breadcrumbs';
import { Toggle } from '../../components/ui/Toggle';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { supabase } from '../../lib/supabase';
import {
  fetchPreferences, getDefaultMap, savePreferences, setDefaultMap, type MapStyle, type Preferences,
} from '../../lib/preferences';
import { apiJson, type Me } from '../../lib/staff';

const SETTINGS_SECTIONS = [
  { id: 'appearance', title: 'Appearance', icon: Monitor },
  { id: 'notifications', title: 'Notification Preferences', icon: Bell },
  { id: 'account', title: 'Account', icon: Shield },
];

const field = 'focus-ring rounded-lg border border-border-default bg-background px-3 py-2 text-sm text-foreground';
const button = 'focus-ring rounded-lg bg-brand-lime px-4 py-2 text-xs font-semibold text-background disabled:opacity-50 disabled:cursor-not-allowed';

/** A fact about the app, styled so it cannot be mistaken for a control. */
const Note: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="font-mono text-[10px] uppercase tracking-wider text-text-quaternary">{children}</span>
);

export const Settings: React.FC = () => {
  useDocumentTitle('Settings');
  const breadcrumbs = useBreadcrumbs();
  const { user, loading: authLoading, signOut } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [activeSection, setActiveSection] = useState('appearance');
  const [signingOut, setSigningOut] = useState(false);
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

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
      toast({ type: 'success', title: 'Signed out', message: 'Your session has ended securely.' });
      navigate(isStaff ? '/auth/staff-login' : '/auth/citizen-login', { replace: true });
    } catch {
      toast({ type: 'error', title: 'Sign out failed', message: 'Please try again.' });
    } finally {
      setSigningOut(false);
    }
  };

  const loadFailed = prefsError && (
    <p role="alert" className="text-xs text-status-escalated">
      Your settings could not be loaded. {prefsError}{' '}
      <button type="button" onClick={loadAccount} className="underline">Try again</button>
    </p>
  );
  const signInRow = (
    <SettingRow icon={LogOut} label="Account access" description="Sign in to manage these settings">
      <button type="button" onClick={() => navigate('/auth/citizen-login')} className={button}>Sign In</button>
    </SettingRow>
  );

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-8 min-h-screen text-foreground font-sans">
      <Breadcrumbs items={breadcrumbs} />
      <div className="border-b border-border-default pb-6">
        <h1 className="text-2xl font-serif italic font-bold">Settings</h1>
        <p className="text-text-tertiary text-xs mt-1">Manage your preferences, notifications, and account.</p>
      </div>

      <div className="flex gap-2 border-b border-border-default pb-4 overflow-x-auto">
        {SETTINGS_SECTIONS.map(s => {
          const Icon = s.icon;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveSection(s.id)}
              className={`focus-ring flex items-center gap-2 px-4 py-2 rounded text-xs font-medium transition-all whitespace-nowrap ${
                activeSection === s.id
                  ? 'bg-brand-lime/10 text-brand-lime border border-brand-lime/20'
                  : 'text-text-secondary hover:text-foreground border border-transparent'
              }`}
              aria-pressed={activeSection === s.id}
            >
              <Icon size={14} />
              {s.title}
            </button>
          );
        })}
      </div>

      <motion.div key={activeSection} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
        {activeSection === 'appearance' && (
          <div className="space-y-3">
            <h2 className="text-lg font-serif italic font-bold">Appearance</h2>
            {user && loadFailed}
            <SettingRow icon={MapIcon} label="Default map" description={user ? 'Used when a map opens.' : 'Saved on this device.'}>
              <select aria-label="Default map" value={mapStyle} disabled={saving === 'prefs'}
                onChange={e => chooseMap(e.target.value as MapStyle)} className={field}>
                <option value="street">Street</option>
                <option value="satellite">Satellite</option>
              </select>
            </SettingRow>
            <SettingRow icon={Moon} label="Theme" description="The app has one dark theme.">
              <Note>Dark</Note>
            </SettingRow>
            <SettingRow icon={Globe} label="Language" description="Translations are not available yet.">
              <Note>English</Note>
            </SettingRow>
          </div>
        )}

        {activeSection === 'notifications' && (
          <div className="space-y-3">
            <h2 className="text-lg font-serif italic font-bold">Notification Preferences</h2>
            {!user ? (!authLoading && signInRow) : (
              <>
                {loadFailed}
                {isStaff ? (
                  <p className="text-body-sm text-text-secondary">
                    In-app notifications go to the resident who filed a report. Staff see new work and overdue tickets in their queue and dashboards, so there is nothing to switch off here.
                  </p>
                ) : prefs && (
                  <>
                    <SettingRow icon={Bell} label="Report updates" description="In-app notice when your report changes status.">
                      <Toggle aria-label="Report updates" checked={prefs.notify_status} disabled={saving === 'prefs'}
                        onChange={e => updatePrefs({ notify_status: e.target.checked })} />
                    </SettingRow>
                    <SettingRow icon={Bell} label="Escalation alerts" description="In-app notice when your report passes its deadline.">
                      <Toggle aria-label="Escalation alerts" checked={prefs.notify_escalation} disabled={saving === 'prefs'}
                        onChange={e => updatePrefs({ notify_escalation: e.target.checked })} />
                    </SettingRow>
                  </>
                )}
              </>
            )}
            <SettingRow icon={Smartphone} label="Push and email" description="Browser push and email digests are not available yet.">
              <Note>Not available</Note>
            </SettingRow>
          </div>
        )}

        {activeSection === 'account' && (
          <div className="space-y-3">
            <h2 className="text-lg font-serif italic font-bold">Account</h2>
            {!user ? (!authLoading && signInRow) : (
              <>
                {loadFailed}
                <form onSubmit={saveName} className="bg-surface-card border border-border-default rounded-lg p-4 flex items-end gap-3">
                  <User size={16} className="text-text-secondary mb-2.5" />
                  <label className="flex-1 text-xs text-text-tertiary">Display name
                    <input value={name} onChange={e => setName(e.target.value)} required maxLength={100} className={`${field} mt-1 w-full`} />
                  </label>
                  <button type="submit" className={button} disabled={!me || !name.trim() || name.trim() === me.name || saving !== null}>
                    {saving === 'name' ? 'Saving…' : 'Save name'}
                  </button>
                </form>

                {hasPassword ? (
                  <form onSubmit={savePassword} className="bg-surface-card border border-border-default rounded-lg p-4 space-y-3">
                    <p className="flex items-center gap-2 text-sm"><KeyRound size={16} className="text-text-secondary" /> Change password</p>
                    <div className="grid grid-cols-3 gap-3">
                      {([['current', 'Current password', 'current-password'], ['next', 'New password', 'new-password'], ['confirm', 'Repeat new password', 'new-password']] as const)
                        .map(([key, label, autoComplete]) => (
                          <label key={key} className="text-xs text-text-tertiary">{label}
                            <input type="password" autoComplete={autoComplete} required minLength={key === 'current' ? undefined : 8}
                              value={passwords[key]} onChange={e => setPasswords({ ...passwords, [key]: e.target.value })}
                              className={`${field} mt-1 w-full`} />
                          </label>
                        ))}
                    </div>
                    <button type="submit" className={button} disabled={saving !== null}>
                      {saving === 'password' ? 'Changing…' : 'Change password'}
                    </button>
                  </form>
                ) : (
                  <SettingRow icon={KeyRound} label="Password" description="You sign in with Google, so your password is managed there.">
                    <Note>Google</Note>
                  </SettingRow>
                )}

                <SettingRow icon={LogOut} label="Sign Out" description={user.email ?? 'End your current session'}>
                  <button type="button" onClick={handleSignOut} disabled={signingOut} aria-busy={signingOut} aria-label="Sign out of your account"
                    className="focus-ring px-3 py-1.5 text-xs font-medium text-status-escalated border border-status-escalated/30 rounded hover:bg-status-escalated/10 disabled:opacity-50">
                    {signingOut ? 'Signing out…' : 'Sign Out'}
                  </button>
                </SettingRow>
              </>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
};

function SettingRow({
  icon: Icon,
  label,
  description,
  children,
}: {
  icon: React.ElementType;
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 bg-surface-card border border-border-default rounded-lg p-4">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-full bg-border-default/30 flex items-center justify-center">
          <Icon size={16} className="text-text-secondary" />
        </div>
        <div>
          <p className="text-sm text-text-primary">{label}</p>
          {description && <p className="text-[10px] text-text-tertiary mt-0.5">{description}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}
