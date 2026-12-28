import type { UserRole } from '../../lib/auth';

export interface NavItem {
  label: string;
  path: string;
}
export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const RESIDENT: NavItem[] = [
  { label: 'Home', path: '/citizen' },
  { label: 'Write', path: '/citizen/report' },
  { label: 'My postcards', path: '/citizen/postcards' },
  { label: 'City map', path: '/public-map' },
  { label: 'My area', path: '/citizen/ward-health' },
  { label: 'Updates', path: '/citizen/notifications' },
];

const VISITOR: NavItem[] = [
  { label: 'City map', path: '/public-map' },
  { label: 'How it works', path: '/about' },
  { label: 'Support', path: '/support' },
];

const WORK: NavGroup = {
  title: 'My work',
  items: [{ label: 'Queue', path: '/officer' }, { label: 'My record', path: '/officer/profile' }],
};
const DEPARTMENT: NavGroup = {
  title: 'Department',
  items: [
    { label: 'Overview', path: '/dept' },
    { label: 'Performance', path: '/dept/analytics' },
    { label: 'Team', path: '/dept/officers' },
  ],
};
const CITY: NavGroup = {
  title: 'City',
  items: [
    { label: 'City overview', path: '/admin/city-analytics' },
    { label: 'Live map', path: '/admin/incident-map' },
    { label: 'Late reports', path: '/admin/escalation' },
  ],
};
const SYSTEM: NavGroup = {
  title: 'System',
  items: [
    { label: 'Everything at a glance', path: '/super-admin' },
    { label: 'People and access', path: '/super-admin/users' },
    { label: 'Routing and deadlines', path: '/super-admin/routing' },
    { label: 'AI agents', path: '/super-admin/monitoring' },
    { label: 'Audit log', path: '/super-admin/audit' },
  ],
};

/** Staff menu, widest view first. The guards in App.tsx decide what a role may open. */
const STAFF: Partial<Record<UserRole, NavGroup[]>> = {
  officer: [WORK],
  dept_head: [DEPARTMENT, WORK],
  admin: [CITY, DEPARTMENT, WORK],
  super_admin: [SYSTEM, CITY, DEPARTMENT, WORK],
};

export const staffGroups = (role: UserRole | null): NavGroup[] => (role && STAFF[role]) || [];
export const siteLinks = (role: UserRole | null): NavItem[] => (role === 'citizen' ? RESIDENT : VISITOR);

/** Pages that belong to an account rather than to a job. */
export const accountLinks = (role: UserRole | null): NavItem[] => [
  ...(role === 'citizen'
    ? [{ label: 'My account', path: '/citizen/profile' }]
    : []),
  { label: 'Watch the agents', path: '/trace' },
  { label: 'Settings', path: '/settings' },
  { label: 'Support', path: '/support' },
];

/** The menu entry a page belongs to; an open report still lights up My postcards. */
export function isCurrent(path: string, pathname: string): boolean {
  if (pathname === path) return true;
  if (path === '/officer') return pathname === '/officer/queue';
  if (path === '/citizen') return pathname === '/citizen/dashboard';
  if (path === '/citizen/postcards') return pathname.startsWith('/citizen/report/') || pathname.startsWith('/citizen/processing/');
  return false;
}
