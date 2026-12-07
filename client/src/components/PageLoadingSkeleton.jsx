import React from 'react';
import { useAuth } from '../context/AuthContext';

const SkeletonBlock = ({ className = '' }) => (
  <div
    aria-hidden="true"
    className={`animate-pulse rounded-lg bg-slate-800/60 transition-opacity duration-150 ${className}`}
  />
);

function SidebarSkeleton({ collapsed }) {
  return (
    <>
      <div className="fixed inset-x-0 top-0 z-40 flex h-16 items-center justify-between border-b border-white/[0.04] bg-[#141715]/95 px-3 sm:hidden">
        <div className="flex items-center gap-2">
          <SkeletonBlock className="h-8 w-8 rounded-full" />
          <SkeletonBlock className="h-5 w-28" />
        </div>
        <SkeletonBlock className="h-10 w-10 rounded-xl" />
      </div>

      <aside className={`hidden h-screen shrink-0 flex-col gap-6 bg-slate-900 p-4 sm:flex ${collapsed ? 'w-20' : 'w-64'}`}>
        <SkeletonBlock className="h-10 w-full rounded-xl" />
        <div className="space-y-3">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="flex h-10 items-center gap-3 rounded-xl px-3">
              <SkeletonBlock className="h-5 w-5 rounded-md" />
              {!collapsed && <SkeletonBlock className="h-4 flex-1" />}
            </div>
          ))}
        </div>
        <div className="mt-auto flex items-center gap-3 border-t border-slate-800 pt-4">
          <SkeletonBlock className="h-10 w-10 rounded-full" />
          {!collapsed && (
            <div className="flex-1 space-y-2">
              <SkeletonBlock className="h-3 w-24" />
              <SkeletonBlock className="h-3 w-16" />
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

function HeaderSkeleton() {
  return (
    <header className="mb-6 space-y-3 sm:mb-8">
      <SkeletonBlock className="h-8 w-44" />
      <SkeletonBlock className="h-4 w-64 max-w-full" />
    </header>
  );
}

function TasksSkeleton({ isDashboard }) {
  return isDashboard ? (
    <>
      <div className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, index) => (
          <SkeletonBlock key={index} className="h-24 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <SkeletonBlock className="h-64 rounded-2xl" />
        <SkeletonBlock className="h-64 rounded-2xl" />
      </div>
    </>
  ) : (
    <>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <SkeletonBlock className="h-10 flex-1" />
        <SkeletonBlock className="h-10 w-full sm:w-40" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: 5 }, (_, index) => (
          <SkeletonBlock key={index} className="h-20 rounded-xl" />
        ))}
      </div>
    </>
  );
}

function UsersSkeleton() {
  return (
    <>
      <div className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, index) => (
          <SkeletonBlock key={index} className="h-24 rounded-2xl" />
        ))}
      </div>
      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-slate-800 p-3 md:flex-row">
        <SkeletonBlock className="h-10 flex-1" />
        <SkeletonBlock className="h-10 w-full md:w-72" />
      </div>
      <div className="overflow-hidden rounded-2xl border border-slate-800">
        <SkeletonBlock className="h-11 rounded-none" />
        <div className="divide-y divide-slate-800">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="flex h-16 items-center gap-4 px-4">
              <SkeletonBlock className="h-4 w-5" />
              <SkeletonBlock className="h-10 w-10 rounded-full" />
              <div className="flex-1 space-y-2">
                <SkeletonBlock className="h-4 w-32 max-w-full" />
                <SkeletonBlock className="h-3 w-48 max-w-full" />
              </div>
              <SkeletonBlock className="h-6 w-20" />
              <SkeletonBlock className="hidden h-8 w-28 sm:block" />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function TeamSkeleton() {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-6">
      <div className="mb-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <SkeletonBlock className="h-10 w-full md:max-w-sm" />
        <SkeletonBlock className="h-9 w-52" />
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-800">
        <SkeletonBlock className="h-10 rounded-none" />
        <div className="divide-y divide-slate-800">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="flex h-16 items-center gap-4 px-4">
              <SkeletonBlock className="h-3 w-4" />
              <SkeletonBlock className="h-10 w-10 rounded-full" />
              <SkeletonBlock className="h-4 flex-1 max-w-56" />
              <SkeletonBlock className="h-6 w-20" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ChatSkeleton() {
  return (
    <div className="flex h-[calc(100dvh-8rem)] flex-col rounded-2xl border border-slate-800/60">
      <div className="flex-1 space-y-4 overflow-hidden p-4 sm:p-6">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className={`flex ${index % 2 ? 'justify-end' : 'justify-start'}`}>
            <SkeletonBlock className={`h-16 ${index % 2 ? 'w-2/3' : 'w-3/4'} max-w-md rounded-2xl`} />
          </div>
        ))}
      </div>
      <SkeletonBlock className="m-3 h-12 rounded-xl sm:m-5" />
    </div>
  );
}

