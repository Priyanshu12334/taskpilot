import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, Shield, Users } from 'lucide-react';
import clsx from 'clsx';
import api from '../services/api';
import Sidebar from '../components/Sidebar';
import UserAvatar, { getRoleStyle } from '../components/UserAvatar';
import { useAuth } from '../context/AuthContext';

const USERS_PER_PAGE = 10;
const CACHE_STALE_TIME_MS = 60_000;
const FILTERS = ['All', 'Admin', 'Member'];
let cachedForUserId = null;
let cachedMembers = null;
let cachedMembersAt = 0;
const contentFadeClass = 'transition-opacity duration-150 animate-[content-fade-in_150ms_ease-out_both] motion-reduce:animate-none';

function getFilterTabClassName(filter, isActive) {
  if (filter === 'All') {
    return isActive ? 'bg-slate-800 text-white' : 'text-white hover:bg-slate-800/60';
  }
  if (filter === 'Admin') {
    return isActive ? 'bg-emerald-700 text-white' : 'text-white hover:bg-slate-800/60';
  }
  return isActive ? 'bg-blue-600 text-white' : 'text-white hover:bg-slate-800/60';
}

function getFilterTabStyle(filter, isActive) {
  if (filter === 'Member' && isActive) return { backgroundColor: '#2563eb' };
  return undefined;
}

function RoleBadge({ role }) {
  const isAdmin = role?.toLowerCase() === 'admin';
  const Icon = isAdmin ? Shield : Users;
  const roleStyle = getRoleStyle(role);
  const badgeStyle = roleStyle === 'bg-blue-600 border border-blue-400 text-white'
    ? { backgroundColor: '#2563eb', borderColor: '#60a5fa' }
    : undefined;

  return (
    <span className={clsx(
      'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium text-white sm:text-xs',
      roleStyle
    )} style={badgeStyle}>
      <Icon className="h-3.5 w-3.5" />
      {isAdmin ? 'Admin' : 'Member'}
    </span>
  );
}

function MemberName({ member, currentUserId }) {
  const isCurrentUser = String(member._id) === String(currentUserId);

  return (
    <div className="flex min-w-0 items-center gap-2">
      <p className="truncate text-xs font-medium text-slate-100 sm:text-sm">{member.name}</p>
      {isCurrentUser && (
        <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
          You
        </span>
      )}
    </div>
  );
}

function MemberAvatar({ member }) {
  return (
    <UserAvatar
      user={{ ...member, profilePhotoUrl: member.image || '' }}
      size="team"
      shapeClassName="rounded-full"
    />
  );
}

