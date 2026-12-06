import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  LayoutDashboard, ListTodo, ClipboardList, MessageSquare, Settings, Users, Inbox,
  X, Menu, Lock, HelpCircle, PanelLeft
} from 'lucide-react';
import clsx from 'clsx';
import NotificationDropdown from './NotificationDropdown';
import UserAvatar from './UserAvatar';
import { getRoleDetails, hasTeamChatAccess, isApprovalPending } from '../utils/roleUtils';
import api from '../services/api';
import { socket } from '../socket';

// ─── Nav config ──────────────────────────────────────────
const BASE_NAV = [
  { label: 'Dashboard',   icon: LayoutDashboard, path: '/dashboard'   },
  { label: 'Your Tasks',  icon: ListTodo,         path: '/tasks'       },
  { label: 'Team Chat',   icon: MessageSquare,   path: '/chat', requiresChat: true },
  { label: 'Settings',    icon: Settings,        path: '/settings'    },
  { label: 'Contact Us',  icon: HelpCircle,      path: '/contact'     },
];
const TEAM_NAV = { label: 'Team', icon: Users, path: '/team' };
const ADMIN_NAV = { label: 'Users', icon: Users, path: '/admin/users' };
const ADMIN_TASKS_NAV = { label: 'Manage Tasks', icon: ClipboardList, path: '/admin/tasks' };
const ADMIN_SUPPORT_NAV = { label: 'Support Inbox', icon: Inbox, path: '/admin/support' };

// ─── Reusable SidebarItem ────────────────────────────────
function SidebarItem({ path, icon: Icon, label, onClick, onLockedClick, disabled, approvalLocked = false, lockedMessage, collapsed, badgeCount = 0 }) {
  const content = (isActive, showDisabledIcon = disabled) => (
    <>
      <div className={clsx(
        "w-9 h-9 flex items-center justify-center rounded-lg transition duration-200 group-hover:scale-110 shrink-0",
        isActive ? "text-white" : "text-slate-500 group-hover:text-slate-300"
      )}>
        <Icon className="w-5 h-5 shrink-0" />
      </div>
      <span className={clsx(
        "flex-1 min-w-0 text-[13px] font-medium tracking-wide text-left overflow-hidden whitespace-nowrap transition-opacity duration-200 ease-in-out motion-reduce:transition-none",
        collapsed ? "opacity-0" : "opacity-100"
      )}>{label}</span>
      {badgeCount > 0 && (
        <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-emerald-400 text-center text-[11px] font-bold leading-none text-slate-900">
          {badgeCount > 99 ? '99+' : badgeCount}
        </span>
      )}
      {showDisabledIcon && (
        <div className={clsx(
          "bg-slate-800/50 p-1.5 rounded-md border border-white/5 ml-auto shrink-0 overflow-hidden transition-[opacity,width] duration-200 ease-in-out motion-reduce:transition-none",
          collapsed ? "opacity-0 w-0 p-0 border-0" : "opacity-100"
        )}>
          <Lock className="w-3.5 h-3.5 text-slate-500" />
        </div>
      )}
    </>
  );

  if (approvalLocked) {
    return (
      <li className="list-none">
        <button
          type="button"
          onClick={onLockedClick}
          aria-disabled="true"
          title="Available after approval"
          className={clsx(
            "relative flex items-center w-full py-1.5 rounded-xl text-slate-200 opacity-50 cursor-not-allowed gap-2.5 px-3"
          )}
        >
          {content(false, false)}
          <Lock className={clsx(
            "h-3.5 w-3.5 shrink-0 text-slate-400",
            collapsed ? "hidden absolute right-0 bottom-0" : "ml-auto"
          )} />
        </button>
      </li>
    );
  }

  if (disabled) {
    return (
      <li className="relative group/item list-none">
        <button
          type="button"
          onClick={onLockedClick}
          aria-label={`${label} locked: ${lockedMessage}`}
          title={collapsed ? `${label}: ${lockedMessage}` : undefined}
          className={clsx(
            "flex items-center w-full py-1.5 rounded-xl text-slate-200 opacity-60 cursor-not-allowed transition-colors duration-200 gap-2.5 px-3"
          )}
        >
          {content(false)}
        </button>
        {!collapsed && (
          <div className="absolute left-full ml-3 top-1/2 -translate-y-1/2 px-3 py-1.5 bg-slate-900 text-[11px] text-slate-200 rounded-lg border border-white/10 opacity-0 group-hover/item:opacity-100 pointer-events-none transition-[opacity,transform] duration-200 translate-x-2 group-hover/item:translate-x-0 shadow-2xl z-50 backdrop-blur-xl whitespace-nowrap">
            {lockedMessage}
          </div>
        )}
      </li>
    );
  }

  return (
    <li className="list-none">
      <NavLink
        to={path}
        onClick={onClick}
        title={collapsed ? label : undefined}
        className={({ isActive }) =>
          clsx(
            'group flex items-center w-full py-1.5 rounded-xl transition-colors duration-200 select-none border-l-1 border-transparent gap-2.5 px-3',
            isActive
              ? 'bg-gradient-to-r from-white/5 to-transparent text-white border-l-white/5 shadow-sm'
              : 'text-slate-500 hover:text-white hover:bg-white/5'
          )
        }
      >
        {({ isActive }) => content(isActive)}
      </NavLink>
    </li>
  );
}

