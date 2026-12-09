import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Shield, ShieldOff, Users, CheckCircle2, ArrowUpCircle,
  AlertCircle, Search, X, MessageSquare,
  Trash2, XCircle, ChevronLeft, ChevronRight, LockKeyhole, Lock
} from 'lucide-react';
import api from '../services/api';
import clsx from 'clsx';
import UserAvatar from '../components/UserAvatar';
import RoleBadge from '../components/RoleBadge';
import RefreshButton from '../components/RefreshButton';
import { getRoleDetails } from '../utils/roleUtils';

// ─── Toast ───────────────────────────────────────────────
function Toast({ toasts, removeToast }) {
  return (
    <div className="fixed top-16 sm:top-5 right-4 z-50 flex flex-col gap-2 w-[calc(100vw-2rem)] sm:w-80 max-w-sm">
      {toasts.map(t => (
        <div
          key={t.id}
          className={clsx(
            'flex items-start gap-3 px-4 py-3 rounded-xl border shadow-2xl text-sm font-medium',
            t.type === 'success'
              ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200 backdrop-blur'
              : 'bg-red-950/90 border-red-500/40 text-red-200 backdrop-blur'
          )}
        >
          {t.type === 'success'
            ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
            : <AlertCircle   className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
          }
          <span className="flex-1 leading-snug">{t.message}</span>
          <button onClick={() => removeToast(t.id)} className="opacity-50 shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}



// ─── Status Badge ────────────────────────────────────────
function StatusBadge({ status, role }) {
  const normalizedStatus = status?.toLowerCase();
  const isBlocked = normalizedStatus === 'blocked';
  const r = (role || '').toLowerCase();
  const isPending = !isBlocked && (normalizedStatus === 'pending' || r === 'simpleuser' || r === 'pending' || r === 'pendinguser');
  const label = isBlocked ? 'Blocked' : isPending ? 'Pending' : 'Active';

  return (
    <span className={clsx(
      'inline-flex items-center gap-1.5 text-[11px] sm:text-[13px]',
      isBlocked ? 'text-red-400' : isPending ? 'text-amber-400' : 'text-emerald-400'
    )}>
      <span className={clsx(
        'h-1.5 w-1.5 rounded-full',
        isBlocked ? 'bg-red-400' : isPending ? 'bg-amber-400' : 'bg-emerald-400'
      )} aria-hidden="true" />
      {label}
    </span>
  );
}

// Module-level caches to prevent flashing loading states when returning to User Management
const CACHE_STALE_TIME_MS = 60_000;
let cachedForUserId = null;
let cachedUsers = null;
let cachedAdminStats = null;
let cachedUsersAt = 0;
let cachedAdminStatsAt = 0;
const contentFadeClass = 'transition-opacity duration-150 animate-[content-fade-in_150ms_ease-out_both] motion-reduce:animate-none';

const AdminStatsSkeletonCard = () => (
  <div className="bg-slate-800/50 border border-slate-700/40 p-2.5 sm:p-5 rounded-xl sm:rounded-2xl">
    <div className="h-5 w-10 animate-pulse rounded-lg bg-slate-800/60 mb-2 sm:h-7 sm:w-12"></div>
    <div className="h-3 w-18 animate-pulse rounded-lg bg-slate-800/60 sm:h-3.5 sm:w-24"></div>
  </div>
);

const UserRowSkeleton = () => (
  <tr className="border-b border-slate-700/30">
    <td className="px-4 py-2.5">
      <div className="h-4 w-4 animate-pulse rounded-lg bg-slate-800/60"></div>
    </td>
    <td className="px-4 py-2.5">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 animate-pulse rounded-full bg-slate-800/60 shrink-0 sm:w-11 sm:h-11"></div>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="h-4 w-20 animate-pulse rounded-lg bg-slate-800/60 sm:h-5 sm:w-24"></div>
          <div className="h-3 w-32 animate-pulse rounded-lg bg-slate-800/60 sm:h-3.5 sm:w-40"></div>
        </div>
      </div>
    </td>
    <td className="px-4 py-2.5">
      <div className="flex items-center gap-2">
        <div className="h-4.5 w-14 animate-pulse rounded-full bg-slate-800/60 sm:h-5 sm:w-16"></div>
        <div className="h-4 w-10 animate-pulse rounded-lg bg-slate-800/60 sm:h-4.5 sm:w-12"></div>
      </div>
    </td>
    <td className="px-4 py-2.5">
      <div className="flex items-center justify-end gap-2">
        <div className="h-8 w-20 animate-pulse rounded-lg bg-slate-800/60 sm:h-9 sm:w-24"></div>
        <div className="h-8 w-24 animate-pulse rounded-lg bg-slate-800/60 sm:h-9 sm:w-28"></div>
      </div>
    </td>
  </tr>
);

const UserCardSkeleton = () => (
  <div className="bg-slate-800/30 border border-slate-700/40 rounded-2xl p-3 sm:p-4 space-y-3 shadow-md">
    <div className="flex items-center gap-3">
      <div className="w-10 h-10 animate-pulse rounded-full bg-slate-800/60 shrink-0 sm:w-12 sm:h-12"></div>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="h-4 w-20 animate-pulse rounded-lg bg-slate-800/60 sm:h-5 sm:w-24"></div>
        <div className="h-3 w-32 animate-pulse rounded-lg bg-slate-800/60 sm:h-3.5 sm:w-40"></div>
      </div>
    </div>
    <div className="flex items-center gap-2">
      <div className="h-4.5 w-14 animate-pulse rounded-full bg-slate-800/60 sm:h-5 sm:w-16"></div>
      <div className="h-4 w-10 animate-pulse rounded-lg bg-slate-800/60 sm:h-4.5 sm:w-12"></div>
    </div>
    <div className="flex flex-wrap gap-1.5 sm:gap-2">
      <div className="h-8 w-full animate-pulse rounded-lg bg-slate-800/60 sm:h-9"></div>
    </div>
  </div>
);

// ─── Main Page ───────────────────────────────────────────
export default function AdminUsers() {
  const { user, updateUserData } = useAuth();
  const demoMode = user?.isDemo === true;

  // Clear user cache if user changes (e.g. log out and log in as another user)
  if (cachedForUserId !== user?._id) {
    cachedUsers = null;
    cachedAdminStats = null;
    cachedUsersAt = 0;
    cachedAdminStatsAt = 0;
    cachedForUserId = user?._id;
  }

  const [users, setUsers]     = useState(cachedUsers || []);
  const [loading, setLoading] = useState(!cachedUsers);
  const [refreshing, setRefreshing] = useState(false);
  const [rowLoading, setRowLoading] = useState({});
  const [pendingConfirmation, setPendingConfirmation] = useState(null);
  const [search, setSearch]   = useState('');
  const [filterRole, setFilterRole] = useState('All');
  const [toasts, setToasts]   = useState([]);
  const [stats, setStats]     = useState(cachedAdminStats || {
    totalUsers: 0,
    blockedUsers: 0,
    simpleUsers: 0,
    members: 0,
    admins: 0
  });
  const [loadingStats, setLoadingStats] = useState(cachedAdminStats === null);
  const isStatsLoading = loadingStats && cachedAdminStats === null;
  const toastTimers = useRef(new Map());

  useEffect(() => { 
    if (user?.role?.toLowerCase() === 'admin') {
      if (cachedUsers === null || Date.now() - cachedUsersAt >= CACHE_STALE_TIME_MS) {
        fetchUsers(false, cachedUsers !== null);
      }
      if (cachedAdminStats === null || Date.now() - cachedAdminStatsAt >= CACHE_STALE_TIME_MS) fetchStats();
    }
  }, [user?._id]);

  useEffect(() => () => {
    toastTimers.current.forEach(timer => window.clearTimeout(timer));
    toastTimers.current.clear();
  }, []);

  // ── Toast helpers ──
  const addToast = useCallback((message, type = 'success') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    const timer = window.setTimeout(() => {
      toastTimers.current.delete(id);
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
    toastTimers.current.set(id, timer);
  }, []);
  const removeToast = useCallback(id => {
    const timer = toastTimers.current.get(id);
    if (timer) window.clearTimeout(timer);
    toastTimers.current.delete(id);
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  useEffect(() => {
    if (!pendingConfirmation || rowLoading[pendingConfirmation.targetUser._id]) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setPendingConfirmation(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [pendingConfirmation, rowLoading]);

  useEffect(() => {
    if (!pendingConfirmation) return;
    const updatedUser = users.find(entry => entry._id === pendingConfirmation.targetUser._id);
    if (!updatedUser) return;
    const completed = pendingConfirmation.action === 'block'
      ? updatedUser.status === 'blocked'
      : updatedUser.role?.toLowerCase() === (pendingConfirmation.action === 'make-admin' ? 'admin' : 'member');
    if (completed) setPendingConfirmation(null);
  }, [users, pendingConfirmation]);

  // ── Fetch users ──
  const fetchUsers = async (isRefresh = false, silent = false) => {
    const userInfo = localStorage.getItem('userInfo');
    if (!user || user.role?.toLowerCase() !== 'admin' || !userInfo) return;
    const { token } = JSON.parse(userInfo || '{}');
    if (!token) return;

    if (!silent) {
      if (isRefresh || cachedUsers !== null || users.length > 0) setRefreshing(true);
      else setLoading(true);
    }
    try {
      console.log('[AdminUsers] 👥 Fetching user list...');
      const res = await api.get('/user/all');
      setUsers(res.data);
      cachedUsers = res.data;
      cachedUsersAt = Date.now();
    } catch {
      addToast('Failed to load users. Please try again.', 'error');
    } finally {
      if (!silent) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  const fetchStats = async () => {
    if (demoMode) {
      const demoStats = { totalUsers: 3, simpleUsers: 1, members: 1, admins: 1, blockedUsers: 0 };
      setStats(demoStats);
      cachedAdminStats = demoStats;
      cachedAdminStatsAt = Date.now();
      setLoadingStats(false);
      return;
    }
    const userInfo = localStorage.getItem('userInfo');
    if (!user || user.role?.toLowerCase() !== 'admin' || !userInfo) return;
    const { token } = JSON.parse(userInfo || '{}');
    if (!token) return;

    const hasCachedStats = cachedAdminStats !== null;
    if (!hasCachedStats) setLoadingStats(true);
    try {
      console.log('[AdminUsers] 📊 Fetching admin stats...');
      const res = await api.get('/admin/stats');
      setStats(res.data);
      cachedAdminStats = res.data;
      cachedAdminStatsAt = Date.now();
    } catch (err) {
      console.error("Failed to fetch stats", err);
    } finally {
      if (!hasCachedStats) setLoadingStats(false);
    }
  };

  // ── Actions ──
  const handlePromote = async (targetUser) => {
    if (demoMode) return;
    setRowLoading(prev => ({ ...prev, [targetUser._id]: true }));
    try {
      const res = await api.put(`/admin/promote-user/${targetUser._id}`);
      setUsers(prev => {
        const next = prev.map(u => u._id === res.data._id ? {
          ...u,
          role: res.data.role,
          status: res.data.status,
          canAccessChat: res.data.canAccessChat
        } : u);
        cachedUsers = next;
        return next;
      });
      fetchStats();
      addToast(`✓ ${targetUser.name} promoted to Member!`, 'success');
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to promote user.', 'error');
    } finally {
      setRowLoading(prev => ({ ...prev, [targetUser._id]: false }));
    }
  };

  const handleBlock = async (targetUser) => {
    if (demoMode) return;
    setRowLoading(prev => ({ ...prev, [targetUser._id]: true }));
    try {
      const res = await api.put(`/admin/block-user/${targetUser._id}`);
      setUsers(prev => {
        const next = prev.map(u => u._id === res.data._id ? { ...u, status: 'blocked' } : u);
        cachedUsers = next;
        return next;
      });
      fetchStats();
      addToast(`✓ ${targetUser.name} has been blocked.`, 'success');
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to block user.', 'error');
    } finally {
      setRowLoading(prev => ({ ...prev, [targetUser._id]: false }));
    }
  };

  const handleUnblock = async (targetUser) => {
    if (demoMode) return;
    setRowLoading(prev => ({ ...prev, [targetUser._id]: true }));
    try {
      const res = await api.put(`/admin/unblock-user/${targetUser._id}`);
      setUsers(prev => {
        const next = prev.map(u => u._id === res.data._id ? { ...u, status: 'active' } : u);
        cachedUsers = next;
        return next;
      });
      fetchStats();
      addToast(`✓ ${targetUser.name} has been unblocked.`, 'success');
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to unblock user.', 'error');
    } finally {
      setRowLoading(prev => ({ ...prev, [targetUser._id]: false }));
    }
  };

  const requestRoleChange = async (targetUser, newRole) => {
    if (demoMode) return;
    setRowLoading(prev => ({ ...prev, [targetUser._id]: true }));
    try {
      const res = await api.patch(`/user/${targetUser._id}/role`, { role: newRole });
      setUsers(prev => {
        const next = prev.map(u => u._id === res.data._id ? res.data : u);
        cachedUsers = next;
        return next;
      });
      fetchStats();
      if (res.data._id === user?._id) updateUserData({ role: res.data.role });
      addToast(`✓ ${targetUser.name} is now ${newRole}.`, 'success');
    } catch (err) {
      addToast(err.response?.data?.message || 'Action failed.', 'error');
    } finally {
      setRowLoading(prev => ({ ...prev, [targetUser._id]: false }));
    }
  };

  const requestConfirmation = (action, targetUser) => {
    if (demoMode) return;
    setPendingConfirmation({ action, targetUser });
  };

  const confirmPendingAction = async () => {
    if (demoMode) return;
    if (!pendingConfirmation) return;
    const { action, targetUser } = pendingConfirmation;
    if (rowLoading[targetUser._id]) return;
    if (action === 'block') {
      await handleBlock(targetUser);
    } else {
      await requestRoleChange(targetUser, action === 'make-admin' ? 'Admin' : 'Member');
    }
  };

  const handleToggleChat = async (targetUser) => {
    if (demoMode) return;
    const newStatus = !targetUser.canAccessChat;
    setRowLoading(prev => ({ ...prev, [targetUser._id]: true }));
    try {
      const res = await api.patch(`/user/${targetUser._id}/chat-access`, { canAccessChat: newStatus });
      setUsers(prev => {
        const next = prev.map(u => u._id === res.data._id ? { ...u, canAccessChat: res.data.canAccessChat } : u);
        cachedUsers = next;
        return next;
      });
      
      // If the admin is toggling THEIR OWN chat access, update globally
      if (res.data._id === user?._id) {
        updateUserData({ canAccessChat: res.data.canAccessChat });
      }

      addToast(`✓ Chat access ${newStatus ? 'granted' : 'revoked'} for ${targetUser.name}.`, 'success');
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to update chat access.', 'error');
    } finally {
      setRowLoading(prev => ({ ...prev, [targetUser._id]: false }));
    }
  };

  const filtered = users.filter(u => {
    const q = search.toLowerCase();
    const matchesSearch = u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    
    if (!matchesSearch) return false;

    if (filterRole === 'Blocked') {
      return u.status === 'blocked';
    }

    if (filterRole === 'All') {
      return true;
    }

    // Pending users may retain the member role while awaiting approval.
    if (filterRole === 'simpleUser') return (u.status === 'pending' || ['simpleuser', 'pending'].includes(u.role?.toLowerCase())) && u.status !== 'blocked';
    return u.role?.toLowerCase() === filterRole?.toLowerCase() && u.status !== 'blocked';
  });

  // ── Pagination (Max 5 users per page) ──
  const USERS_PER_PAGE = 10;
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, filterRole]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / USERS_PER_PAGE));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const startIndex = (currentPage - 1) * USERS_PER_PAGE;
  const paginatedUsers = filtered.slice(startIndex, startIndex + USERS_PER_PAGE);

  const getPageNumbers = () => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    if (currentPage <= 4) {
      return [1, 2, 3, 4, 5, '...', totalPages];
    }
    if (currentPage >= totalPages - 3) {
      return [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
  };

  // ── Action Buttons ──
  const ActionButton = ({ u }) => {
    const isSelf     = u._id === user?._id;
    const r          = u.role?.toLowerCase();
    const isAdmin    = r === 'admin';
    const isSimple   = r === 'simpleuser' || r === 'pending' || u.status === 'pending';
    const isBlocked  = u.status === 'blocked';
    const isLoading  = !!rowLoading[u._id];
    const isDemoLocked = demoMode;

    if (isSelf) return (
      <span className="text-xs italic text-slate-600 cursor-not-allowed">Your account</span>
    );

    if (isBlocked) return (
      <button
        disabled={isLoading || isDemoLocked}
        title={isDemoLocked ? 'Disabled in Demo Mode' : undefined}
        onClick={() => handleUnblock(u)}
        className={clsx("flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-bold rounded-xl bg-slate-800 text-emerald-400 border border-emerald-500/20 shadow-lg shadow-emerald-500/5 whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed sm:h-8 sm:px-2.5 sm:text-[13px] sm:gap-1.5", isDemoLocked && 'opacity-50 cursor-not-allowed')}
      >
        <CheckCircle2 className="w-3.5 h-3.5 sm:w-3.5 sm:h-3.5" />
        Restore Access
      </button>
    );

    if (isSimple) return (
      <div className="contents md:flex md:flex-wrap md:gap-1.5">
        <button
          disabled={isLoading || isDemoLocked}
          title={isDemoLocked ? 'Disabled in Demo Mode' : undefined}
          onClick={() => handlePromote(u)}
          className={clsx("inline-flex flex-1 md:flex-initial items-center justify-center gap-1 rounded-lg border border-slate-700 bg-transparent px-2 py-1.5 text-[11px] font-medium whitespace-nowrap text-emerald-400 hover:bg-slate-800 transition-colors disabled:opacity-60 disabled:cursor-not-allowed md:h-8 md:px-2.5 md:text-[13px] md:gap-1.5", isDemoLocked && 'opacity-50 cursor-not-allowed')}
        >
          <ArrowUpCircle className="h-3 w-3 shrink-0 md:h-3.5 md:w-3.5" />
          {u.status === 'pending' ? 'Approve' : 'Promote to Member'}
        </button>
        <button
          disabled={isLoading || isDemoLocked}
          title={isDemoLocked ? 'Disabled in Demo Mode' : undefined}
          onClick={() => requestConfirmation('block', u)}
          className={clsx("inline-flex flex-1 md:flex-initial items-center justify-center gap-1 rounded-lg border border-red-500/30 bg-transparent px-2 py-1.5 text-[11px] font-medium whitespace-nowrap text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-60 disabled:cursor-not-allowed md:h-8 md:px-2.5 md:text-[13px] md:gap-1.5", isDemoLocked && 'opacity-50 cursor-not-allowed')}
        >
          <XCircle className="h-3 w-3 shrink-0 md:h-3.5 md:w-3.5" />
          Block User
        </button>
      </div>
    );

    return isAdmin ? (
      <button
        disabled={isLoading || isDemoLocked}
        title={isDemoLocked ? 'Disabled in Demo Mode' : undefined}
        onClick={() => requestConfirmation('demote-admin', u)}
        className={clsx("flex items-center justify-center gap-1 w-full md:w-auto px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap rounded-xl bg-red-500/10 text-red-400 border border-red-500/20 disabled:opacity-60 disabled:cursor-not-allowed md:h-8 md:px-2.5 md:text-[13px] md:gap-1.5", isDemoLocked && 'opacity-50 cursor-not-allowed')}
      >
        <ShieldOff className="w-3 h-3 shrink-0 md:w-3.5 md:h-3.5" />
        Demote Admin
      </button>
    ) : (
      <div className="contents md:flex md:flex-wrap md:gap-1.5">
        <button
          disabled={isLoading || isDemoLocked}
          title={isDemoLocked ? 'Disabled in Demo Mode' : undefined}
          onClick={() => requestConfirmation('make-admin', u)}
          className={clsx("inline-flex flex-1 md:flex-initial items-center justify-center gap-1 rounded-lg border border-slate-700 bg-transparent px-2 py-1.5 text-[11px] font-medium whitespace-nowrap text-slate-200 hover:bg-slate-800 transition-colors disabled:opacity-60 disabled:cursor-not-allowed md:h-8 md:px-2.5 md:text-[13px] md:gap-1.5", isDemoLocked && 'opacity-50 cursor-not-allowed')}
        >
          <Shield className="h-3 w-3 shrink-0 md:h-3.5 md:w-3.5" />
          Make Admin
        </button>
        <button
          disabled={isLoading || isDemoLocked}
          title={isDemoLocked ? 'Disabled in Demo Mode' : undefined}
          onClick={() => requestConfirmation('block', u)}
          className={clsx("inline-flex flex-1 md:flex-initial items-center justify-center gap-1 rounded-lg border border-red-500/30 bg-transparent px-2 py-1.5 text-[11px] font-medium whitespace-nowrap text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-60 disabled:cursor-not-allowed md:h-8 md:px-2.5 md:text-[13px] md:gap-1.5", isDemoLocked && 'opacity-50 cursor-not-allowed')}
        >
          <XCircle className="h-3 w-3 shrink-0 md:h-3.5 md:w-3.5" />
          Block User
        </button>
      </div>
    );
  };

  const ChatAccessButton = ({ u }) => {
    const isSelf     = u._id === user?._id;
    const isAdmin    = u.role === 'Admin';
    const isPending  = u.role === 'Pending' || u.status === 'pending';
    const isRejected = u.role === 'Rejected';
    const isBlocked  = u.status === 'blocked';
    const isLoading  = !!rowLoading[u._id];

    if (isSelf || isAdmin || isPending || isRejected || isBlocked) return null; // Admins always have access, pending/rejected/blocked cannot chat yet

    return (
      <button
        disabled={isLoading || demoMode}
        title={demoMode ? 'Disabled in Demo Mode' : (u.canAccessChat ? 'Revoke chat access' : 'Allow chat access')}
        onClick={() => handleToggleChat(u)}
        className={clsx("inline-flex flex-1 md:flex-initial items-center justify-center gap-1 rounded-lg border border-slate-700 bg-transparent px-2 py-1.5 text-[11px] font-medium whitespace-nowrap text-slate-200 hover:bg-slate-800 transition-colors disabled:opacity-60 disabled:cursor-not-allowed md:h-8 md:px-2.5 md:text-[13px] md:gap-1.5", demoMode && 'opacity-50 cursor-not-allowed')}
      >
        <MessageSquare className="h-3 w-3 shrink-0 md:h-3.5 md:w-3.5" />
        {u.canAccessChat ? "Revoke Chat" : "Allow Chat"}
      </button>
    );
  };

  const confirmationDetails = pendingConfirmation ? {
    'make-admin': {
      title: 'Promote to Admin?',
      message: `Grant full admin privileges to ${pendingConfirmation.targetUser.name}? They will be able to manage tasks and team roles.`,
      confirmLabel: 'Make Admin',
      confirmClass: 'bg-emerald-600 hover:bg-emerald-500',
    },
    'demote-admin': {
      title: 'Demote to Member?',
      message: `Remove admin privileges from ${pendingConfirmation.targetUser.name}? They will only have standard member access.`,
      confirmLabel: 'Demote',
      confirmClass: 'bg-amber-600 hover:bg-amber-500',
    },
    block: {
      title: 'Block User?',
      message: `Revoke workspace access for ${pendingConfirmation.targetUser.name}? They will no longer be able to log in or view tasks.`,
      confirmLabel: 'Block User',
      confirmClass: 'bg-rose-600 hover:bg-rose-500',
    },
  }[pendingConfirmation.action] : null;
  const isConfirmationLoading = pendingConfirmation
    ? !!rowLoading[pendingConfirmation.targetUser._id]
    : false;

  return (
    <>
      <Toast toasts={toasts} removeToast={removeToast} />

      {pendingConfirmation && confirmationDetails && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={(event) => {
            if (event.target === event.currentTarget && !isConfirmationLoading) setPendingConfirmation(null);
          }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="user-action-confirm-title"
            aria-describedby="user-action-confirm-message"
            className="w-full max-w-md rounded-2xl border border-slate-700/70 bg-slate-900 p-6 shadow-2xl"
          >
            <h2 id="user-action-confirm-title" className="text-lg font-bold text-white">
              {confirmationDetails.title}
            </h2>
            <p id="user-action-confirm-message" className="mt-2 text-sm leading-relaxed text-slate-400">
              {confirmationDetails.message}
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={isConfirmationLoading}
                onClick={() => setPendingConfirmation(null)}
                className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-300 transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isConfirmationLoading}
                onClick={confirmPendingAction}
                className={clsx(
                  'rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                  confirmationDetails.confirmClass
                )}
              >
                {isConfirmationLoading ? 'Updating...' : confirmationDetails.confirmLabel}
              </button>
            </div>
          </section>
        </div>
      )}

      <div className="min-h-screen sm:h-screen bg-slate-900 text-white flex flex-col sm:flex-row sm:overflow-hidden relative overflow-x-hidden">

        {/* Subtle Green Ambient Glows - Top-Left & Bottom-Right */}
        <div className="pointer-events-none fixed -top-32 -left-32 w-80 sm:w-[480px] h-80 sm:h-[480px] bg-emerald-500/10 rounded-full blur-3xl z-0" />
        <div className="pointer-events-none fixed -bottom-32 -right-32 w-80 sm:w-[480px] h-80 sm:h-[480px] bg-emerald-500/10 rounded-full blur-3xl z-0" />

        <main className="flex-1 sm:overflow-y-auto no-scrollbar min-h-screen sm:h-full pt-40 sm:pt-0 relative z-10" style={{ marginLeft: 'var(--taskpilot-sidebar-w, 0px)' }}>
          <div className="p-4 sm:p-12 max-w-7xl mx-auto w-full">

            {/* Header Section */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-8 gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-3">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                    User Management
                  </h1>
                </div>
                <p className="text-xs sm:text-sm text-slate-400 font-medium ml-1">
                  Manage roles, permissions, and platform access for your entire organization.
                </p>
              </div>
              
              <RefreshButton
                onClick={() => { fetchUsers(true); fetchStats(); }}
                disabled={refreshing}
                ariaLabel="Refresh user list"
              />
            </div>

             {/* Stats Overview */}
            <div className={clsx('grid grid-cols-2 lg:grid-cols-5 gap-2 sm:gap-4 mb-8', !isStatsLoading && contentFadeClass)}>
              {isStatsLoading ? (
                <>
                  <AdminStatsSkeletonCard />
                  <AdminStatsSkeletonCard />
                  <AdminStatsSkeletonCard />
                  <AdminStatsSkeletonCard />
                  <AdminStatsSkeletonCard />
                </>
              ) : (
                [{ label: 'Total Users', val: stats.totalUsers, color: 'slate' },
                  { label: 'Pending User', val: stats.simpleUsers, color: 'yellow' },
                  { label: 'Team Members', val: stats.members, color: 'blue' },
                  { label: 'Admins', val: stats.admins, color: 'emerald' },
                  { label: 'Blocked', val: stats.blockedUsers, color: 'red' }
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="bg-slate-800/50 border border-slate-700/40 p-2.5 sm:p-5 rounded-xl sm:rounded-2xl"
                  >
                    <div>
                      <p className={clsx(
                        "text-xl sm:text-3xl font-bold",
                        stat.color === 'slate' ? 'text-white' : 
                        stat.color === 'yellow' ? 'text-yellow-300' :
                        stat.color === 'red' ? 'text-red-400' :
                        stat.color === 'emerald' ? 'text-emerald-400' : 
                        stat.color === 'blue' ? 'text-blue-300' : 'text-white'
                      )}>{stat.val}</p>
                      <p className="text-[10px] sm:text-xs font-medium text-slate-500 uppercase tracking-wide">{stat.label}</p>
                    </div>
                  </div>
                ))
              )}
            </div>

            {demoMode && (
              <div className="mb-4 flex items-center gap-2.5 bg-amber-500/5 border border-amber-500/20 text-slate-300 rounded-xl px-4 py-3 text-sm">
                <Lock className="w-4 h-4 shrink-0 text-amber-400" />
                <p>Demo Mode: User management is read-only to preserve default roles and access for all visitors.</p>
              </div>
            )}

            {/* Filters & Actions Bar */}
            <div className="bg-slate-900 border border-slate-700/50 p-3 rounded-2xl mb-5 flex flex-col md:flex-row gap-3 items-center">
              <div className="relative flex-1 w-full">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type="text"
                  placeholder="Filter by name, email, or role..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="w-full h-9 bg-slate-800 border border-slate-700/50 rounded-xl pl-10 pr-4 text-sm font-medium text-slate-200 placeholder-slate-500 outline-none focus:border-slate-500/50 sm:h-11"
                />
              </div>
              <div className="flex p-1 bg-slate-900/50 border border-slate-700/50 rounded-xl w-full md:w-auto overflow-x-auto no-scrollbar">
                {['All', 'simpleUser', 'member', 'admin', 'Blocked'].map(r => (
                  <button
                    key={r}
                    onClick={() => setFilterRole(r)}
                    className={clsx(
                      'flex-1 md:flex-none px-2.5 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap border sm:px-4 sm:py-1.5 sm:text-sm',
                      filterRole === r
                        ? r === 'All' ? 'bg-slate-800 text-white border-slate-700 shadow-lg' :
                          r === 'simpleUser' ? 'bg-amber-500/20 text-amber-300 border-amber-500/30 shadow-lg shadow-amber-500/10' :
                          r === 'member' ? 'bg-sky-500/20 text-sky-300 border-sky-500/30 shadow-lg shadow-sky-500/10' :
                          r === 'admin' ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30 shadow-lg shadow-emerald-500/10' :
                          r === 'Blocked' ? 'bg-red-500/20 text-red-400 border-red-500/30 shadow-lg shadow-red-500/10' :
                          'bg-slate-800 text-white'
                        : 'text-slate-500 border-transparent'
                    )}
                  >
                    {r === 'simpleUser' ? 'Pending' : r.charAt(0).toUpperCase() + r.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            {/* ── Desktop Table ── */}
            <div className="hidden md:block bg-slate-900 border border-slate-700/50 rounded-3xl overflow-hidden backdrop-blur-md">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-900 border-b border-slate-700/50">
                      <th className="px-4 py-3 text-[10px] font-bold text-slate-500 uppercase tracking-widest">#</th>
                      <th className="px-4 py-3 text-[10px] font-bold text-slate-500 uppercase tracking-widest">Profile</th>
                      <th className="w-48 sm:min-w-[110px] px-4 py-3 text-[10px] font-bold text-slate-500 uppercase tracking-widest">Role</th>
                      <th className="w-auto px-4 py-3 text-[10px] font-bold text-slate-500 uppercase tracking-widest text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className={clsx('divide-y divide-slate-700/30', !loading && contentFadeClass)}>
                    {loading ? (
                      Array.from({ length: USERS_PER_PAGE }, (_, index) => (
                        <UserRowSkeleton key={`row-${index}`} />
                      ))
                    ) : filtered.length === 0 ? (
                      <tr>
                        <td colSpan="4" className="py-24 text-center">
                          <div className="flex flex-col items-center gap-2">
                             <div className="p-4 bg-slate-800/50 rounded-full mb-2">
                               <Users className="w-8 h-8 text-slate-600" />
                             </div>
                             <p className="text-slate-400 font-medium">No results found</p>
                             <p className="text-slate-600 text-sm">Try adjusting your filters or search query.</p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      paginatedUsers.map((u, idx) => {
                        return (
                          <tr key={u._id} className="border-b border-slate-700/30">
                            <td className="px-4 py-2.5">
                              <span className="text-xs font-medium text-slate-600">
                                {String(startIndex + idx + 1).padStart(2, '0')}
                              </span>
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-3">
                                <UserAvatar
                                  user={u}
                                  size="xl"
                                  shapeClassName="rounded-full"
                                  className="relative"
                                  photoClassName={getRoleDetails(u.role).avatarClass}
                                />
                                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                  <div className="flex items-center gap-2">
                                    <p className="text-sm font-bold text-white truncate uppercase tracking-tight">
                                      {u.name}
                                    </p>
                                    {u._id === user?._id && (
                                      <span className="px-2 py-0.5 bg-blue-500/10 text-blue-400 border border-blue-500/20 rounded-md text-[9px] font-black uppercase">You</span>
                                    )}
                                  </div>
                                  <p className="truncate text-xs font-medium text-slate-500">{u.email}</p>
                                  </div>
                                </div>
                              </td>
                            <td className="w-48 px-4 py-2.5">
                              <div className="flex items-center gap-2">
                                <RoleBadge role={u.role} />
                                <StatusBadge status={u.status} role={u.role} />
                              </div>
                            </td>
                            <td className="w-auto px-4 py-2.5">
                              <div className="flex items-center justify-end gap-2" title={demoMode ? 'Disabled in Demo Mode' : undefined}>
                                <ChatAccessButton u={u} />
                                <ActionButton u={u} />
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* ── Mobile Card List ── */}
            <div className={clsx('md:hidden space-y-3', !loading && contentFadeClass)}>
              {loading ? (
              Array.from({ length: USERS_PER_PAGE }, (_, index) => (
                <UserCardSkeleton key={`card-${index}`} />
              ))
              ) : filtered.length === 0 ? (
                <div className="text-center py-12 text-slate-500 text-sm">
                  {search || filterRole !== 'All' ? 'No users match your filter.' : 'No users found.'}
                </div>
              ) : (
                paginatedUsers.map((u) => {
                  const isSelf  = u._id === user?._id;
                  return (
                    <div
                      key={u._id}
                      className="min-w-0 bg-slate-800/30 border border-slate-700/40 rounded-2xl p-3 sm:p-4 space-y-3 shadow-md"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <UserAvatar
                          user={u}
                          size="lg"
                          shapeClassName="rounded-full"
                          className="relative shrink-0 sm:size-xl"
                          photoClassName={getRoleDetails(u.role).avatarClass}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <p className="truncate text-sm sm:text-base font-bold text-white uppercase tracking-tight">{u.name}</p>
                            {isSelf && (
                              <span className="px-1.5 py-0.5 bg-blue-500/10 text-blue-400 border border-blue-500/20 rounded-md text-[10px] font-black uppercase">You</span>
                            )}
                          </div>
                          <p className="text-xs sm:text-sm text-slate-500 font-medium truncate">{u.email}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <RoleBadge role={u.role} />
                        <StatusBadge status={u.status} role={u.role} />
                      </div>

                      <div className="flex items-center gap-1.5 w-full pt-1" title={demoMode ? 'Disabled in Demo Mode' : undefined}>
                        <ChatAccessButton u={u} />
                        <ActionButton u={u} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* ── Pagination Controls (Max 10 Users Per Page) ── */}
            {!loading && totalPages > 1 && (
              <div className="flex items-center justify-center mt-6 pt-5 border-t border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 sm:px-3 sm:py-1.5 sm:text-sm"
                  >
                    <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span className="hidden sm:inline">Previous</span>
                  </button>

                  {getPageNumbers().map((p, idx) =>
                    p === '...' ? (
                      <span key={`dots-${idx}`} className="px-1.5 text-xs text-slate-500 font-bold select-none sm:px-2">
                        ...
                      </span>
                    ) : (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setCurrentPage(p)}
                        className={clsx(
                          "w-8 h-8 rounded-lg text-xs font-bold border sm:w-9 sm:h-9 sm:text-sm",
                          currentPage === p
                            ? "bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-600/20"
                            : "bg-slate-800 text-slate-300 border-slate-700"
                        )}
                      >
                        {p}
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    disabled={currentPage === totalPages}
                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 sm:px-3 sm:py-1.5 sm:text-sm"
                  >
                    <span className="hidden sm:inline">Next</span>
                    <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </button>
                </div>
              </div>
            )}

            {users.length > 0 && !loading && (
              <p className="mt-8 text-center text-xs font-semibold text-slate-600 uppercase tracking-widest opacity-60">
                Administrative changes reflect on next user session
              </p>
            )}
          </div>
        </main>
      </div>

    </>
  );
}
