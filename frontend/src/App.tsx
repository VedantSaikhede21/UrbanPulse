import React, { Suspense, lazy, useLayoutEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion, MotionConfig } from 'framer-motion';
import { RoleLayout } from './components/layout/RoleLayout';
import { AuthProvider } from './context/AuthContext';
import type { UserRole } from './lib/auth';
import { ToastProvider } from './components/ui/Toast';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { DeskHost, placeOf } from './components/desk/Desk';
import { RoleGuard, GuestOnly } from './components/layout/RoleGuard';
import { pageTransition, reducedPageTransition } from './lib/motion';
import { Spinner } from './components/ui/kit';
import { KeyboardShortcutsHelp } from './components/ui/KeyboardShortcutsHelp';
import { activateLanguage } from './lib/i18n';
import NotFound from './pages/shared/NotFound';

const PublicReport = lazy(() => import('./pages/public/PublicReport').then(m => ({ default: m.PublicReport })));
const Landing = lazy(() => import('./pages/public/Landing').then(m => ({ default: m.Landing })));
const About = lazy(() => import('./pages/public/About').then(m => ({ default: m.About })));
const PublicMap = lazy(() => import('./pages/public/PublicMap').then(m => ({ default: m.PublicMap })));
const CitizenLogin = lazy(() => import('./pages/auth/CitizenLogin'));
const StaffLogin = lazy(() => import('./pages/auth/StaffLogin'));
const CitizenDashboard = lazy(() => import('./pages/citizen/CitizenDashboard').then(m => ({ default: m.CitizenDashboard })));
const ReportIssue = lazy(() => import('./pages/citizen/ReportIssue').then(m => ({ default: m.ReportIssue })));
const Postcards = lazy(() => import('./pages/citizen/Postcards').then(m => ({ default: m.Postcards })));
const ReportDetail = lazy(() => import('./pages/citizen/ReportDetail').then(m => ({ default: m.ReportDetail })));
const ProcessingPage = lazy(() => import('./pages/citizen/ProcessingPage').then(m => ({ default: m.ProcessingPage })));
const WardHealth = lazy(() => import('./pages/citizen/WardHealth').then(m => ({ default: m.WardHealth })));
const Profile = lazy(() => import('./pages/citizen/Profile').then(m => ({ default: m.Profile })));
const Notifications = lazy(() => import('./pages/citizen/Notifications').then(m => ({ default: m.Notifications })));
const OfficerQueue = lazy(() => import('./pages/officer/OfficerQueue').then(m => ({ default: m.OfficerQueue })));
const OfficerProfile = lazy(() => import('./pages/officer/OfficerProfile').then(m => ({ default: m.OfficerProfile })));
const DepartmentDashboard = lazy(() => import('./pages/dept/DepartmentDashboard').then(m => ({ default: m.DepartmentDashboard })));
const DepartmentAnalytics = lazy(() => import('./pages/dept/DepartmentAnalytics').then(m => ({ default: m.DepartmentAnalytics })));
const OfficerManagement = lazy(() => import('./pages/dept/OfficerManagement').then(m => ({ default: m.OfficerManagement })));
const CityAnalytics = lazy(() => import('./pages/admin/CityAnalytics').then(m => ({ default: m.CityAnalytics })));
const IncidentMap = lazy(() => import('./pages/admin/IncidentMap').then(m => ({ default: m.IncidentMap })));
const EscalationMonitor = lazy(() => import('./pages/admin/EscalationMonitor').then(m => ({ default: m.EscalationMonitor })));