// ─── Main Sidebar ────────────────────────────────────────
const SidebarContent = ({ user, navItems, setOpen, navigate, showNotifications, collapsed = false, mobileDrawer = false, onToggleCollapse, onApprovalLockedClick, unreadSupportCount = 0 }) => (
  <div className="flex flex-col h-full">
    {/* Header / Logo */}
    <div className={clsx(
      "mb-7 px-2",
      collapsed ? "flex flex-col items-center gap-3 px-0" : "flex items-center justify-between"
    )}>
      <div className={clsx("flex min-w-0 items-center group", mobileDrawer && "gap-2", collapsed ? "w-full justify-center" : "flex-1")}>
        <div className={clsx(
          "relative h-9 shrink-0 overflow-hidden transition-[width,opacity] duration-200 ease-in-out motion-reduce:transition-none",
          collapsed || mobileDrawer ? "w-9 opacity-100" : "w-0 opacity-0"
        )} aria-hidden={!collapsed && !mobileDrawer}>
          <div className="absolute inset-0 blur-xl rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
          <img src="/favicon.svg" alt="" className="relative h-9 w-9 rounded-full border border-slate-800/50 object-cover shadow-lg shadow-black/50 transition-transform group-hover:scale-105" />
        </div>
        <div
          aria-hidden={collapsed}
          className={clsx(
            "overflow-hidden whitespace-nowrap transition-[width,opacity] duration-200 ease-in-out motion-reduce:transition-none",
            collapsed ? "w-0 opacity-0" : "w-32 opacity-100"
          )}
        >
          <h2 className="text-xl tracking-tight text-white">
            Task<span className="font-bold text-emerald-500">Pilot</span>
          </h2>
        </div>
      </div>
      
      <div className={clsx("flex items-center gap-2", collapsed && "flex-col items-center")}>
        {!collapsed && showNotifications && ['admin', 'member'].includes(user?.role?.toLowerCase()) && (
          <div className="hidden sm:block">
            <NotificationDropdown />
          </div>
        )}
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors duration-200 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70"
          >
            <PanelLeft className="h-5 w-6" />
          </button>
        )}
      </div>
    </div>

    {/* Nav Section */}
    <div className="flex-1 overflow-y-auto no-scrollbar space-y-6">
      <div>
        <div className="h-[15px] mb-3" aria-hidden="true" />
        <ul className="space-y-0.5">
          {navItems.map(item => {
            const role = user?.role?.toLowerCase();
            const isPendingUser = role !== 'admin' && isApprovalPending(user);
            const approvalLocked = item.approvalLocked === true
              || (isPendingUser && ['/tasks', '/chat', '/team'].includes(item.path));
            const isChatDisabled = item.requiresChat && !hasTeamChatAccess(user);
            
            return (
              <SidebarItem
                key={item.path}
                {...item}
                badgeCount={item.path === '/admin/support' ? unreadSupportCount : 0}
                collapsed={collapsed}
                disabled={approvalLocked || isChatDisabled}
                approvalLocked={approvalLocked}
                lockedMessage={approvalLocked ? 'Available after approval' : 'Admin restricted access'}
                onClick={() => setOpen(false)}
                onLockedClick={approvalLocked ? onApprovalLockedClick : undefined}
              />
            );
          })}
        </ul>
      </div>
    </div>

    {/* Footer / User Profile */}
    <div className="mt-auto pt-4 border-t border-slate-800 space-y-3">
      <button
        type="button"
        onClick={() => { setOpen(false); navigate('/settings'); }}
        aria-label="Open profile settings"
        title={collapsed ? 'Profile settings' : undefined}
        className={clsx(
          "flex w-full items-center rounded-2xl bg-slate-800 border-none group text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 gap-2.5 p-1.5"
        )}
      >
        <div className="relative shrink-0">
          <UserAvatar
            user={user}
            size="md"
            className="shadow-inner"
            photoClassName={getRoleDetails(user?.role).sidebarAvatarClass}
          />
        </div>
        <div className={clsx(
          "min-w-0 flex-1 rounded-lg px-2 py-1 -ml-2 overflow-hidden whitespace-nowrap transition-opacity duration-200 ease-in-out motion-reduce:transition-none",
          collapsed ? "opacity-0" : "opacity-100"
        )}>
          <p className="text-sm font-bold truncate text-white tracking-wide">{user?.name}</p>
          <p className={clsx("text-[10px] font-bold uppercase tracking-wider truncate", getRoleDetails(user?.role).textClass)}>
            {getRoleDetails(user?.role).displayLabel}
          </p>
        </div>
      </button>

    </div>
  </div>
);