function ContactSkeleton({ isAdmin }) {
  return (
    <>
      <div className="mb-8 grid gap-4 md:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <SkeletonBlock key={index} className="h-40 rounded-2xl" />
        ))}
      </div>
      <div className="mb-10 grid gap-6 lg:grid-cols-3">
        <SkeletonBlock className="h-[30rem] rounded-2xl lg:col-span-2" />
        <SkeletonBlock className="h-80 rounded-2xl" />
      </div>
      {isAdmin && (
        <div className="rounded-2xl border border-slate-800 p-6">
          <SkeletonBlock className="mb-5 h-7 w-56" />
          <div className="mb-5 flex flex-col gap-3 sm:flex-row">
            <SkeletonBlock className="h-10 flex-1" />
            <SkeletonBlock className="h-9 w-64" />
          </div>
          <div className="space-y-3">
            {Array.from({ length: 5 }, (_, index) => (
              <SkeletonBlock key={index} className="h-24 rounded-xl" />
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function SettingsSkeleton() {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
      <SkeletonBlock className="mb-6 h-24 w-24 rounded-full" />
      <div className="space-y-5">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="space-y-2">
            <SkeletonBlock className="h-3 w-24" />
            <SkeletonBlock className="h-11 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function PageLoadingSkeleton({ pathname, showSidebar = true }) {
  const { user } = useAuth();
  const sidebarCollapsed = typeof window !== 'undefined'
    && window.localStorage.getItem('taskpilot.sidebar.collapsed') === 'true';
  const isPublicRoute = pathname === '/' || pathname === '/login' || pathname === '/register';
  if (isPublicRoute) {
    return (
      <div role="status" aria-label="Loading page" aria-busy="true" className={`flex min-h-screen items-center justify-center p-5 ${pathname === '/' ? 'bg-slate-900' : 'bg-[#0b0b0b]'}`}>
        <div className="w-full max-w-md space-y-6">
          <SkeletonBlock className="mx-auto h-12 w-12 rounded-2xl" />
          <SkeletonBlock className="mx-auto h-8 w-56" />
          <SkeletonBlock className="mx-auto h-4 w-72 max-w-full" />
          <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="space-y-2">
                <SkeletonBlock className="h-3 w-24" />
                <SkeletonBlock className="h-11 w-full rounded-xl" />
              </div>
            ))}
            <SkeletonBlock className="h-11 w-full rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  const page = pathname === '/tasks'
    ? 'tasks'
    : pathname.startsWith('/admin/users')
      ? 'users'
      : pathname === '/team'
        ? 'team'
        : pathname === '/chat'
          ? 'chat'
          : pathname === '/contact'
            ? 'contact'
            : pathname === '/settings'
              ? 'settings'
              : 'dashboard';
  const mainClassName = page === 'tasks'
    ? 'min-h-screen flex-1 overflow-y-auto pt-40 p-5 sm:pt-8 sm:px-8 lg:px-10'
    : page === 'users'
      ? 'min-h-screen flex-1 overflow-y-auto pt-40 p-4 sm:pt-0 sm:p-12'
      : page === 'team'
        ? 'min-h-screen flex-1 overflow-y-auto pt-20 p-4 sm:pt-0 sm:p-8 lg:p-12'
        : page === 'chat'
          ? 'flex h-screen min-h-0 flex-1 flex-col overflow-hidden pt-16 p-3 sm:pt-0 sm:p-10'
          : page === 'contact'
            ? 'min-h-screen flex-1 overflow-y-auto pt-40 p-5 sm:pt-10 sm:p-14'
            : 'min-h-screen flex-1 overflow-y-auto pt-20 p-5 sm:pt-10 sm:p-14';

  const mainContent = (
    <main className={mainClassName} style={!showSidebar ? { marginLeft: 'var(--taskpilot-sidebar-w, 0px)' } : undefined}>
        <HeaderSkeleton />
        {page === 'dashboard' && <TasksSkeleton isDashboard />}
        {page === 'tasks' && <TasksSkeleton />}
        {page === 'users' && <UsersSkeleton />}
        {page === 'team' && <TeamSkeleton />}
        {page === 'chat' && <ChatSkeleton />}
        {page === 'contact' && <ContactSkeleton isAdmin={user?.role?.toLowerCase() === 'admin'} />}
        {page === 'settings' && <SettingsSkeleton />}
    </main>
  );

  return (
    <div role="status" aria-label="Loading page" aria-busy="true" className="flex min-h-screen overflow-hidden bg-slate-900 text-white">
      {showSidebar && <SidebarSkeleton collapsed={sidebarCollapsed} />}
      {mainContent}
    </div>
  );
}