function TeamSkeletonBlock({ className = '' }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-lg bg-slate-800/60 transition-opacity duration-150 ${className}`} />;
}

function TeamTableSkeletonRow() {
  return (
    <tr aria-hidden="true">
      <td className="px-4 py-3"><TeamSkeletonBlock className="h-3 w-4" /></td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <TeamSkeletonBlock className="h-10 w-10 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <TeamSkeletonBlock className="h-4 w-32 max-w-full" />
            <TeamSkeletonBlock className="h-3 w-20" />
          </div>
        </div>
      </td>
      <td className="px-4 py-3"><TeamSkeletonBlock className="h-6 w-20 rounded-full" /></td>
    </tr>
  );
}

function TeamCardSkeleton() {
  return (
    <article aria-hidden="true" className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <TeamSkeletonBlock className="h-3 w-5 shrink-0" />
        <TeamSkeletonBlock className="h-10 w-10 shrink-0 rounded-full" />
        <TeamSkeletonBlock className="h-4 w-28 max-w-full" />
      </div>
      <TeamSkeletonBlock className="h-6 w-16 shrink-0 rounded-full" />
    </article>
  );
}

export default function Team() {
  const { user } = useAuth();
  if (cachedForUserId !== user?._id) {
    cachedForUserId = user?._id;
    cachedMembers = null;
    cachedMembersAt = 0;
  }

  const [members, setMembers] = useState(cachedMembers || []);
  const [loading, setLoading] = useState(cachedMembers === null);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    let isMounted = true;
    const requestUserId = user?._id;
    const hasCachedMembers = cachedMembers !== null;
    setLoading(!hasCachedMembers);
    setLoadError('');
    if (hasCachedMembers && Date.now() - cachedMembersAt < CACHE_STALE_TIME_MS) {
      return () => {
        isMounted = false;
      };
    }

    const fetchTeam = async () => {
      try {
        const response = await api.get('/team');
        if (!Array.isArray(response.data)) {
          throw new Error('Invalid team response');
        }
        if (cachedForUserId === requestUserId) {
          cachedMembers = response.data;
          cachedMembersAt = Date.now();
        }
        if (isMounted) setMembers(response.data);
      } catch (error) {
        if (isMounted && cachedMembers === null) {
          console.error('Failed to load team members:', error);
          setLoadError(error.response?.data?.message || 'Unable to load the team. Please try again later.');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchTeam();
    return () => {
      isMounted = false;
    };
  }, [user?._id]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, activeFilter]);

  const filteredMembers = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return members.filter((member) => {
      const matchesName = member.name?.toLowerCase().includes(normalizedSearch);
      const matchesRole = activeFilter === 'All'
        || member.role?.toLowerCase() === activeFilter.toLowerCase();
      return matchesName && matchesRole;
    });
  }, [members, search, activeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredMembers.length / USERS_PER_PAGE));
  const pageMembers = filteredMembers.slice(
    (currentPage - 1) * USERS_PER_PAGE,
    currentPage * USERS_PER_PAGE
  );
  const pageNumbers = totalPages <= 7
    ? Array.from({ length: totalPages }, (_, index) => index + 1)
    : currentPage <= 4
      ? [1, 2, 3, 4, 5, '...', totalPages]
      : currentPage >= totalPages - 3
        ? [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages]
        : [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
  const firstVisible = filteredMembers.length ? (currentPage - 1) * USERS_PER_PAGE + 1 : 0;
  const lastVisible = Math.min(currentPage * USERS_PER_PAGE, filteredMembers.length);

  const renderListMessage = () => {
    if (loading) return 'Loading team...';
    if (loadError) return loadError;
    return 'No team members found.';
  };

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-[#0b0b0b] text-white sm:h-screen sm:flex-row sm:overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(ellipse_at_bottom_right,rgba(16,185,129,0.18),transparent_55%),radial-gradient(ellipse_at_top_left,rgba(16,185,129,0.07),transparent_50%)]"
      />
      <Sidebar />
      <main className="relative z-10 min-h-screen flex-1 pt-20 sm:h-full sm:min-h-0 sm:overflow-y-auto sm:pt-0" style={{ marginLeft: 'var(--taskpilot-sidebar-w, 0px)' }}>
        <div className="w-full max-w-5xl p-4 sm:p-8 lg:p-12">
          <header className="mb-6">
            <h1 className="text-xl font-bold tracking-tight text-white sm:text-3xl">Team</h1>
            <p className="mt-1 text-xs text-slate-400 sm:text-sm">People in your workspace.</p>
          </header>

          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 shadow-xl sm:p-6">
            <div className="mb-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <label className="relative block w-full md:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by name"
                  aria-label="Search team by name"
                  className="h-10 w-full rounded-lg border border-slate-700/60 bg-slate-900/60 pl-9 pr-3 text-sm text-white outline-none transition-colors placeholder:text-slate-500 focus:border-emerald-500/60 focus:ring-2 focus:ring-emerald-500/20"
                />
              </label>

              <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/60 p-1" role="tablist" aria-label="Filter team by role">
                {FILTERS.map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    role="tab"
                    aria-selected={activeFilter === filter}
                    onClick={() => setActiveFilter(filter)}
                    className={clsx(
                      'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-150',
                      getFilterTabClassName(filter, activeFilter === filter)
                    )}
                    style={getFilterTabStyle(filter, activeFilter === filter)}
                  >
                    {filter}
                  </button>
                ))}
              </div>
            </div>

            <div className="hidden overflow-hidden rounded-xl border border-slate-800 md:block" aria-busy={loading}>
              <table className="w-full table-fixed text-left">
                <thead className="bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="w-16 px-4 py-3 font-semibold">#</th>
                    <th className="px-4 py-3 font-semibold">Name</th>
                    <th className="w-40 px-4 py-3 font-semibold">Role</th>
                  </tr>
                </thead>
                <tbody className={clsx('divide-y divide-slate-800', !loading && contentFadeClass)}>
                  {loading && Array.from({ length: 6 }, (_, index) => (
                    <TeamTableSkeletonRow key={`team-row-${index}`} />
                  ))}
                  {!loading && !loadError && pageMembers.map((member, index) => (
                    <tr key={member._id} className="transition-colors hover:bg-white/[0.02]">
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {(currentPage - 1) * USERS_PER_PAGE + index + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <MemberAvatar member={member} />
                          <MemberName member={member} currentUserId={user?._id} />
                        </div>
                      </td>
                      <td className="px-4 py-3"><RoleBadge role={member.role} /></td>
                    </tr>
                  ))}
                  {!loading && loadError && (
                    <tr><td colSpan={3} className="px-4 py-12 text-center text-xs text-slate-400 sm:text-sm">{renderListMessage()}</td></tr>
                  )}
                  {!loading && !loadError && pageMembers.length === 0 && (
                    <tr><td colSpan={3} className="px-4 py-12 text-center text-xs text-slate-500 sm:text-sm">{renderListMessage()}</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className={clsx('space-y-2 md:hidden', !loading && contentFadeClass)}>
              {loading && Array.from({ length: 6 }, (_, index) => (
                <TeamCardSkeleton key={`team-card-${index}`} />
              ))}
              {!loading && !loadError && pageMembers.map((member, index) => (
                <article key={member._id} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="w-5 shrink-0 text-[11px] text-slate-500">
                      {(currentPage - 1) * USERS_PER_PAGE + index + 1}
                    </span>
                    <MemberAvatar member={member} />
                    <MemberName member={member} currentUserId={user?._id} />
                  </div>
                  <RoleBadge role={member.role} />
                </article>
              ))}
              {!loading && loadError && (
                <p className="py-12 text-center text-xs text-slate-400 sm:text-sm">{renderListMessage()}</p>
              )}
              {!loading && !loadError && pageMembers.length === 0 && (
                <p className="py-12 text-center text-xs text-slate-500 sm:text-sm">{renderListMessage()}</p>
              )}
            </div>

          </section>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">
              {firstVisible}-{lastVisible} of {filteredMembers.length} people
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
              <button
                type="button"
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                disabled={totalPages <= 1 || currentPage === 1}
                aria-label="Previous page"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 px-2.5 text-xs text-slate-300 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>
              <div className="flex items-center gap-1">
                {pageNumbers.map((page, index) => page === '...'
                  ? <span key={`ellipsis-${index}`} className="px-1 text-xs text-slate-500">…</span>
                  : (
                    <button
                      key={page}
                      type="button"
                      onClick={() => setCurrentPage(page)}
                      aria-label={`Page ${page}`}
                      aria-current={currentPage === page ? 'page' : undefined}
                      className={clsx(
                        'h-8 min-w-8 rounded-lg px-2 text-xs transition-colors',
                        currentPage === page
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                      )}
                    >
                      {page}
                    </button>
                  )
                )}
              </div>
              <button
                type="button"
                onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                disabled={totalPages <= 1 || currentPage === totalPages}
                aria-label="Next page"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 px-2.5 text-xs text-slate-300 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