export default function Sidebar() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => (
    typeof window !== 'undefined' && window.localStorage.getItem('taskpilot.sidebar.collapsed') === 'true'
  ));
  const [isDesktop, setIsDesktop] = useState(() => (
    typeof window !== 'undefined' && window.matchMedia('(min-width: 640px)').matches
  ));
  const [approvalToast, setApprovalToast] = useState(false);
  const [unreadSupportCount, setUnreadSupportCount] = useState(0);
  const approvalToastTimerRef = useRef(null);

  const showApprovalToast = () => {
    setApprovalToast(true);
    if (approvalToastTimerRef.current) window.clearTimeout(approvalToastTimerRef.current);
    approvalToastTimerRef.current = window.setTimeout(() => {
      setApprovalToast(false);
      approvalToastTimerRef.current = null;
    }, 3000);
  };

  useEffect(() => () => {
    if (approvalToastTimerRef.current) window.clearTimeout(approvalToastTimerRef.current);
  }, []);

  useEffect(() => {
    if (user?.role?.toLowerCase() !== 'admin') {
      setUnreadSupportCount(0);
      return undefined;
    }

    let isActive = true;
    const fetchUnreadSupportCount = async () => {
      try {
        const response = await api.get('/support', { params: { page: 1, limit: 1 } });
        if (isActive) setUnreadSupportCount(response.data.unreadCount || 0);
      } catch (error) {
        console.error('Failed to fetch unread support count', error);
      }
    };

    const handleSupportInboxUpdate = () => fetchUnreadSupportCount();
    socket.connect();
    socket.on('newContactMessage', handleSupportInboxUpdate);
    window.addEventListener('supportInboxUpdated', handleSupportInboxUpdate);
    fetchUnreadSupportCount();

    return () => {
      isActive = false;
      socket.off('newContactMessage', handleSupportInboxUpdate);
      window.removeEventListener('supportInboxUpdated', handleSupportInboxUpdate);
    };
  }, [user?._id, user?.role, location.pathname]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 640px)');
    const updateViewport = (event) => {
      setIsDesktop(event.matches);
      if (event.matches) setOpen(false);
    };
    setIsDesktop(mediaQuery.matches);
    mediaQuery.addEventListener('change', updateViewport);
    return () => mediaQuery.removeEventListener('change', updateViewport);
  }, []);

  useEffect(() => {
    window.localStorage.setItem('taskpilot.sidebar.collapsed', String(collapsed));
  }, [collapsed]);

  // Publish the sidebar width as a CSS variable so the main content can offset
  // instantly (no transition) while the fixed sidebar animates its own width.
  useLayoutEffect(() => {
    const width = isDesktop ? (collapsed ? '80px' : '256px') : '0px';
    document.documentElement.style.setProperty('--taskpilot-sidebar-w', width);
  }, [collapsed, isDesktop]);

  useEffect(() => {
    if (!open) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const role = user?.role?.toLowerCase();
  const approvalPending = isApprovalPending(user);
  const navItems = role === 'admin'
    ? [BASE_NAV[0], BASE_NAV[1], ADMIN_TASKS_NAV, BASE_NAV[2], ADMIN_NAV, ADMIN_SUPPORT_NAV, BASE_NAV[3], BASE_NAV[4]]
    : role === 'member' && !approvalPending
      ? [BASE_NAV[0], BASE_NAV[1], BASE_NAV[2], TEAM_NAV, BASE_NAV[3], BASE_NAV[4]]
      : approvalPending
      ? [BASE_NAV[0], { ...BASE_NAV[1], approvalLocked: true }, { ...BASE_NAV[2], approvalLocked: true }, { ...TEAM_NAV, approvalLocked: true }, BASE_NAV[3], BASE_NAV[4]]
        : BASE_NAV;

  const contentProps = { user, navItems, setOpen, navigate, showNotifications: isDesktop, onApprovalLockedClick: showApprovalToast, unreadSupportCount };

  return (
    <>
      {approvalToast && (
        <div role="status" aria-live="polite" className="fixed top-16 sm:top-5 right-4 z-[100] rounded-xl border border-amber-500/40 bg-amber-950/90 px-4 py-3 text-sm font-medium text-amber-200 shadow-2xl backdrop-blur">
          Available after admin approval
        </div>
      )}
      {/* Mobile Top Header */}
      <header className={clsx(
        'sm:hidden fixed top-0 inset-x-0 w-full transition-colors duration-200',
        open
          ? 'z-[80] bg-transparent backdrop-blur-none'
          : 'z-40 bg-gradient-to-b from-slate-900 via-slate-900/95 to-slate-900/0 backdrop-blur-sm'
      )}>
        <div className="mx-auto flex h-16 w-full box-border items-center justify-between gap-2 px-4">
          <div className={clsx(
            "flex min-w-0 items-center gap-1 transition-opacity duration-200 motion-reduce:transition-none",
            open ? "pointer-events-none opacity-0" : "opacity-100"
          )} aria-hidden={open}>
            <img src="/favicon.svg" alt="" aria-hidden="true" className="hidden lg:inline-flex h-8 w-8 shrink-0 rounded-full border border-slate-700/50 object-cover shadow-lg shadow-black/50" />
            <h2 className="whitespace-nowrap text-xl font-semibold tracking-tight text-white">
              Task<span className="font-bold text-emerald-500">Pilot</span>
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {['admin', 'member'].includes(user?.role?.toLowerCase()) && (
              <div className={clsx(open && 'hidden')}>
                <NotificationDropdown />
              </div>
            )}
            <button
              type="button"
              onClick={() => setOpen(current => !current)}
              aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={open}
              aria-controls="mobile-navigation-drawer"
              className="relative flex h-10 w-10 items-center justify-center rounded-xl text-slate-300 transition-colors duration-200 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 motion-reduce:transition-none"
            >
              {open ? (
                <X className="h-5 w-5 animate-in fade-in zoom-in-90 duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none" />
              ) : (
                <Menu className="h-5 w-5 animate-in fade-in zoom-in-90 duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Backdrop */}
      <div
        aria-hidden="true"
        className={clsx(
          'sm:hidden fixed inset-0 z-[60] bg-black/60 transition-opacity duration-[250ms] ease-out motion-reduce:transition-none',
          open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        )}
        onClick={() => setOpen(false)}
      />

      {/* Mobile Sidebar */}
      <div className={clsx(
        'sm:hidden fixed inset-y-0 right-0 left-auto z-[70] h-dvh w-[min(20rem,80vw)] max-w-[calc(100vw-1rem)] overflow-x-hidden overflow-y-auto rounded-l-2xl border-r border-slate-800 bg-slate-900 p-5 transition-transform duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
        open ? 'translate-x-0' : 'translate-x-full pointer-events-none'
      )}>
        <div
          id="mobile-navigation-drawer"
          role="dialog"
          aria-modal={open ? 'true' : undefined}
          aria-label="Mobile navigation"
          aria-hidden={!open}
          inert={!open}
          className="h-full"
        >
        <SidebarContent {...contentProps} mobileDrawer />
        </div>
      </div>

      {/* Desktop Sidebar */}
      <nav className={clsx(
        'hidden sm:flex fixed top-0 left-0 bg-gradient-to-br from-slate-900 to-slate-900 p-4 flex-col h-screen z-50 transition-[width] duration-200 ease-out motion-reduce:transition-none',
        collapsed ? 'w-20' : 'w-64'
      )}>
        <SidebarContent
          {...contentProps}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed(current => !current)}
        />
      </nav>
    </>
  );
}