const AdminDashboard = lazy(() => import('./pages/super-admin/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const UserManagement = lazy(() => import('./pages/super-admin/UserManagement').then(m => ({ default: m.UserManagement })));
const RoutingConfig = lazy(() => import('./pages/super-admin/RoutingConfig').then(m => ({ default: m.RoutingConfig })));
const AuditLog = lazy(() => import('./pages/super-admin/AuditLog').then(m => ({ default: m.AuditLog })));
const AgentMonitoring = lazy(() => import('./pages/super-admin/AgentMonitoring').then(m => ({ default: m.AgentMonitoring })));
const LiveAgentTrace = lazy(() => import('./pages/shared/LiveAgentTrace').then(m => ({ default: m.LiveAgentTrace })));
const StaffRegister = lazy(() => import('./pages/auth/StaffRegister'));
const PostLogin = lazy(() => import('./pages/auth/PostLogin'));
const SignUp = lazy(() => import('./pages/auth/SignUp'));
const StaffAccess = lazy(() => import('./pages/auth/StaffAccess'));
const ForgotPassword = lazy(() => import('./pages/auth/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/auth/ResetPassword'));
const Settings = lazy(() => import('./pages/shared/Settings').then(m => ({ default: m.Settings })));
const Support = lazy(() => import('./pages/shared/Support').then(m => ({ default: m.Support })));

const fallback = <Spinner />;

const EVERYONE: UserRole[] = ['citizen', 'officer', 'dept_head', 'admin', 'super_admin'];
const STAFF: UserRole[] = ['officer', 'dept_head', 'admin', 'super_admin'];
const HEADS: UserRole[] = ['dept_head', 'admin', 'super_admin'];
const MANAGERS: UserRole[] = ['admin', 'super_admin'];

/** Pages that need sign-in, rendered inside RoleLayout. */
const APP_ROUTES: [path: string, allow: UserRole[], page: React.ReactElement][] = [
  ['/citizen', ['citizen'], <CitizenDashboard />],
  ['/citizen/dashboard', ['citizen'], <CitizenDashboard />],
  ['/citizen/report', ['citizen'], <ReportIssue />],
  ['/citizen/postcards', ['citizen'], <Postcards />],
  ['/citizen/report/:id', ['citizen'], <ReportDetail />],
  ['/citizen/ward-health', ['citizen'], <WardHealth />],
  ['/citizen/profile', ['citizen'], <Profile />],
  ['/citizen/notifications', ['citizen'], <Notifications />],
  ['/officer', STAFF, <OfficerQueue />],
  ['/officer/queue', STAFF, <OfficerQueue />],
  ['/officer/profile', STAFF, <OfficerProfile />],
  ['/dept', HEADS, <DepartmentDashboard />],
  ['/dept/analytics', HEADS, <DepartmentAnalytics />],
  ['/dept/officers', HEADS, <OfficerManagement />],
  ['/admin/city-analytics', MANAGERS, <CityAnalytics />],
  ['/admin/incident-map', MANAGERS, <IncidentMap />],
  ['/admin/escalation', MANAGERS, <EscalationMonitor />],
  ['/super-admin', ['super_admin'], <AdminDashboard />],
  ['/super-admin/users', ['super_admin'], <UserManagement />],
  ['/super-admin/routing', ['super_admin'], <RoutingConfig />],
  ['/super-admin/audit', ['super_admin'], <AuditLog />],
  ['/super-admin/monitoring', ['super_admin'], <AgentMonitoring />],
  ['/citizen/processing/:ticketId', EVERYONE, <ProcessingPage />],
  ['/settings', EVERYONE, <Settings />],
];

const App: React.FC = () => {
  return (
    <AuthProvider>
      <ToastProvider>
        {/* `reducedMotion="user"` makes every framer-motion animation in the app
            honour the OS "reduce motion" setting. Without it, JS-driven
            animations (whileInView reveals, scroll-linked fades, infinite
            pulses) keep running for users who asked for less movement, and a
            fast scroll could leave revealed content stranded at opacity 0. */}
        <MotionConfig reducedMotion="user">
          <Router>
            <KeyboardShortcutsHelp />
            <ErrorBoundary>
              <Suspense fallback={fallback}>
                <DeskHost><Pages /></DeskHost>
              </Suspense>
            </ErrorBoundary>
          </Router>
        </MotionConfig>
      </ToastProvider>
    </AuthProvider>
  );
};

/** Pages anyone can open. The sign-in pages bring their own frame. */
const OPEN_ROUTES: [path: string, page: React.ReactElement][] = [
  ['/', <Landing />],
  ['/about', <About />],
  ['/public-map', <PublicMap />],
  ['/r/:id', <PublicReport />],
  ['/support', <Support />],
  ['/trace', <LiveAgentTrace />],
  ['/shared/trace/:ticketId', <LiveAgentTrace />],
  ['/auth/citizen-login', <GuestOnly><CitizenLogin /></GuestOnly>],
  ['/auth/staff-login', <GuestOnly><StaffLogin /></GuestOnly>],
  ['/auth/sign-up', <GuestOnly><SignUp /></GuestOnly>],
  ['/auth/staff-access', <StaffAccess />],
  ['/auth/staff-register', <StaffRegister />],
  ['/auth/forgot-password', <ForgotPassword />],
  ['/auth/reset-password', <ResetPassword />],
  ['/auth/post-login', <PostLogin />],
];

function Pages() {
  const location = useLocation();
  const { pathname } = location;
  // Pages on the desk do not slide: the camera moves, and what lies on the cards has to stay in line with them.
  const transition = useReducedMotion() || placeOf(pathname) ? reducedPageTransition : pageTransition;

  // The window keeps its scroll position between pages unless told otherwise.
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  const page = (
    <AnimatePresence mode="wait">
      <motion.div variants={transition} initial="initial" animate="animate" exit="exit" key={pathname}>
        <Suspense fallback={placeOf(pathname) ? null : fallback}>
          <Routes location={location}>
            {OPEN_ROUTES.map(([path, element]) => <Route key={path} path={path} element={element} />)}
            {APP_ROUTES.map(([path, allow, element]) => (
              <Route key={path} path={path} element={<RoleGuard allow={allow}>{element}</RoleGuard>} />
            ))}
            <Route path="/admin" element={<Navigate to="/admin/city-analytics" replace />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  );

  // The home page and the sign-in pages have their own frame, in English.
  const ownFrame = pathname === '/' || pathname.startsWith('/auth/');
  if (ownFrame) {
    activateLanguage('en');
    return <main id="main-content">{page}</main>;
  }
  return <RoleLayout>{page}</RoleLayout>;
}

export default App;
