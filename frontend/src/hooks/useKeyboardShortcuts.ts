import { useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { homeForRole } from '../components/layout/RoleGuard';

const STAFF = ['officer', 'dept_head', 'admin', 'super_admin'];

type ShortcutAction =
  | { type: 'navigate'; path: string }
  | { type: 'openDialog'; dialog: string }
  | { type: 'action'; callback: () => void };

interface Shortcut {
  key: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
  description: string;
  action: ShortcutAction;
  roles?: string[];
}

export function useKeyboardShortcuts() {
  const navigate = useNavigate();
  const { role } = useAuth();
  const shortcutsRef = useRef<Shortcut[]>([]);

  const shortcuts: Shortcut[] = [
    // `h` was previously an unmodified key, so pressing it on a focused button
    // navigated away mid-interaction. It now requires the g-prefix chord.
    { key: 'h', ctrl: true, description: 'Home', action: { type: 'navigate', path: '/' } },
    { key: 'd', ctrl: true, description: 'Dashboard', action: { type: 'navigate', path: homeForRole(role) } },
    { key: 'q', ctrl: true, description: 'Queue', action: { type: 'navigate', path: '/officer/queue' }, roles: STAFF },
    { key: 'r', ctrl: true, description: 'Report Issue', action: { type: 'navigate', path: '/citizen/report' }, roles: ['citizen'] },
    { key: 'f', ctrl: true, description: 'Focus search', action: { type: 'action', callback: () => {
      const el = document.querySelector<HTMLInputElement>('[data-search-input]');
      el?.focus();
    }}},
    { key: 'k', ctrl: true, description: 'Go to a page', action: { type: 'action', callback: () => {
      window.dispatchEvent(new CustomEvent('toggle-command-palette'));
    }}},
    { key: 'Escape', description: 'Close modals', action: { type: 'action', callback: () => {
      document.querySelector<HTMLButtonElement>('[data-dismiss-modal]')?.click();
    }}},
    { key: '/', ctrl: true, description: 'Search tickets', action: { type: 'action', callback: () => {
      const el = document.querySelector<HTMLInputElement>('[data-search-input]');
      el?.focus();
      el?.select();
    }}},
    { key: 'p', ctrl: true, description: 'Profile', action: { type: 'navigate', path: role === 'citizen' ? '/citizen/profile' : '/officer/profile' }, roles: ['citizen', ...STAFF] },
    { key: 'n', ctrl: true, description: 'Notifications', action: { type: 'navigate', path: '/citizen/notifications' }, roles: ['citizen'] },
    { key: '?', shift: true, description: 'Show keyboard shortcuts', action: { type: 'action', callback: () => {
      window.dispatchEvent(new CustomEvent('toggle-shortcuts-help'));
    }}},
  ];

  shortcutsRef.current = shortcuts;

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable;

    if (e.key !== 'Escape' && isInput) return;
    if (e.key === '/' && !e.ctrlKey && !e.metaKey) return;

    for (const s of shortcutsRef.current) {
      if (s.key !== e.key) continue;
      if (s.ctrl && !e.ctrlKey && !e.metaKey) continue;
      if (s.shift && !e.shiftKey) continue;
      if (s.alt && !e.altKey) continue;
      if (s.roles && !s.roles.includes(role || '')) continue;

      e.preventDefault();
      e.stopPropagation();

      if (s.action.type === 'navigate') {
        navigate(s.action.path);
      } else if (s.action.type === 'action') {
        s.action.callback();
      }
      break;
    }
  }, [navigate, role]);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  // The help window lists only what works for this person.
  return shortcuts.filter(s => !s.roles || s.roles.includes(role || ''));
}
