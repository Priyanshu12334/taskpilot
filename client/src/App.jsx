import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import AppLoader from './components/AppLoader';
import AppToastViewport from './components/AppToastViewport';
import PageLoadingSkeleton from './components/PageLoadingSkeleton';
import ScrollToTop from './components/ScrollToTop';
import AuthenticatedLayout from './components/AuthenticatedLayout';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Register from './pages/Register';
import { useAuth } from './context/AuthContext';
import { wakeServer } from './services/api';
import { Analytics } from '@vercel/analytics/react';
import { hasTeamChatAccess, isApprovalPending } from './utils/roleUtils';
import { ensureDemoDataFresh } from './utils/demoSession';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Settings = lazy(() => import('./pages/Settings'));
const Chat = lazy(() => import('./pages/Chat'));
const AdminUsers = lazy(() => import('./pages/AdminUsers'));
const ManageTasks = lazy(() => import('./pages/Dashboard'));
const Team = lazy(() => import('./pages/Team'));
const AccessRestricted = lazy(() => import('./pages/AccessRestricted'));
const AccountBlocked = lazy(() => import('./pages/AccountBlocked'));
const ContactUs = lazy(() => import('./pages/ContactUs'));
const SupportInbox = lazy(() => import('./pages/SupportInbox'));

// Protects public-only routes (/, /login, /register) from flashing for authenticated users
const PublicOnlyRoute = ({ children }) => {
  const { isAuthenticated, user } = useAuth();
  if (isAuthenticated) {
    if (user?.status === 'blocked') return <Navigate to="/blocked" replace />;
    return <Navigate to="/dashboard" replace />;
  }
  return children;
};

// Protects routes for authenticated users only
const PrivateRoute = ({ children }) => {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace />;

  // Redirect blocked users to the blocked page
  if (user.status === 'blocked') return <Navigate to="/blocked" replace />;
  
  // Safe role check to prevent component crashes on initial render
  if (!user.role) return <PageLoadingSkeleton pathname={location.pathname} showSidebar={false} />;
  
  return children;
};

// Protects routes for Admin role only
const AdminRoute = ({ children }) => {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!user.role) return <PageLoadingSkeleton pathname="/admin/users" showSidebar={false} />;
  if (user.role?.toLowerCase() === 'admin') return children;
  return <Navigate to="/dashboard" replace />;
};

const TeamRoute = ({ children }) => {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.status?.toLowerCase() === 'blocked') return <Navigate to="/blocked" replace />;
  if (!user.role) return <PageLoadingSkeleton pathname="/team" showSidebar={false} />;

  const role = user.role?.toLowerCase();
  if (role === 'admin') return <Navigate to="/admin/users" replace />;
  if (isApprovalPending(user)) {
    return <Navigate to="/dashboard" replace state={{ toastMessage: 'Available after admin approval' }} />;
  }
  if (role === 'member') return children;
  return <Navigate to="/dashboard" replace />;
};

// Protects Team Chat for approved users and pending users granted chat access.
const ChatRoute = ({ children }) => {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!user.role) return <PageLoadingSkeleton pathname="/chat" showSidebar={false} />;
  if (!hasTeamChatAccess(user) && isApprovalPending(user)) {
    return <Navigate to="/dashboard" replace state={{ toastMessage: 'Available after admin approval' }} />;
  }
  if (hasTeamChatAccess(user)) return children;

  return <AccessRestricted />;
};

const TasksRoute = () => {
  const { user } = useAuth();
  return isApprovalPending(user)
    ? <Navigate to="/dashboard" replace state={{ toastMessage: 'Available after admin approval' }} />
    : <Dashboard />;
};

function App() {
  const { user, isInitialLoading, isAuthenticated } = useAuth();
  const location = useLocation();
  const [showAppLoader, setShowAppLoader] = useState(true);
  const handleAppLoaderComplete = useCallback(() => setShowAppLoader(false), []);
  const isPublicRoute = location.pathname === '/'
    || location.pathname === '/login'
    || location.pathname === '/register';

  useEffect(() => {
    wakeServer();
  }, []);

  useEffect(() => {
    if (user?.isDemo) ensureDemoDataFresh();
  }, [location.key, user?.isDemo]);

  return (
    <>
      <ScrollToTop />
      <Analytics />
      <AppToastViewport />
      {!isInitialLoading && (
        <Suspense fallback={<PageLoadingSkeleton pathname={location.pathname} />}>
          <Routes>
            <Route path="/" element={<PublicOnlyRoute><Landing /></PublicOnlyRoute>} />
            <Route path="/register" element={<PublicOnlyRoute><Register /></PublicOnlyRoute>} />
            <Route path="/login" element={<PublicOnlyRoute><Login /></PublicOnlyRoute>} />

            {/* Legacy/Deprecated routes - redirect to dashboard */}
            <Route path="/pending" element={<Navigate to="/dashboard" replace />} />
            <Route path="/rejected" element={<Navigate to="/dashboard" replace />} />

            <Route element={<AuthenticatedLayout />}>
              <Route path="/dashboard" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
              <Route path="/tasks" element={<PrivateRoute><TasksRoute /></PrivateRoute>} />
              <Route path="/admin/tasks" element={<AdminRoute><ManageTasks manageTasks /></AdminRoute>} />
              <Route path="/settings" element={<PrivateRoute><Settings /></PrivateRoute>} />
              <Route path="/chat" element={<ChatRoute><Chat /></ChatRoute>} />
              <Route path="/contact" element={<PrivateRoute><ContactUs /></PrivateRoute>} />
              <Route path="/admin/support" element={<AdminRoute><SupportInbox /></AdminRoute>} />
              <Route path="/team" element={<TeamRoute><Team /></TeamRoute>} />
              <Route path="/admin/users" element={<AdminRoute><AdminUsers /></AdminRoute>} />
            </Route>

            <Route path="/blocked" element={user?.status === 'blocked' ? <AccountBlocked /> : <Navigate to="/" replace />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      )}
      {showAppLoader && (
        <AppLoader
          isLoading={isInitialLoading}
          immediate={isAuthenticated || isPublicRoute}
          onComplete={handleAppLoaderComplete}
        />
      )}
    </>
  );
}

export default App;

