import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Suspense } from 'react';
import Sidebar from './Sidebar';
import PageLoadingSkeleton from './PageLoadingSkeleton';
import { useAuth } from '../context/AuthContext';

export default function AuthenticatedLayout() {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace />;
  if (user.status === 'blocked') return <Navigate to="/blocked" replace />;
  return (
    <>
      <Sidebar />
      <Suspense fallback={<PageLoadingSkeleton pathname={location.pathname} showSidebar={false} />}>
        <Outlet />
      </Suspense>
    </>
  );
}
