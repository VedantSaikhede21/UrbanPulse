import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, matchPath } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion, MotionConfig } from 'framer-motion';
import { RoleLayout } from './components/layout/RoleLayout';
import { PublicLayout } from './components/layout/PublicLayout';
import { AuthProvider, useAuth } from './context/AuthContext';
import type { UserRole } from './lib/auth';
import { ToastProvider } from './components/ui/Toast';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { RoleGuard, GuestOnly } from './components/layout/RoleGuard';
import { pageTransition, reducedPageTransition } from './lib/motion';
import { KeyboardShortcutsHelp } from './components/ui/KeyboardShortcutsHelp';
import NotFound from './pages/shared/NotFound';

const Landing = lazy(() => import('./pages/public/Landing').then(m => ({ default: m.Landing })));
const About = lazy(() => import('./pages/public/About').then(m => ({ default: m.About })));
const PublicMap = lazy(() => import('./pages/public/PublicMap').then(m => ({ default: m.PublicMap })));
const CitizenLogin = lazy(() => import('./pages/auth/CitizenLogin'));
const StaffLogin = lazy(() => import('./pages/auth/StaffLogin'));
const CitizenDashboard = lazy(() => import('./pages/citizen/CitizenDashboard').then(m => ({ default: m.CitizenDashboard })));
const ReportIssue = lazy(() => import('./pages/citizen/ReportIssue').then(m => ({ default: m.ReportIssue })));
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

const fallback = (
  <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
    <div className="w-8 h-8 rounded-full border-2 border-brand-lime/30 border-t-brand-lime animate-spin" />
    <p className="text-xs text-gray-500 font-mono animate-pulse">Loading...</p>
  </div>
);

const EVERYONE: UserRole[] = ['citizen', 'officer', 'dept_head', 'admin', 'super_admin'];
const STAFF: UserRole[] = ['officer', 'dept_head', 'admin', 'super_admin'];
const HEADS: UserRole[] = ['dept_head', 'admin', 'super_admin'];
const MANAGERS: UserRole[] = ['admin', 'super_admin'];

/** Pages that need sign-in, rendered inside the RoleLayout shell. */
const APP_ROUTES: [path: string, allow: UserRole[], page: React.ReactElement][] = [
  ['/citizen', ['citizen'], <CitizenDashboard />],
  ['/citizen/dashboard', ['citizen'], <CitizenDashboard />],
  ['/citizen/report', ['citizen'], <ReportIssue />],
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
                <PublicRoutes />
              </Suspense>
            </ErrorBoundary>
          </Router>
        </MotionConfig>
      </ToastProvider>
    </AuthProvider>
  );
};

function PublicRoutes() {
  const location = useLocation();
  const prefersReducedMotion = useReducedMotion();
  const transition = prefersReducedMotion ? reducedPageTransition : pageTransition;

  const { user } = useAuth();

  // Everything else, unknown addresses included, gets the public shell. The
  // trace pages are public too, but keep the sidebar for someone signed in.
  const isTrace = location.pathname === '/trace' || location.pathname.startsWith('/shared/trace/');
  const isAppRoute =
    location.pathname === '/admin' ||
    APP_ROUTES.some(([path]) => matchPath(path, location.pathname)) ||
    (isTrace && !!user);
  const isPublicRoute = !isAppRoute;

  if (isPublicRoute) {
    return (
      <AnimatePresence mode="wait">
        <motion.div variants={transition} initial="initial" animate="animate" exit="exit" key={location.pathname}>
          <PublicLayout>
            <Routes location={location} key={location.pathname}>
              <Route path="/" element={<Landing />} />
              <Route path="/about" element={<About />} />
              <Route path="/public-map" element={<PublicMap />} />
              <Route path="/auth/citizen-login" element={<GuestOnly><CitizenLogin /></GuestOnly>} />
              <Route path="/auth/staff-login" element={<GuestOnly><StaffLogin /></GuestOnly>} />
              <Route path="/auth/sign-up" element={<GuestOnly><SignUp /></GuestOnly>} />
              <Route path="/auth/staff-access" element={<StaffAccess />} />
              <Route path="/auth/staff-register" element={<StaffRegister />} />
              <Route path="/auth/forgot-password" element={<ForgotPassword />} />
              <Route path="/auth/reset-password" element={<ResetPassword />} />
              <Route path="/auth/post-login" element={<PostLogin />} />
              <Route path="/citizen/processing/:ticketId" element={<RoleGuard allow={EVERYONE}><ProcessingPage /></RoleGuard>} />
              <Route path="/trace" element={<LiveAgentTrace />} />
              <Route path="/shared/trace/:ticketId" element={<LiveAgentTrace />} />
              <Route path="/support" element={<Support />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </PublicLayout>
        </motion.div>
      </AnimatePresence>
    );
  }

  return (
    <RoleLayout>
      <AnimatePresence mode="wait">
        <motion.div variants={transition} initial="initial" animate="animate" exit="exit" key={location.pathname}>
          <Suspense fallback={fallback}>
            <Routes location={location} key={location.pathname}>
              {APP_ROUTES.map(([path, allow, page]) => (
                <Route key={path} path={path} element={<RoleGuard allow={allow}>{page}</RoleGuard>} />
              ))}
              <Route path="/admin" element={<Navigate to="/admin/city-analytics" replace />} />
              <Route path="/trace" element={<LiveAgentTrace />} />
              <Route path="/shared/trace/:ticketId" element={<LiveAgentTrace />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </motion.div>
      </AnimatePresence>
    </RoleLayout>
  );
}

export default App;
