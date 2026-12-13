import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { useLocation, useNavigate } from 'react-router-dom';
import { Loader2, Plus, Edit2, Trash2, Check, Save, User, AlertTriangle, X, History, Clock, RefreshCw, ChevronDown, CheckCircle2, CheckCircle2 as CircleCheck, UserPlus, MessageSquare, Send, LayoutGrid, Calendar, Sparkles, ChevronLeft, ChevronRight, CheckSquare, ListTodo, ArrowRight, LogOut } from 'lucide-react';
import api, { isColdStartError } from '../services/api';
import { socket } from '../socket';
import clsx from 'clsx';
import UserAvatar from '../components/UserAvatar';
import RoleBadge from '../components/RoleBadge';
import RefreshButton from '../components/RefreshButton';
import LogoutOverlay from '../components/LogoutOverlay';
import ConfirmLogoutModal from '../components/ConfirmLogoutModal';
import { performInstantDemoLogout } from '../utils/demoLogout';
import AvatarStack from '../components/AvatarStack';
import AssigneeMultiSelect from '../components/AssigneeMultiSelect';
import PendingApprovalBanner from '../components/PendingApprovalBanner';
import Loader from '../components/Loader';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import TaskProgressBar from '../components/TaskProgressBar';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { getRoleDetails, isApprovalPending } from '../utils/roleUtils';
import { readDemoData, markDemoModified } from '../utils/demoSession';

dayjs.extend(relativeTime);

const formatFullDateTime = (timestamp) => {
  if (!timestamp) return 'Date unavailable';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  }).format(date);
};

const getNewestFirstActivity = (activityLog = []) => activityLog
  .map((log, index) => ({ log, index, timestamp: log.timestamp ? new Date(log.timestamp).getTime() : Number.NaN }))
  .sort((a, b) => {
    const aHasTimestamp = Number.isFinite(a.timestamp);
    const bHasTimestamp = Number.isFinite(b.timestamp);
    if (aHasTimestamp && bHasTimestamp) return b.timestamp - a.timestamp;
    if (aHasTimestamp !== bHasTimestamp) return aHasTimestamp ? -1 : 1;
    return b.index - a.index;
  })
  .map(({ log }) => log);

const formatActivityAction = (action = '') => action
  ? `${action.charAt(0).toLowerCase()}${action.slice(1)}`
  : 'updated the task';

const getDisplayActivityAction = (log) => {
  const action = log.action || log.message || '';
  return action.startsWith('Assignees updated:')
    ? action
    : formatActivityAction(action);
};

const formatRoleLabel = (role) => {
  if (!role) return 'Member';
  return role.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\b\w/g, character => character.toUpperCase());
};

const getActivityRoleLabel = (log) => {
  const role = log.userId && typeof log.userId === 'object' ? log.userId.role : '';
  return formatRoleLabel(role);
};

const getActivityAssignees = (log) => (Array.isArray(log.assignedTo) ? log.assignedTo : [])
  .map((assignee, index) => ({
    _id: assignee.userId?.toString?.() || `${assignee.name}-${index}`,
    name: assignee.name || 'Unknown user',
    profilePhotoUrl: assignee.profilePhotoUrl || '',
    role: assignee.role,
    status: assignee.status
  }));

const formatActivityTime = (timestamp) => {
  if (!timestamp || !Number.isFinite(new Date(timestamp).getTime())) return '';
  return dayjs(timestamp).fromNow();
};

const formatAssignedDate = (timestamp) => {
  if (!timestamp || !Number.isFinite(new Date(timestamp).getTime())) return 'Date unavailable';
  const date = new Date(timestamp);
  const time = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit'
  }).format(date);
  if (date.toDateString() === new Date().toDateString()) return `Today, ${time}`;
  const dateLabel = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(date);
  return `${dateLabel}, ${time}`;
};

const AssignedBy = ({ task, showDate = false }) => {
  const assignedBy = task.assignedBy && typeof task.assignedBy === 'object'
    ? { ...(task.user && typeof task.user === 'object' ? task.user : {}), ...task.assignedBy }
    : task.user;
  const assignedAt = task.assignedAt || task.createdAt;

  return (
    <div className={clsx(
      "flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-x-8 gap-y-1",
      !showDate && "mt-2"
    )}>
      <div className="flex min-w-0 items-center gap-2">
        <span className="text-xs text-slate-300 font-medium shrink-0">Assigned by:</span>
        <UserAvatar
          user={assignedBy?.name ? assignedBy : { name: 'Unknown user' }}
          size="sm"
          className="shrink-0"
        />
        <span className="min-w-0 truncate max-w-[180px] sm:max-w-none text-xs text-white font-semibold sm:text-sm">
          {assignedBy?.name || 'Unknown user'}
        </span>
      </div>
      {showDate && (
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground sm:text-sm">Assigned on:</span>
          <span className="text-xs text-slate-200 sm:text-sm" title={formatFullDateTime(assignedAt)}>
            {formatAssignedDate(assignedAt)}
          </span>
        </div>
      )}
    </div>
  );
};

// ─── Pending User Onboarding Tutorial Component ──────────
const tutorialSteps = [
  {
    step: 1,
    title: 'Register',
    subtitle: 'Account Creation',
    description: 'Your account was created with Pending User access.',
    icon: UserPlus,
    badgeColor: 'bg-cyan-500/10 border-cyan-500/20 text-cyan-400',
    iconColor: 'text-cyan-400',
    iconBg: 'bg-cyan-500/10 border-cyan-500/20',
  },
  {
    step: 2,
    title: 'Admin Review',
    subtitle: 'Account Verification',
    description: 'Your account is awaiting administrator review. For faster access, contact the admin through Contact Us.',
    icon: Clock,
    badgeColor: 'bg-amber-500/10 border-amber-500/20 text-amber-400',
    iconColor: 'text-amber-400',
    iconBg: 'bg-amber-500/10 border-amber-500/20',
  },
  {
    step: 3,
    title: 'Access Granted',
    subtitle: 'Role Assignment',
    description: "You may be approved as a Member or Admin, depending on the administrator's decision.",
    icon: CheckCircle2,
    badgeColor: 'bg-purple-500/10 border-purple-500/20 text-purple-400',
    iconColor: 'text-purple-400',
    iconBg: 'bg-purple-500/10 border-purple-500/20',
  },
  {
    step: 4,
    title: 'Start Working',
    subtitle: 'Full Authorization',
    description: 'Once approved, the admin can assign Member or Admin access, unlocking the features and permissions for your role. Team chat will also become available.',
    icon: CheckSquare,
    badgeColor: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400',
    iconColor: 'text-emerald-400',
    iconBg: 'bg-emerald-500/10 border-emerald-500/20',
  },
];

function PendingUserTutorial() {
  const [currentStep, setCurrentStep] = useState(1);

  const step = tutorialSteps[currentStep];
  const StepIcon = step.icon;

  const handleNext = () => {
    if (currentStep < tutorialSteps.length - 1) {
      setCurrentStep(prev => prev + 1);
    }
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      setCurrentStep(prev => prev - 1);
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-700/50 rounded-2xl p-5 sm:p-8 mb-12 shadow-xl relative overflow-hidden">
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 pb-6 border-b border-slate-800 gap-4">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight mb-1">What happens next</h2>
          <p className="text-xs sm:text-sm text-slate-400 font-medium">
            Follow these 4 simple steps to understand how TaskPilot access works.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto bg-slate-800/80 border border-slate-700/60 px-3 py-1.5 rounded-xl">
          <span className="text-xs font-bold text-slate-200">Step {currentStep + 1}</span>
          <span className="text-xs font-semibold text-slate-500">/</span>
          <span className="text-xs font-bold text-slate-400">4</span>
        </div>
      </div>

      {/* Step Tracker Pills Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-8 relative">
        {tutorialSteps.map((s, idx) => {
          const isActive = idx === currentStep;
          const isCompleted = idx < currentStep;

          return (
            <button
              key={s.step}
              type="button"
              onClick={() => setCurrentStep(idx)}
              className={clsx(
                "flex flex-row items-center justify-start sm:justify-center gap-1.5 sm:gap-2 px-2.5 py-2 sm:px-3 sm:py-2.5 rounded-xl border text-[11px] sm:text-xs font-bold transition-all duration-300 w-full min-w-0",
                isActive
                  ? "bg-slate-800 border-slate-600 text-white shadow-md shadow-black/20 scale-[1.01]"
                  : isCompleted
                  ? "bg-slate-800/60 border-slate-700/60 text-slate-300 hover:bg-slate-800 hover:text-white"
                  : "bg-slate-800/30 border-slate-800 text-slate-500 hover:text-slate-400 hover:bg-slate-800/50"
              )}
            >
              <div
                className={clsx(
                  "w-5 h-5 sm:w-[18px] sm:h-[18px] rounded-full flex items-center justify-center text-[10px] sm:text-[9.5px] font-extrabold shrink-0 transition-all",
                  isActive
                    ? "bg-white text-slate-950 font-black"
                    : isCompleted
                    ? "bg-slate-700 text-slate-300"
                    : "bg-slate-800 text-slate-500"
                )}
              >
                {isCompleted ? <Check className="w-3 h-3 sm:w-2.5 sm:h-2.5 text-slate-300" /> : s.step}
              </div>
              <span className="truncate text-[11px] sm:text-xs leading-none">{s.title}</span>
            </button>
          );
        })}
      </div>

      {/* Main Step Display Card with Animation */}
      <div
        key={currentStep}
        className="bg-slate-800/40 border border-slate-700/40 rounded-2xl p-6 sm:p-8 mb-8 animate-in fade-in slide-in-from-right-4 duration-300"
      >
        <div className="flex flex-col sm:flex-row items-start gap-4 sm:gap-6">
          {/* Desktop Icon Box */}
          <div className={clsx(
            "hidden sm:flex w-12 h-12 border rounded-xl items-center justify-center shrink-0 shadow-lg shadow-black/20",
            step.iconBg
          )}>
            <StepIcon className={clsx("w-6 h-6", step.iconColor)} />
          </div>

          <div className="flex-1 w-full">
            {/* Mobile Icon + Subtitle Badge Row */}
            <div className="flex sm:hidden items-center gap-2.5 mb-3">
              <div className={clsx("w-8 h-8 border rounded-lg flex items-center justify-center shrink-0", step.iconBg)}>
                <StepIcon className={clsx("w-4 h-4", step.iconColor)} />
              </div>
              <span className={clsx("text-[11px] font-bold uppercase tracking-wider border px-2.5 py-0.5 rounded-md", step.badgeColor)}>
                {step.subtitle}
              </span>
            </div>

            {/* Desktop Subtitle Badge */}
            <div className="hidden sm:flex items-center gap-2 mb-1">
              <span className={clsx("text-[11px] font-bold uppercase tracking-wider border px-2.5 py-0.5 rounded-md", step.badgeColor)}>
                {step.subtitle}
              </span>
            </div>

            <h3 className="text-xl sm:text-xl font-extrabold text-white mb-2">
              Step {step.step} — {step.title}
            </h3>
            <p className="text-slate-500 text-[11px] sm:text-xs leading-relaxed max-w-3xl font-medium">
              {step.step === 1 ? step.description : `"${step.description}"`}
            </p>
          </div>
        </div>
      </div>

      {/* Navigation Controls Footer */}
      <div className="flex items-center justify-between pt-4 border-t border-slate-800">
        <button
          type="button"
          onClick={handlePrev}
          disabled={currentStep === 0}
          className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs sm:text-sm font-bold rounded-xl flex items-center gap-1.5 transition active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed disabled:active:scale-100 border border-slate-700/50"
        >
          <ChevronLeft className="w-4 h-4" />
          Previous
        </button>

        <div className="text-xs font-bold text-slate-400 tracking-widest">
          {currentStep + 1} / {tutorialSteps.length}
        </div>

        <button
          type="button"
          onClick={handleNext}
          disabled={currentStep === tutorialSteps.length - 1}
          className={clsx(
            "px-5 py-2.5 text-xs sm:text-sm font-bold rounded-xl flex items-center gap-1.5 transition active:scale-95 shadow-lg",
            currentStep === tutorialSteps.length - 1
              ? "bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-500/20"
              : "bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/20"
          )}
        >
          {currentStep === tutorialSteps.length - 1 ? (
            <>
              <Check className="w-4 h-4" />
              Done
            </>
          ) : (
            <>
              Next
              <ChevronRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>
    </div>
  );
}

// ─── Helper Functions ────────────────────────────────────
const isDueTomorrow = (date) => {
  if (!date) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  const due = new Date(date);
  due.setHours(0, 0, 0, 0);

  return due.getTime() === tomorrow.getTime();
};

// Module-level caches to prevent flashing loading states when user returns to Dashboard
let cachedForUserId = null;
let cachedTasks = null;
let cachedStats = null;
let cachedTotalPages = null;
let cachedWeeklyActivity = null;
let cachedAssignableUsers = null;
let cachedAssignableUsersForUserId = null;
const CACHE_STALE_TIME_MS = 60_000;
const TEAM_WORKLOAD_PAGE_SIZE = 5;
const isDemoWorkspaceUser = (workspaceUser) => Boolean(
  workspaceUser?.isDemo === true
  || (typeof workspaceUser?.email === 'string' && workspaceUser.email.toLowerCase().endsWith('@demo.com'))
);
const isActiveApprovedTeamUser = (workspaceUser) => {
  const role = workspaceUser?.role?.toLowerCase();
  const status = workspaceUser?.status?.toLowerCase();
  return ['admin', 'member'].includes(role)
    && status !== 'pending'
    && status !== 'blocked'
    && workspaceUser?.isApproved !== false
    && workspaceUser?.isBlocked !== true;
};
const getWorkspaceUserId = (workspaceUser) => {
  const id = workspaceUser && typeof workspaceUser === 'object' ? (workspaceUser._id ?? workspaceUser.id) : workspaceUser;
  return id == null ? '' : String(id);
};
const isTaskAssignedToUser = (task, targetUser) => {
  const targetId = getWorkspaceUserId(targetUser);
  if (!targetId) return false;
  const assignees = Array.isArray(task?.assignedTo)
    ? task.assignedTo
    : task?.assignedTo ? [task.assignedTo] : [];
  return assignees.some(member => getWorkspaceUserId(member) === targetId);
};
const clearTaskViewCache = () => {
  cachedTasks = null;
  cachedStats = null;
  cachedTotalPages = null;
  cachedWeeklyActivity = null;
  cachedTasksRequestKey = null;
  cachedTasksAt = 0;
};
const getDemoTaskStats = (tasks = []) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return tasks.reduce((stats, task) => {
    stats.total += 1;
    if (task.status === 'Pending') stats.pending += 1;
    if (task.status === 'In Progress') stats.inProgress += 1;
    if (task.status === 'Completed') stats.completed += 1;
    const dueDate = task.dueDate ? new Date(task.dueDate) : null;
    if (task.status !== 'Completed' && dueDate && !Number.isNaN(dueDate.getTime()) && dueDate < today) stats.overdue += 1;
    return stats;
  }, { total: 0, pending: 0, inProgress: 0, completed: 0, overdue: 0 });
};
const getDemoWeeklyActivity = (tasks = []) => {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    return { date, day: date.toLocaleDateString('en-US', { weekday: 'short' }), count: 0 };
  });
  tasks.forEach(task => {
    const rawDate = task.updatedAt || task.createdAt;
    const activityDate = rawDate ? new Date(rawDate) : null;
    if (!activityDate || Number.isNaN(activityDate.getTime())) return;
    const day = days.find(entry => entry.date.toDateString() === activityDate.toDateString());
    if (day) day.count += 1;
  });
  return days.map(({ day, count }) => ({ day, count }));
};
const saveDemoTaskList = (tasks, modified = false) => {
  const data = readDemoData();
  if (!data) return;
  data.tasks = tasks;
  if (modified) markDemoModified(data);
  else localStorage.setItem('taskpilotDemoData', JSON.stringify(data));
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('demoTasksChanged'));
};
const syncFetchedDemoTaskList = (tasks, startingTasks) => {
  const latestData = readDemoData();
  if (!latestData || JSON.stringify(latestData.tasks || []) !== JSON.stringify(startingTasks || [])) return;
  saveDemoTaskList(tasks || []);
};
const isDemoWorkspaceTask = (task, demoUserIds = new Set()) => {
  if (task?.isDemo === true) return true;
  const assignedUsers = Array.isArray(task?.assignedTo)
    ? task.assignedTo
    : task?.assignedTo ? [task.assignedTo] : [];
  const relatedUsers = [task?.user, task?.assignedBy, task?.createdBy, ...assignedUsers];
  return relatedUsers.some(relatedUser => (
    isDemoWorkspaceUser(relatedUser) || demoUserIds.has(getWorkspaceUserId(relatedUser))
  ));
};
let cachedTasksRequestKey = null;
let cachedTasksAt = 0;
const contentFadeClass = 'transition-opacity duration-150 animate-[content-fade-in_150ms_ease-out_both] motion-reduce:animate-none';

const StatsSkeletonCard = () => (
  <div className="bg-slate-700/30 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-center shadow-lg shadow-black/10 animate-pulse min-h-[96px]">
    <div className="h-3 w-16 bg-slate-700/50 rounded mb-2.5"></div>
    <div className="h-8 w-12 bg-slate-700/50 rounded"></div>
  </div>
);

const TaskSkeleton = () => (
  <div className="rounded-xl p-5 border border-slate-800 bg-slate-950/20 shadow-lg relative overflow-hidden shimmer-wrapper animate-pulse-subtle">
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
      <div className="flex-1 space-y-3">
        <div className="h-5 w-1/3 bg-slate-800 rounded"></div>
        <div className="space-y-2">
          <div className="h-3.5 w-full bg-slate-800 rounded"></div>
          <div className="h-3.5 w-5/6 bg-slate-800 rounded"></div>
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <div className="h-6 w-16 bg-slate-800 rounded-full"></div>
          <div className="h-6 w-24 bg-slate-800 rounded-full"></div>
          <div className="h-6 w-28 bg-slate-800 rounded-full"></div>
        </div>
      </div>
      <div className="flex gap-2 shrink-0 self-end sm:self-start">
        <div className="w-8 h-8 bg-slate-800 rounded-md"></div>
        <div className="w-8 h-8 bg-slate-800 rounded-md"></div>
        <div className="w-8 h-8 bg-slate-800 rounded-md"></div>
      </div>
    </div>
  </div>
);

const NewTaskSkeleton = () => (
  <div className="rounded-xl p-3 sm:p-4 border border-slate-700/50 bg-slate-800/35 shadow-sm shadow-black/20 relative overflow-hidden shimmer-wrapper animate-pulse-subtle">
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
      <div className="flex-1 space-y-3">
        <div className="h-5 w-1/3 bg-slate-700/60 rounded"></div>
        <div className="space-y-2">
          <div className="h-3.5 w-full bg-slate-700/60 rounded"></div>
          <div className="h-3.5 w-5/6 bg-slate-700/60 rounded"></div>
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <div className="h-6 w-16 bg-slate-700/60 rounded-full"></div>
          <div className="h-6 w-24 bg-slate-700/60 rounded-full"></div>
          <div className="h-6 w-28 bg-slate-700/60 rounded-full"></div>
        </div>
      </div>
      <div className="flex gap-2 shrink-0 self-end sm:self-start">
        <div className="w-9 h-9 bg-slate-700/60 rounded-lg"></div>
        <div className="w-9 h-9 bg-slate-700/60 rounded-lg"></div>
        <div className="w-9 h-9 bg-slate-700/60 rounded-lg"></div>
      </div>
    </div>
  </div>
);

const SegmentedWorkloadProgress = ({
  member,
  fullWidth = false,
  onTooltipShow,
  onTooltipHide,
}) => {
  const assignedCount = Number(member.assigned) || 0;
  const completedCount = Number(member.completed) || 0;
  const inProgressCount = Number(member.inProgress) || 0;
  const pendingCount = Number(member.pending) || 0;
  const completedPct = assignedCount > 0 ? (completedCount / assignedCount) * 100 : 0;
  const inProgressPct = assignedCount > 0 ? (inProgressCount / assignedCount) * 100 : 0;
  const pendingPct = assignedCount > 0 ? (pendingCount / assignedCount) * 100 : 0;
  const breakdownText = `Completed: ${completedCount} · In Progress: ${inProgressCount} · Pending: ${pendingCount}`;

  return (
    <div
      className={clsx('relative overflow-visible items-center gap-2', fullWidth ? 'flex w-full' : 'inline-flex')}
      aria-label={breakdownText}
      onMouseEnter={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const clampedX = Math.min(Math.max(rect.left + rect.width / 2, 136), window.innerWidth - 136);
        onTooltipShow({
          completed: completedCount,
          inProgress: inProgressCount,
          pending: pendingCount,
          x: clampedX,
          y: rect.top,
        });
      }}
      onMouseLeave={onTooltipHide}
    >
      <div className={clsx('h-2 rounded-full overflow-hidden flex bg-slate-800', fullWidth ? 'flex-1' : 'w-24')}>
        {completedPct > 0 && (
          <div
            className="h-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${completedPct}%` }}
          />
        )}
        {inProgressPct > 0 && (
          <div
            className="h-full bg-sky-500 transition-all duration-300"
            style={{ width: `${inProgressPct}%` }}
          />
        )}
        {pendingPct > 0 && (
          <div
            className="h-full bg-amber-500 transition-all duration-300"
            style={{ width: `${pendingPct}%` }}
          />
        )}
      </div>
      <span className={clsx('text-xs tabular-nums shrink-0', member.progress === 0 ? 'text-slate-600' : 'text-slate-300')}>
        {member.progress}%
      </span>
    </div>
  );
};

export default function Dashboard({ manageTasks = false }) {
  const { user, logout, isAuthConfirmed } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isTasksPage = location.pathname === '/tasks' || manageTasks;
  const isPendingApproval = isApprovalPending(user);
  const mainContentRef = useRef(null);
  const allTasksSectionRef = useRef(null);
  const handledToastLocationKey = useRef(null);
  const createTaskScrollNavigationRef = useRef(null);
  const [isNavigatingToManageTasks, setIsNavigatingToManageTasks] = useState(false);

  // 🛡️ Loading Guard: Ensure user data is available before rendering any dependent logic
  if (!user) return null;
  const isDemoSession = user.isDemo === true
    || user.email?.toLowerCase().endsWith('@demo.com') === true;
  const isLocalDemoSession = user?.token === 'demo-local-token';
  const isUserAdmin = user?.role?.toLowerCase() === 'admin';
  const currentUserId = getWorkspaceUserId(user);

  // Clear user cache if user changes (e.g. log out and log in as another user)
  if (cachedForUserId !== currentUserId) {
    clearTaskViewCache();
    cachedAssignableUsers = null;
    cachedAssignableUsersForUserId = null;
    cachedForUserId = currentUserId;
  }
  const queryClient = useQueryClient();
  const [selectedWorkloadMember, setSelectedWorkloadMember] = useState(null);
  const activeWorkloadMember = manageTasks ? selectedWorkloadMember : null;
  const [teamWorkloadSort, setTeamWorkloadSort] = useState('mostAssigned');
  const [isWorkloadSortOpen, setIsWorkloadSortOpen] = useState(false);
  const [filter, setFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState('latest');
  const [currentPage, setCurrentPage] = useState(1);
  const dashboardQueryKey = ['dashboard-overview', user._id];
  const manageTasksQueryPrefix = ['admin-manage-tasks', user._id];
  const manageTasksQueryKey = [
    ...manageTasksQueryPrefix,
    currentPage,
    filter,
    debouncedSearchQuery,
    sortOrder,
  ];
  const dashboardOverviewQuery = useQuery({
    queryKey: dashboardQueryKey,
    enabled: !isTasksPage && isAuthConfirmed && !isPendingApproval,
    queryFn: async () => {
      const startingDemoTasks = isDemoSession ? readDemoData()?.tasks || [] : null;
      const shouldSyncAllDemoTasks = isDemoSession && isUserAdmin;
      const [tasksResponse, weeklyResponse, allDemoTasksResponse] = await Promise.all([
        api.get('/tasks', {
          params: {
            page: 1,
            limit: 5,
            search: '',
            status: 'All',
            sort: 'latest',
            scope: 'mine'
          }
        }),
        api.get('/tasks/weekly-activity'),
        ...(shouldSyncAllDemoTasks
          ? [api.get('/tasks', { params: { page: 1, limit: 1000, search: '', status: 'All', sort: 'latest', scope: 'all' } }).catch(() => null)]
          : [])
      ]);
      const fetchedTasks = tasksResponse.data.tasks || [];
      if (shouldSyncAllDemoTasks && allDemoTasksResponse?.data?.tasks) {
        syncFetchedDemoTaskList(allDemoTasksResponse.data.tasks, startingDemoTasks);
      }
      return {
        tasks: fetchedTasks,
        stats: tasksResponse.data.stats,
        totalPages: tasksResponse.data.totalPages || 1,
        weeklyActivity: weeklyResponse.data || []
      };
    }
  });
  const manageTasksQuery = useQuery({
    queryKey: manageTasksQueryKey,
    enabled: manageTasks && isAuthConfirmed && !isPendingApproval,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const startingDemoTasks = isDemoSession ? readDemoData()?.tasks || [] : null;
      const [tasksResponse, analyticsResponse, usersResponse, allDemoTasksResponse] = await Promise.all([
        api.get('/tasks', {
          params: {
            page: currentPage,
            limit: 5,
            search: debouncedSearchQuery,
            status: filter,
            sort: sortOrder,
            scope: 'all',
          },
          skipRetry: true
        }),
        api.get('/tasks/team-analytics', { skipRetry: true }),
        api.get('/user/assignable'),
        ...(isDemoSession ? [api.get('/tasks', { params: { page: 1, limit: 1000, search: '', status: 'All', sort: 'latest', scope: 'all' }, skipRetry: true })] : [])
      ]);
      if (isDemoSession) syncFetchedDemoTaskList(allDemoTasksResponse.data.tasks, startingDemoTasks);
      const payload = analyticsResponse.data?.data ?? analyticsResponse.data?.analytics ?? analyticsResponse.data;
      const teamStats = payload?.stats ?? payload?.teamStats;
      const workload = payload?.workload ?? payload?.members ?? payload?.teamWorkload;
      if (!teamStats || !Array.isArray(workload)) {
        throw new Error('The team analytics response was incomplete.');
      }
      return {
        tasks: tasksResponse.data.tasks || [],
        stats: tasksResponse.data.stats,
        totalPages: tasksResponse.data.totalPages || 1,
        teamAnalytics: { stats: teamStats, workload },
        users: usersResponse.data || []
      };
    }
  });
  const workloadMemberTasksQueryKey = [
    'manage-tasks-by-workload-member',
    user._id,
    activeWorkloadMember?._id || null,
    currentPage,
    filter,
    debouncedSearchQuery,
    sortOrder,
  ];
  const workloadMemberTasksQuery = useQuery({
    queryKey: workloadMemberTasksQueryKey,
    enabled: manageTasks && Boolean(activeWorkloadMember),
    queryFn: async () => {
      const response = await api.get('/tasks', {
        params: {
          page: currentPage,
          limit: 5,
          search: debouncedSearchQuery,
          status: filter,
          sort: sortOrder,
          scope: 'all',
          assignedTo: activeWorkloadMember._id,
        },
        skipRetry: true,
      });
      return response.data;
    },
  });
  const pageQueryKey = manageTasks ? manageTasksQueryKey : dashboardQueryKey;
  const pageQueryData = manageTasks
    ? manageTasksQuery.data
    : (!isTasksPage ? dashboardOverviewQuery.data : undefined);
  
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [localTasks, setLocalTasks] = useState(() => isTasksPage && !manageTasks ? cachedTasks || [] : []);
  const previousUserIdRef = useRef(currentUserId);
  useEffect(() => {
    if (previousUserIdRef.current === currentUserId) return;
    previousUserIdRef.current = currentUserId;
    setLocalTasks([]);
    setLocalStats(isTasksPage && !manageTasks ? { total: 0, pending: 0, completed: 0, inProgress: 0, overdue: 0 } : null);
    setLocalTotalPages(1);
    setLocalLoadingTasks(isTasksPage && !manageTasks);
  }, [currentUserId, isTasksPage, manageTasks]);
  const [, setDemoTasksRevision] = useState(0);
  useEffect(() => {
    if (!isDemoSession) return undefined;
    const refreshDemoTaskView = () => {
      clearTaskViewCache();
      setDemoTasksRevision(revision => revision + 1);
    };
    window.addEventListener('demoTasksChanged', refreshDemoTaskView);
    window.addEventListener('storage', refreshDemoTaskView);
    window.addEventListener('demoSandboxReset', refreshDemoTaskView);
    return () => {
      window.removeEventListener('demoTasksChanged', refreshDemoTaskView);
      window.removeEventListener('storage', refreshDemoTaskView);
      window.removeEventListener('demoSandboxReset', refreshDemoTaskView);
    };
  }, [isDemoSession]);

  // Real-time task updates via Socket.IO
  useEffect(() => {
    if (!socket.connected) return;
    const handleTaskUpdated = () => {
      // Invalidate all task-related queries to trigger refetch
      queryClient.invalidateQueries({ queryKey: ['dashboard-overview', user._id] });
      queryClient.invalidateQueries({ queryKey: ['admin-manage-tasks', user._id] });
      queryClient.invalidateQueries({ queryKey: ['manage-tasks-by-workload-member', user._id] });
      queryClient.invalidateQueries({ queryKey: ['tasks', user._id] });
      queryClient.invalidateQueries({ queryKey: ['team-analytics', user._id] });
      queryClient.invalidateQueries({ queryKey: ['weekly-activity', user._id] });
    };
    socket.on('taskUpdated', handleTaskUpdated);
    return () => {
      socket.off('taskUpdated', handleTaskUpdated);
    };
  }, [socket.connected, queryClient, user._id]);
  const rawWorkspaceUsers = [
    ...(pageQueryData?.users || []),
    ...(pageQueryData?.teamAnalytics?.workload || []),
  ];
  const demoUserIds = new Set(rawWorkspaceUsers
    .filter(isDemoWorkspaceUser)
    .map(getWorkspaceUserId)
    .filter(Boolean));
  const workspaceTasks = activeWorkloadMember
    ? workloadMemberTasksQuery.data?.tasks || []
    : pageQueryData?.tasks ?? localTasks;
  const tasks = isDemoSession
    ? workspaceTasks.filter(task => isDemoWorkspaceTask(task))
    : workspaceTasks.filter(task => !isDemoWorkspaceTask(task, demoUserIds));
  const setTasks = useCallback((nextTasks) => {
    if (manageTasks && activeWorkloadMember && queryClient.getQueryData(workloadMemberTasksQueryKey)) {
      queryClient.setQueryData(workloadMemberTasksQueryKey, current => current && ({
        ...current,
        tasks: typeof nextTasks === 'function' ? nextTasks(current.tasks || []) : nextTasks
      }));
      return;
    }
    if ((manageTasks || !isTasksPage) && queryClient.getQueryData(pageQueryKey)) {
      queryClient.setQueryData(pageQueryKey, current => current && ({
        ...current,
        tasks: typeof nextTasks === 'function' ? nextTasks(current.tasks || []) : nextTasks
      }));
      return;
    }
    setLocalTasks(nextTasks);
  }, [isTasksPage, manageTasks, pageQueryKey, queryClient, activeWorkloadMember, workloadMemberTasksQueryKey]);
  const [expandedTaskIds, setExpandedTaskIds] = useState(() => new Set());
  const [deletingTaskIds, setDeletingTaskIds] = useState(() => new Set());
  const [taskPendingDelete, setTaskPendingDelete] = useState(null);
  const deleteTaskLocks = useRef(new Set());
  const [taskToasts, setTaskToasts] = useState([]);
  const taskToastTimers = useRef(new Map());
  const [localLoadingTasks, setLocalLoadingTasks] = useState(() => isTasksPage && !manageTasks ? !cachedTasks : true);
  const loadingTasks = activeWorkloadMember
    ? workloadMemberTasksQuery.isPending
    : pageQueryData
      ? false
      : manageTasks
        ? manageTasksQuery.isPending
        : !isTasksPage
          ? dashboardOverviewQuery.isPending
          : localLoadingTasks;
  const setLoadingTasks = setLocalLoadingTasks;
  const [refreshingTasks, setRefreshingTasks] = useState(false);
  const displayTasks = tasks.filter(task => {
    if (manageTasks) {
      const normalizedSearch = debouncedSearchQuery.trim().toLowerCase();
      if (!normalizedSearch) return true;
      const titleMatch = (task.title || '').toLowerCase().includes(normalizedSearch);
      const descMatch = (task.description || '').toLowerCase().includes(normalizedSearch);
      const rawAssignees = Array.isArray(task.assignedTo)
        ? task.assignedTo
        : task.assignedTo
          ? [task.assignedTo]
          : [];
      const assigneesArr = Array.isArray(task.assignees) ? task.assignees : [];
      const allRaw = [...rawAssignees, ...assigneesArr];
      const assigneeMatch = allRaw.some(a => {
        if (!a) return false;
        if (typeof a === 'object' && a.name) {
          return String(a.name || a.userName || a.email || '').toLowerCase().includes(normalizedSearch);
        }
        const id = String(a._id || a).toString();
        const matchedUser = usersList.find(u => String(u._id || u).toString() === id);
        return matchedUser && String(matchedUser.name || matchedUser.email || '').toLowerCase().includes(normalizedSearch);
      });
      return titleMatch || descMatch || assigneeMatch;
    }
    return isTaskAssignedToUser(task, user);
  });
  const [localWeeklyActivity, setLocalWeeklyActivity] = useState(() => isTasksPage ? cachedWeeklyActivity || [] : []);
  const demoTaskData = isLocalDemoSession ? readDemoData() : null;
  const demoTasks = demoTaskData?.tasks || [];
  const demoAssignedTasks = isLocalDemoSession
    ? demoTasks.filter(task => isTaskAssignedToUser(task, user))
    : [];
  const scopedDemoTasks = manageTasks
    ? (activeWorkloadMember ? demoTasks.filter(task => isTaskAssignedToUser(task, activeWorkloadMember)) : demoTasks)
    : demoAssignedTasks;
  const weeklyActivity = isLocalDemoSession
    ? getDemoWeeklyActivity(demoAssignedTasks)
    : (pageQueryData?.weeklyActivity ?? localWeeklyActivity);
  const setWeeklyActivity = useCallback((nextActivity) => {
    if (!manageTasks && !isTasksPage && queryClient.getQueryData(pageQueryKey)) {
      queryClient.setQueryData(pageQueryKey, current => current && ({
        ...current,
        weeklyActivity: typeof nextActivity === 'function' ? nextActivity(current.weeklyActivity || []) : nextActivity
      }));
      return;
    }
    setLocalWeeklyActivity(nextActivity);
  }, [isTasksPage, manageTasks, pageQueryKey, queryClient]);
  const [localLoadingWeekly, setLocalLoadingWeekly] = useState(() => isTasksPage ? !cachedWeeklyActivity : true);
  const loadingWeekly = isLocalDemoSession
    ? false
    : pageQueryData
    ? false
    : !isTasksPage
      ? dashboardOverviewQuery.isPending
      : localLoadingWeekly;
  const setLoadingWeekly = setLocalLoadingWeekly;
  const [localChartError, setLocalChartError] = useState('');
  const chartError = !isLocalDemoSession && !isTasksPage && dashboardOverviewQuery.error
    ? 'Failed to load task activity chart.'
    : localChartError;
  const setChartError = setLocalChartError;
  const [showColdStartNotice, setShowColdStartNotice] = useState(false);
  const tasksColdRetryTimerRef = useRef(null);
  const weeklyColdRetryTimerRef = useRef(null);
  const isDashboardMountedRef = useRef(true);

  useEffect(() => {
    isDashboardMountedRef.current = true;
    return () => {
      isDashboardMountedRef.current = false;
      if (tasksColdRetryTimerRef.current) clearTimeout(tasksColdRetryTimerRef.current);
      if (weeklyColdRetryTimerRef.current) clearTimeout(weeklyColdRetryTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const isShowingSkeleton = !isPendingApproval && (
      isTasksPage ? loadingTasks : (loadingTasks || loadingWeekly)
    );
    if (!isShowingSkeleton) {
      setShowColdStartNotice(false);
      return undefined;
    }

    const timerId = window.setTimeout(() => {
      setShowColdStartNotice(true);
    }, 3000);

    return () => window.clearTimeout(timerId);
  }, [isPendingApproval, isTasksPage, loadingTasks, loadingWeekly]);

  const chartTitle = isUserAdmin ? "Weekly Task Activity" : "Weekly Assigned Tasks";
  const tooltipLabel = isUserAdmin ? "Tasks Created" : "Tasks Assigned";
  const emptyStateMessage = isUserAdmin ? "No task activity available" : "No assigned tasks available";
  // Form states for creating a new task
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('Pending');
  const [assignedTo, setAssignedTo] = useState([]);
  const [dueDate, setDueDate] = useState('');
  const [isAddingTask, setIsAddingTask] = useState(false);
  const [isTaskCreationPending, setIsTaskCreationPending] = useState(false);
  const [newlyCreatedTaskId, setNewlyCreatedTaskId] = useState(null);
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);

  // AI Brief state
  const [aiBriefOpen, setAiBriefOpen] = useState(false);
  const [aiBriefLoading, setAiBriefLoading] = useState(false);
  const [aiBriefData, setAiBriefData] = useState(null);
  const [aiBriefError, setAiBriefError] = useState(null);
  const aiBriefCacheRef = useRef(new Map());

  // AI Task Description Generator Handler
  const handleGenerateAiDescription = async () => {
    if (!title || !title.trim()) {
      setTaskError('Please enter a task title first before generating AI description.');
      return;
    }

    setIsGeneratingAi(true);
    setTaskError('');

    try {
      const res = await api.post('/tasks/generate-description', {
        title: title.trim(),
        description: description ? description.trim() : ''
      });

      if (res.data && res.data.description) {
        setDescription(res.data.description);
      }
    } catch (err) {
      console.error('[AI Description Generator Error]:', err);
      const errMsg = err.response?.data?.message || 'Failed to generate description with AI. Please try again.';
      setTaskError(errMsg);
    } finally {
      setIsGeneratingAi(false);
    }
  };

  // AI Brief Handler
  const handleFetchAiBrief = async () => {
    // Demo users: show static message without API call
    if (isDemoSession) {
      setAiBriefData('AI Brief is available for registered accounts. Sign in with a real workspace account to generate personalized task insights.');
      setAiBriefOpen(true);
      return;
    }

    // Real users: compute only myStats
    const myStats = stats ? {
      total: stats.total ?? 0,
      completed: stats.completed ?? 0,
      inProgress: stats.inProgress ?? 0,
      pending: stats.pending ?? 0,
      overdue: stats.overdue ?? 0
    } : { total: 0, completed: 0, inProgress: 0, pending: 0, overdue: 0 };

    // Create cache key from myStats only (match backend: ai_brief_v5:${JSON.stringify(myStats)})
    const cacheKey = JSON.stringify(myStats);

    // Check frontend cache first
    if (aiBriefCacheRef.current.has(cacheKey)) {
      setAiBriefData(aiBriefCacheRef.current.get(cacheKey));
      setAiBriefOpen(true);
      return;
    }

    setAiBriefLoading(true);
    setAiBriefError(null);
    try {
      const res = await api.post('/tasks/ai-brief', { myStats });
      const brief = res.data?.brief || null;
      if (brief) {
        aiBriefCacheRef.current.set(cacheKey, brief);
      }
      setAiBriefData(brief);
      setAiBriefOpen(true);
    } catch (err) {
      console.error('[AI Brief Error]:', err);
      setAiBriefError(err.response?.data?.message || 'Failed to fetch AI brief. Please try again.');
    } finally {
      setAiBriefLoading(false);
    }
  };

  // States for inline editing
  const [editingTask, setEditingTask] = useState(null); 
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editStatus, setEditStatus] = useState('');
  const [editAssignedTo, setEditAssignedTo] = useState([]);
  const [editDueDate, setEditDueDate] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const updateTaskLock = useRef(false);

  useEffect(() => {
    if (!taskPendingDelete) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape' && !deleteTaskLocks.current.has(taskPendingDelete._id)) setTaskPendingDelete(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [taskPendingDelete]);
  
  const [localUsersList, setLocalUsersList] = useState(() => (
    !manageTasks && cachedAssignableUsersForUserId === user?._id ? cachedAssignableUsers || [] : []
  ));
  const workspaceUsers = pageQueryData?.users ?? localUsersList;
  const usersList = isDemoSession
    ? workspaceUsers.filter(userOption => isDemoWorkspaceUser(userOption) && isActiveApprovedTeamUser(userOption))
    : workspaceUsers.filter(userOption => !isDemoWorkspaceUser(userOption) && isActiveApprovedTeamUser(userOption));
  const setUsersList = useCallback((nextUsers) => {
    if (manageTasks && queryClient.getQueryData(pageQueryKey)) {
      queryClient.setQueryData(pageQueryKey, current => current && ({
        ...current,
        users: typeof nextUsers === 'function' ? nextUsers(current.users || []) : nextUsers
      }));
      return;
    }
    setLocalUsersList(nextUsers);
  }, [manageTasks, pageQueryKey, queryClient]);
  const taskRequestRef = useRef(null);
  const weeklyActivityRequestRef = useRef(null);
  const [localTotalPages, setLocalTotalPages] = useState(() => isTasksPage && !manageTasks ? cachedTotalPages || 1 : 1);
  const totalPages = activeWorkloadMember
    ? workloadMemberTasksQuery.data?.totalPages ?? 1
    : pageQueryData?.totalPages ?? localTotalPages;
  const setTotalPages = useCallback((nextPages) => {
    if ((manageTasks || !isTasksPage) && queryClient.getQueryData(pageQueryKey)) {
      queryClient.setQueryData(pageQueryKey, current => current && ({
        ...current,
        totalPages: typeof nextPages === 'function' ? nextPages(current.totalPages || 1) : nextPages
      }));
      return;
    }
    setLocalTotalPages(nextPages);
  }, [isTasksPage, manageTasks, pageQueryKey, queryClient]);
  const [localStats, setLocalStats] = useState(() => isTasksPage && !manageTasks ? cachedStats || { total: 0, pending: 0, completed: 0, inProgress: 0, overdue: 0 } : null);
  const stats = isLocalDemoSession
    ? getDemoTaskStats(scopedDemoTasks)
    : activeWorkloadMember
      ? workloadMemberTasksQuery.data?.stats
      : (pageQueryData?.stats ?? localStats);
  const pendingCount = stats?.pending ?? 0;
  const setStats = useCallback((nextStats) => {
    if ((manageTasks || !isTasksPage) && queryClient.getQueryData(pageQueryKey)) {
      queryClient.setQueryData(pageQueryKey, current => current && ({
        ...current,
        stats: typeof nextStats === 'function' ? nextStats(current.stats) : nextStats
      }));
      return;
    }
    setLocalStats(nextStats);
  }, [isTasksPage, manageTasks, pageQueryKey, queryClient]);
  const rawTeamAnalytics = pageQueryData?.teamAnalytics ?? null;
  const teamAnalytics = rawTeamAnalytics
    ? {
      ...rawTeamAnalytics,
      workload: (rawTeamAnalytics.workload || []).filter(member => (
        isActiveApprovedTeamUser(member)
        && (isDemoSession ? isDemoWorkspaceUser(member) : !isDemoWorkspaceUser(member))
      )),
    }
    : rawTeamAnalytics;
  const loadingTeamAnalytics = manageTasks
    ? manageTasksQuery.isPending
    : false;
  const [isRefreshingManageTasks, setIsRefreshingManageTasks] = useState(false);
  const [isRefreshingYourTasks, setIsRefreshingYourTasks] = useState(false);
  const teamAnalyticsError = manageTasksQuery.error
    ? manageTasksQuery.error.response?.data?.message || manageTasksQuery.error.message || 'Unable to load team analytics.'
    : '';
  useLayoutEffect(() => {
    if (!manageTasks || !user) return;

    if (location.hash === '#create-task') {
      if (createTaskScrollNavigationRef.current === location.key) return;
      const createTaskForm = document.getElementById('create-task-form');
      if (!createTaskForm) return;

      createTaskForm.scrollIntoView({ behavior: 'instant', block: 'start' });
      createTaskScrollNavigationRef.current = location.key;
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
      mainContentRef.current?.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [manageTasks, location.hash, location.key, location.pathname, user?._id]);
  const [teamWorkloadPage, setTeamWorkloadPage] = useState(1);
  const [workloadTooltip, setWorkloadTooltip] = useState(null);
  const teamWorkload = [...(teamAnalytics?.workload || [])].sort((first, second) => (
    teamWorkloadSort === 'lowestProgress'
      ? first.progress - second.progress || first.name.localeCompare(second.name)
      : second.assigned - first.assigned || first.name.localeCompare(second.name)
  ));
  const handleTeamWorkloadMemberClick = (member) => {
    const isDeselecting = activeWorkloadMember?._id === member._id;
    setCurrentPage(1);
    setSelectedWorkloadMember(isDeselecting ? null : member);
    if (!isDeselecting) {
      requestAnimationFrame(() => {
        setTimeout(() => {
          allTasksSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 50);
      });
    }
  };
  const teamWorkloadTotalPages = Math.max(1, Math.ceil(teamWorkload.length / TEAM_WORKLOAD_PAGE_SIZE));
  const paginatedTeamWorkload = teamWorkload.slice(
    (teamWorkloadPage - 1) * TEAM_WORKLOAD_PAGE_SIZE,
    teamWorkloadPage * TEAM_WORKLOAD_PAGE_SIZE
  );
  const [showReminder, setShowReminder] = useState(false);
  const [urgentTasksCount, setUrgentTasksCount] = useState(0);
  const [selectedHistoryTask, setSelectedHistoryTask] = useState(null);
  const [completionAlert, setCompletionAlert] = useState(null); 
  const [extraCount, setExtraCount] = useState(0); 
  const isDemoMember = user?.email?.toLowerCase() === 'member@demo.com'
    || user?.role?.toLowerCase() === 'member';
  const isDemoAdmin = !isDemoMember && (
    user?.email?.toLowerCase() === 'admin@demo.com'
    || user?.role?.toLowerCase() === 'admin'
  );
  const demoRole = isDemoAdmin ? 'admin' : 'member';
  const alertTimer = useRef(null);
  const demoLogoutStartedRef = useRef(false);

  const isDemoUser = isDemoSession;

  useEffect(() => {
    if (!dashboardOverviewQuery.data || isPendingApproval) return;
    if (user?.role?.toLowerCase() === 'admin') {
      setShowReminder(false);
      return;
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const urgent = dashboardOverviewQuery.data.tasks.filter(task => (
      task.status !== 'Completed'
      && task.dueDate
      && new Date(task.dueDate).setHours(0, 0, 0, 0) === tomorrow.getTime()
    ));
    setUrgentTasksCount(urgent.length);
    setShowReminder(urgent.length > 0 || (dashboardOverviewQuery.data.stats?.pending || 0) > 0);
  }, [dashboardOverviewQuery.data, isPendingApproval, user?.role]);

  useEffect(() => {
    setTeamWorkloadPage(page => Math.min(page, teamWorkloadTotalPages));
  }, [teamWorkloadTotalPages]);
  
  // Chat States
  const [activeChatTask, setActiveChatTask] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [isLoadingChat, setIsLoadingChat] = useState(false);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
 
  // Custom Dropdown States
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [isEditStatusOpen, setIsEditStatusOpen] = useState(false);
  const [isSortOpen, setIsSortOpen] = useState(false);

  useEffect(() => {
    const timeoutId = setTimeout(() => setDebouncedSearchQuery(searchQuery), 300);
    return () => clearTimeout(timeoutId);
  }, [searchQuery]);

  const statusRef = useRef(null);
  const editStatusRef = useRef(null);
  const sortRef = useRef(null);
  const workloadSortRef = useRef(null);
 
  // Close dropdowns on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (statusRef.current && !statusRef.current.contains(e.target)) setIsStatusOpen(false);
      if (editStatusRef.current && !editStatusRef.current.contains(e.target)) setIsEditStatusOpen(false);
      if (sortRef.current && !sortRef.current.contains(e.target)) setIsSortOpen(false);
      if (workloadSortRef.current && !workloadSortRef.current.contains(e.target)) setIsWorkloadSortOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch users for assignments (Only approved Members)
  const usersFetchedRef = useRef(false);
  const usersFetchRef = useRef(null);
  const fetchUsers = async () => {
    if (isPendingApproval) return;
    if (cachedAssignableUsersForUserId !== user?._id) usersFetchedRef.current = false;
    if (cachedAssignableUsersForUserId === user?._id && cachedAssignableUsers) {
      setUsersList(cachedAssignableUsers);
      usersFetchedRef.current = true;
      return;
    }
    if (usersFetchedRef.current) return;
    if (usersFetchRef.current) return usersFetchRef.current;

    usersFetchRef.current = api.get('/user/assignable')
      .then(res => {
        setUsersList(res.data);
        cachedAssignableUsers = res.data;
        cachedAssignableUsersForUserId = user?._id;
        usersFetchedRef.current = true;
      })
      .catch(() => {})
      .finally(() => {
        usersFetchRef.current = null;
      });
    return usersFetchRef.current;
  };

  useEffect(() => {
    if (isTasksPage && !manageTasks && !isPendingApproval) fetchUsers();
  }, [isTasksPage, manageTasks, isPendingApproval]);

  useEffect(() => {
    const handleProfilePhotoUpdated = ({ userId, name, profilePhotoUrl }) => {
      if (!userId) return;
      const updatedUserId = userId.toString();
      const updateAssignedUser = (task) => {
        const updateAssignee = (assignee) => {
          const assignedId = assignee?._id?.toString()
            || (typeof assignee === 'string' ? assignee : '');
          if (assignedId !== updatedUserId) return assignee;

          const currentAssignee = typeof assignee === 'object' && assignee ? assignee : {};
          return {
            ...currentAssignee,
            _id: updatedUserId,
            name: name || currentAssignee.name,
            profilePhotoUrl: profilePhotoUrl || '',
          };
        };
        const currentAssignees = Array.isArray(task.assignedTo)
          ? task.assignedTo
          : task.assignedTo
            ? [task.assignedTo]
            : [];
        const updatedAssignees = currentAssignees.map(updateAssignee);
        if (updatedAssignees.every((assignee, index) => assignee === currentAssignees[index])) return task;
        return {
          ...task,
          assignedTo: Array.isArray(task.assignedTo) ? updatedAssignees : updatedAssignees[0],
        };
      };

      setUsersList(current => current.map(assignedUser => (
        assignedUser._id.toString() === updatedUserId
          ? { ...assignedUser, profilePhotoUrl: profilePhotoUrl || '' }
          : assignedUser
      )));
      cachedAssignableUsers = cachedAssignableUsers?.map(assignedUser => (
        assignedUser._id.toString() === updatedUserId
          ? { ...assignedUser, profilePhotoUrl: profilePhotoUrl || '' }
          : assignedUser
      )) || cachedAssignableUsers;
      cachedTasks = cachedTasks?.map(updateAssignedUser) || cachedTasks;
      setTasks(current => current.map(updateAssignedUser));
    };

    socket.on('profilePhotoUpdated', handleProfilePhotoUpdated);
    socket.connect();
    return () => socket.off('profilePhotoUpdated', handleProfilePhotoUpdated);
  }, []);

  // Listen for completion alerts (Admin only)
  useEffect(() => {
    if (user?.role?.toLowerCase() === 'admin') {
      const handleTaskCompletedAlert = (data) => {
        if (data.userId !== user._id) {
          setCompletionAlert(prev => {
            if (prev) {
              setExtraCount(c => c + 1);
            } else {
              setExtraCount(0);
            }
            return data;
          });

          if (alertTimer.current) clearTimeout(alertTimer.current);
          alertTimer.current = setTimeout(() => {
            setCompletionAlert(null);
            setExtraCount(0);
          }, 5000);
        }
      };
      socket.on('taskCompletedAlert', handleTaskCompletedAlert);
      return () => {
        socket.off('taskCompletedAlert', handleTaskCompletedAlert);
        if (alertTimer.current) clearTimeout(alertTimer.current);
      };
    }
  }, [user?._id, user?.role]);

  // 1. Fetch Tasks from Backend
  const previousTaskFiltersRef = useRef({ filter, searchQuery: debouncedSearchQuery, sortOrder });
  useEffect(() => {
    if (!isTasksPage || manageTasks) return;
    if (isPendingApproval) {
      setLoadingTasks(false);
      setRefreshingTasks(false);
      return;
    }

    const previousFilters = previousTaskFiltersRef.current;
    const filtersChanged = previousFilters.filter !== filter
      || previousFilters.searchQuery !== debouncedSearchQuery
      || previousFilters.sortOrder !== sortOrder;
    previousTaskFiltersRef.current = { filter, searchQuery: debouncedSearchQuery, sortOrder };

    if (filtersChanged && currentPage !== 1) {
      setCurrentPage(1);
      return;
    }
    const requestKey = JSON.stringify([currentPage, filter, sortOrder, debouncedSearchQuery, currentUserId, user?.token, user?.role, user?.status, manageTasks]);
    if (
      !manageTasks
      &&
      cachedTasks !== null
      && cachedTasksRequestKey === requestKey
      && Date.now() - cachedTasksAt < CACHE_STALE_TIME_MS
    ) {
      setLoadingTasks(false);
      setRefreshingTasks(false);
      return;
    }
    if (!cachedTasks) setLoadingTasks(true);
    fetchTasks(false, cachedTasks !== null);
  }, [currentPage, filter, sortOrder, debouncedSearchQuery, currentUserId, user?.token, user?.role, user?.status, isPendingApproval, manageTasks, isAuthConfirmed]);

  const fetchTasks = async (force = false, silent = false) => {
    if (isPendingApproval) {
      setLoadingTasks(false);
      setRefreshingTasks(false);
      return;
    }

    const userInfo = localStorage.getItem('userInfo');
    if (!userInfo) return;
    const { token } = JSON.parse(userInfo || '{}');
    if (!token) return;

    const requestKey = JSON.stringify([currentPage, filter, sortOrder, debouncedSearchQuery, currentUserId, user?.token, user?.role, user?.status, manageTasks]);
    if (!force && taskRequestRef.current?.key === requestKey) {
      return taskRequestRef.current.promise;
    }
    const request = api.get('/tasks', {
      params: {
        page: currentPage,
        limit: 5,
        search: debouncedSearchQuery,
        status: filter,
        sort: sortOrder,
        scope: manageTasks ? 'all' : 'mine'
      },
      ...(manageTasks ? { skipRetry: true } : {})
    });
    if (isDemoSession && isUserAdmin) {
      const startingDemoTasks = readDemoData()?.tasks || [];
      api.get('/tasks', {
        params: { page: 1, limit: 1000, search: '', status: 'All', sort: 'latest', scope: 'all' },
        skipRetry: true,
      }).then(response => {
        syncFetchedDemoTaskList(response.data?.tasks, startingDemoTasks);
      }).catch(() => {});
    }
    taskRequestRef.current = { key: requestKey, promise: request };
    if (!silent) {
      if (cachedTasks) setRefreshingTasks(true);
      else setLoadingTasks(true);
    }

    let keepSkeletonForColdStart = false;
    try {
      console.log('[Dashboard] 📋 Fetching tasks...');
      const res = await request;
      if (taskRequestRef.current?.promise !== request) return;
      if (tasksColdRetryTimerRef.current) {
        clearTimeout(tasksColdRetryTimerRef.current);
        tasksColdRetryTimerRef.current = null;
      }
      setTasks(res.data.tasks);
      setTotalPages(res.data.totalPages);
      setStats(res.data.stats);

      // Save to cache
      cachedTasks = res.data.tasks;
      cachedStats = res.data.stats;
      cachedTotalPages = res.data.totalPages;
      cachedTasksRequestKey = requestKey;
      cachedTasksAt = Date.now();

      // Check for tasks due tomorrow or pending tasks (Role-based: only for non-admins)
      if (user?.role?.toLowerCase() !== 'admin') {
        const today = new Date();
        today.setHours(0,0,0,0);
        const tomorrow = new Date(today);
        tomorrow.setDate(today.getDate() + 1);

        const urgent = res.data.tasks.filter(t => 
          t.status !== 'Completed' && 
          t.dueDate && 
          new Date(t.dueDate).setHours(0,0,0,0) === tomorrow.getTime()
        );

        // Show reminder if there are urgent tasks OR general pending tasks
        if (urgent.length > 0 || res.data.stats.pending > 0) {
          setUrgentTasksCount(urgent.length);
          setShowReminder(true);
        } else {
          setShowReminder(false);
        }
      } else {
        setShowReminder(false);
      }
      
    } catch (error) {
      console.error("Failed to fetch tasks", error);
      if (isColdStartError(error) && cachedTasks === null && !manageTasks) {
        keepSkeletonForColdStart = true;
        if (isDashboardMountedRef.current && !tasksColdRetryTimerRef.current) {
          tasksColdRetryTimerRef.current = window.setTimeout(() => {
            tasksColdRetryTimerRef.current = null;
            if (isDashboardMountedRef.current) fetchTasks(true, silent);
          }, 5000);
        }
      }
    } finally {
      if (taskRequestRef.current?.promise === request) {
        taskRequestRef.current = null;
        if (!keepSkeletonForColdStart) {
          setLoadingTasks(false);
        }
        if (!silent) setRefreshingTasks(false);
      }
    }
  };

  const fetchWeeklyActivity = async (force = false) => {
    if (isPendingApproval) {
      setLoadingWeekly(false);
      return;
    }

    const userInfo = localStorage.getItem('userInfo');
    if (!userInfo) return;
    const { token } = JSON.parse(userInfo || '{}');
    if (!token) return;

    if (!force && weeklyActivityRequestRef.current) return weeklyActivityRequestRef.current;
    const request = api.get('/tasks/weekly-activity');
    weeklyActivityRequestRef.current = request;

    let keepSkeletonForColdStart = false;
    try {
      console.log('[Dashboard] 📈 Fetching weekly activity...');
      const res = await request;
      if (weeklyActivityRequestRef.current !== request) return;
      if (weeklyColdRetryTimerRef.current) {
        clearTimeout(weeklyColdRetryTimerRef.current);
        weeklyColdRetryTimerRef.current = null;
      }
      setWeeklyActivity(res.data);
      cachedWeeklyActivity = res.data;
      setChartError('');
    } catch (err) {
      console.error("Failed to fetch weekly activity:", err);
      if (isColdStartError(err) && cachedWeeklyActivity === null) {
        keepSkeletonForColdStart = true;
        if (isDashboardMountedRef.current && !weeklyColdRetryTimerRef.current) {
          weeklyColdRetryTimerRef.current = window.setTimeout(() => {
            weeklyColdRetryTimerRef.current = null;
            if (isDashboardMountedRef.current) fetchWeeklyActivity(true);
          }, 5000);
        }
      } else {
        setChartError("Failed to load task activity chart.");
      }
    } finally {
      if (weeklyActivityRequestRef.current === request) {
        weeklyActivityRequestRef.current = null;
        if (!keepSkeletonForColdStart) {
          setLoadingWeekly(false);
        }
      }
    }
  };

  useEffect(() => {
    if (!isTasksPage || manageTasks || isPendingApproval) {
      setLoadingWeekly(false);
      return;
    }
    if (!cachedWeeklyActivity) setLoadingWeekly(true);
    if (user?._id) fetchWeeklyActivity();
  }, [user?._id, user?.role, user?.status, isPendingApproval, manageTasks]);

  useEffect(() => {
    if (!isTasksPage || !isAuthConfirmed || isPendingApproval) return;
    if (!manageTasks && loadingTasks && !taskRequestRef.current) {
      fetchTasks(true);
    }
    if (!manageTasks && loadingWeekly && !weeklyActivityRequestRef.current) {
      fetchWeeklyActivity(true);
    }
    if (!manageTasks && !usersFetchedRef.current && !usersFetchRef.current) {
      fetchUsers();
    }
  }, [isAuthConfirmed, isPendingApproval, manageTasks]);

  const refreshTaskDataAfterMutation = async ({ refreshWeekly = false } = {}) => {
    clearTaskViewCache();
    if (manageTasks) {
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: manageTasksQueryPrefix, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['manage-tasks-by-workload-member', user._id], refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: dashboardQueryKey, refetchType: 'all' })
      ]);
    }
    if (!isTasksPage) {
      return queryClient.invalidateQueries({ queryKey: dashboardQueryKey });
    }
    await fetchTasks(true);
    if (refreshWeekly) await fetchWeeklyActivity(true);
  };
  const invalidateManageTasksQueries = () => {
    clearTaskViewCache();
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: manageTasksQueryPrefix, refetchType: 'all' }),
      queryClient.invalidateQueries({ queryKey: ['manage-tasks-by-workload-member', user._id], refetchType: 'all' }),
      queryClient.invalidateQueries({ queryKey: dashboardQueryKey, refetchType: 'all' })
    ]);
  };

  // 2. Handle Add Task Submit
  const [taskError, setTaskError] = useState('');
  const [taskCreated, setTaskCreated] = useState(false);
  const taskCreatedTimer = useRef(null);
  const taskSubmitLock = useRef(false);
  
  const handleAddTask = async (e) => {
    e.preventDefault();
    if (taskSubmitLock.current || isAddingTask) return;
    console.log('[handleAddTask] Form submitted');
    setTaskError('');
    setTaskCreated(false);
    
    if (!title.trim()) {
      console.warn('[handleAddTask] Title is empty, aborting');
      return;
    }

    const payload = {
      title: title.trim(),
      description: description.trim(),
      status,
      dueDate, // Send due date
      ...(assignedTo.length > 0 ? { assignedTo } : {})
    };
    console.log('[handleAddTask] Sending payload:', payload);

    const normalizedSearch = debouncedSearchQuery.trim().toLowerCase();
    const matchesStatus = filter === 'All'
      || filter === status
      || (filter === 'Overdue' && dueDate && new Date(dueDate).setHours(0, 0, 0, 0) < new Date().setHours(0, 0, 0, 0));
    const matchesSearch = !normalizedSearch
      || title.toLowerCase().includes(normalizedSearch)
      || description.toLowerCase().includes(normalizedSearch);
    const shouldShowInCurrentList = currentPage === 1 && matchesStatus && matchesSearch;

    setIsAddingTask(true);
    setIsTaskCreationPending(shouldShowInCurrentList);
    taskSubmitLock.current = true;
    let optimisticDemoTaskId = null;
    try {
      if (isDemoSession) {
        const now = new Date().toISOString();
        const demoData = readDemoData();
        const assignedUsers = assignedTo
          .map(id => usersList.find(person => String(person._id) === String(id))
            || demoData?.users?.find(person => String(person._id) === String(id))
            || { _id: id, isDemo: true });
        optimisticDemoTaskId = `demo-task-local-${Date.now()}`;
        const optimisticTask = {
          _id: optimisticDemoTaskId, ...payload, dueDate: payload.dueDate || now,
          isDemo: true, isSeeded: false, user, assignedBy: user, assignedTo: assignedUsers,
          createdAt: now, updatedAt: now, activityLog: [],
        };
        saveDemoTaskList([optimisticTask, ...(demoData?.tasks || [])], true);
        if (shouldShowInCurrentList) setTasks(currentTasks => [optimisticTask, ...currentTasks]);
      }
      const res = await api.post('/tasks', payload);
      console.log('[handleAddTask] ✅ Task created:', res.data);
      if (isDemoSession) {
        const currentDemoTasks = readDemoData()?.tasks || [];
        const createdAt = new Date(res.data?.createdAt || Date.now()).getTime();
        const reconciledTasks = currentDemoTasks.filter(task => (
          task._id !== optimisticDemoTaskId
          && !(task.isDemo && task.isSeeded !== true && task.title === payload.title
            && Math.abs(new Date(task.createdAt || 0).getTime() - createdAt) < 5000)
        ));
        saveDemoTaskList([res.data, ...reconciledTasks]);
      }
      if (shouldShowInCurrentList) {
        setNewlyCreatedTaskId(res.data?._id?.toString() || null);
        setTasks(currentTasks => {
          const createdTaskId = res.data?._id?.toString();
          const withoutCreatedTask = currentTasks.filter(task => (
            task._id?.toString() !== createdTaskId
            && task._id?.toString() !== optimisticDemoTaskId
          ));
          return sortOrder === 'latest'
            ? [res.data, ...withoutCreatedTask]
            : [...withoutCreatedTask, res.data];
        });
      }
      setIsTaskCreationPending(false);
      await refreshTaskDataAfterMutation({ refreshWeekly: true });
      setTitle('');
      setDescription('');
      setStatus('Pending');
      setAssignedTo([]);
      setDueDate('');
      setTaskCreated(true);
      if (taskCreatedTimer.current) clearTimeout(taskCreatedTimer.current);
      taskCreatedTimer.current = setTimeout(() => setTaskCreated(false), 3500);
    } catch (error) {
      if (isDemoSession && optimisticDemoTaskId) {
        saveDemoTaskList((readDemoData()?.tasks || []).filter(task => task._id !== optimisticDemoTaskId));
        setTasks(currentTasks => currentTasks.filter(task => task._id !== optimisticDemoTaskId));
      }
      const msg = error.response?.data?.message || error.message || 'Failed to create task';
      console.error('[handleAddTask] ❌ Error:', error.response?.status, msg);
      console.error('[handleAddTask] Full error:', error);
      setIsTaskCreationPending(false);
      setTaskError(`Error ${error.response?.status || ''}: ${msg}`);
    } finally {
      taskSubmitLock.current = false;
      setIsAddingTask(false);
    }
  };

  useEffect(() => () => {
    if (taskCreatedTimer.current) clearTimeout(taskCreatedTimer.current);
  }, []);

  // 3. Handle Delete Task
  const handleDeleteTask = async (taskId) => {
    if (deleteTaskLocks.current.has(taskId)) return;
    const taskSnapshot = tasks;
    const statsSnapshot = stats;
    const pagesSnapshot = totalPages;
    const activitySnapshot = weeklyActivity;
    const taskToDelete = tasks.find(task => task._id === taskId);
    const demoTaskSnapshot = isDemoSession ? readDemoData()?.tasks || [] : null;
    deleteTaskLocks.current.add(taskId);
    setDeletingTaskIds(current => new Set(current).add(taskId));
    await new Promise(resolve => requestAnimationFrame(resolve));
    const removeTask = list => list?.filter(task => task._id !== taskId) || [];

    try {
      if (isDemoSession) {
        saveDemoTaskList(removeTask(demoTaskSnapshot), true);
        setTasks(removeTask(taskSnapshot));
      }
      await api.delete(`/tasks/${taskId}`);
      const nextTasks = removeTask(taskSnapshot);
      setTasks(nextTasks);
      cachedTasks = removeTask(cachedTasks);
      if (taskToDelete) {
        const nextStats = {
          ...statsSnapshot,
          total: Math.max(0, statsSnapshot.total - 1),
          pending: Math.max(0, statsSnapshot.pending - (taskToDelete.status === 'Pending' ? 1 : 0)),
          completed: Math.max(0, statsSnapshot.completed - (taskToDelete.status === 'Completed' ? 1 : 0)),
          inProgress: Math.max(0, (statsSnapshot.inProgress || 0) - (taskToDelete.status === 'In Progress' ? 1 : 0)),
          overdue: Math.max(0, (statsSnapshot.overdue || 0) - (taskToDelete.status !== 'Completed' && taskToDelete.dueDate && new Date(taskToDelete.dueDate) < new Date() ? 1 : 0))
        };
        setStats(nextStats);
        cachedStats = nextStats;
        if (taskToDelete.createdAt && new Date(taskToDelete.createdAt) >= new Date(Date.now() - 7 * 86400000)) {
          setWeeklyActivity(current => current.filter(activity => activity.createdAt !== taskToDelete.createdAt));
          cachedWeeklyActivity = activitySnapshot.filter(activity => activity.createdAt !== taskToDelete.createdAt);
        }
      }
      if (nextTasks.length === 0 && currentPage > 1) {
        setCurrentPage(page => Math.max(1, page - 1));
        setTotalPages(Math.max(1, pagesSnapshot - 1));
        cachedTotalPages = Math.max(1, pagesSnapshot - 1);
      }
      setTaskPendingDelete(null);
      if (manageTasks) {
        await invalidateManageTasksQueries();
      } else if (!isTasksPage) {
        await queryClient.invalidateQueries({ queryKey: dashboardQueryKey, refetchType: 'all' });
      }
      const toastId = Date.now();
      setTaskToasts(current => [...current, { id: toastId, type: 'delete-success', message: 'Task deleted successfully.' }]);
      taskToastTimers.current.set(toastId, setTimeout(() => {
        setTaskToasts(current => current.filter(toast => toast.id !== toastId));
        taskToastTimers.current.delete(toastId);
      }, 3500));
    } catch (error) {
      if (isDemoSession && demoTaskSnapshot) {
        saveDemoTaskList(demoTaskSnapshot);
        setTasks(taskSnapshot);
      }
      console.error(error);
      const toastId = Date.now();
      setTaskToasts(current => [...current, { id: toastId, type: 'error', message: error.response?.data?.message || 'Failed to delete task. Please try again.' }]);
      taskToastTimers.current.set(toastId, setTimeout(() => {
        setTaskToasts(current => current.filter(toast => toast.id !== toastId));
        taskToastTimers.current.delete(toastId);
      }, 4500));
    } finally {
      deleteTaskLocks.current.delete(taskId);
      setDeletingTaskIds(current => {
        const next = new Set(current);
        next.delete(taskId);
        return next;
      });
    }
  };

  const dismissTaskToast = (toastId) => {
    const timer = taskToastTimers.current.get(toastId);
    if (timer) clearTimeout(timer);
    taskToastTimers.current.delete(toastId);
    setTaskToasts(current => current.filter(toast => toast.id !== toastId));
  };

  const addTaskToast = useCallback((message, type = 'success') => {
    const toastId = Date.now() + Math.random();
    setTaskToasts(current => [...current, { id: toastId, type, message }]);
    taskToastTimers.current.set(toastId, setTimeout(() => {
      setTaskToasts(current => current.filter(toast => toast.id !== toastId));
      taskToastTimers.current.delete(toastId);
    }, type === 'success' ? 3500 : 4500));
  }, []);

  useEffect(() => {
    const toastMessage = location.state?.toastMessage;
    if (!toastMessage || handledToastLocationKey.current === location.key) return;

    handledToastLocationKey.current = location.key;
    addTaskToast(toastMessage);

    const nextState = { ...location.state };
    delete nextState.toastMessage;
    navigate(location.pathname, {
      replace: true,
      state: Object.keys(nextState).length ? nextState : null,
    });
  }, [addTaskToast, location.key, location.pathname, location.state, navigate]);

  useEffect(() => () => {
    taskToastTimers.current.forEach(timer => clearTimeout(timer));
  }, []);

  // 4. Initiate Edit State
  const toggleTaskExpanded = (taskId) => {
    setExpandedTaskIds(current => {
      const next = new Set(current);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const startEditing = (task) => {
    setEditingTask(task._id);
    setEditTitle(task.title);
    setEditDescription(task.description || '');
    setEditStatus(task.status);
    const assignedUsers = Array.isArray(task.assignedTo)
      ? task.assignedTo
      : task.assignedTo
        ? [task.assignedTo]
        : [];
    setEditAssignedTo(assignedUsers.map(assignee => (
      assignee?._id?.toString()
      || (typeof assignee === 'string' ? assignee : assignee?.toString?.())
    )).filter(Boolean));
    setEditDueDate(task.dueDate ? task.dueDate.split('T')[0] : '');
  };

  const cancelEditing = () => {
    setEditingTask(null);
    setUpdateError('');
  };

  // 5. Submit Updated Task
  const [updateError, setUpdateError] = useState('');

  const handleUpdateTask = async (e, taskId) => {
    e.preventDefault();
    if (updateTaskLock.current || isUpdating) return;
    setUpdateError('');

    // Members can only update status — don't require title
    if (manageTasks && user?.role?.toLowerCase() === 'admin' && !editTitle.trim()) return;

    const previousTask = tasks.find(task => task._id === taskId);
    updateTaskLock.current = true;
    setIsUpdating(true);
    try {
      // Manage Tasks admins can edit all fields; assigned users update status.
      const payload = manageTasks && user?.role?.toLowerCase() === 'admin'
        ? { title: editTitle, description: editDescription, status: editStatus, assignedTo: editAssignedTo, dueDate: editDueDate }
        : { status: editStatus };

      console.log('[handleUpdateTask] Sending payload:', payload);
      if (previousTask) {
        const optimisticPayload = { ...payload };
        if (isDemoSession && Array.isArray(optimisticPayload.assignedTo)) {
          const demoUsers = readDemoData()?.users || [];
          optimisticPayload.assignedTo = optimisticPayload.assignedTo.map(id => (
            usersList.find(person => String(person._id) === String(id))
            || demoUsers.find(person => String(person._id) === String(id))
            || { _id: id, isDemo: true }
          ));
        } else {
          delete optimisticPayload.assignedTo;
        }
        const optimisticTask = { ...previousTask, ...optimisticPayload, updatedAt: new Date().toISOString() };
        setTasks(current => current.map(task => task._id === taskId ? optimisticTask : task));
        if (isDemoSession) {
          const demoTasks = readDemoData()?.tasks || [];
          saveDemoTaskList(demoTasks.map(task => String(task._id) === String(taskId) ? optimisticTask : task), true);
        }
        if (Array.isArray(cachedTasks)) {
          cachedTasks = cachedTasks.map(task => task._id === taskId ? optimisticTask : task);
        }
      }

      await api.put(`/tasks/${taskId}`, payload);
      await refreshTaskDataAfterMutation();
      setEditingTask(null);
      addTaskToast('Task updated successfully');
    } catch (error) {
      if (previousTask) {
        setTasks(current => current.map(task => task._id === taskId ? previousTask : task));
        if (isDemoSession) {
          const demoTasks = readDemoData()?.tasks || [];
          saveDemoTaskList(demoTasks.map(task => String(task._id) === String(taskId) ? previousTask : task));
        }
        if (Array.isArray(cachedTasks)) {
          cachedTasks = cachedTasks.map(task => task._id === taskId ? previousTask : task);
        }
      }
      const msg = error.response?.data?.message || error.message || 'Failed to update task';
      console.error('[handleUpdateTask] ❌', error.response?.status, msg);
      setUpdateError(msg);
      addTaskToast(msg, 'error');
    } finally {
      updateTaskLock.current = false;
      setIsUpdating(false);
    }
  };

  // 6. Chat Logic
  const fetchChatMessages = async (task) => {
    setActiveChatTask(task);
    setIsLoadingChat(true);
    try {
      const res = await api.get(`/chat/${task._id}`);
      setChatMessages(Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      console.error("Failed to fetch chat:", error);
      setChatMessages([]);
    } finally {
      setIsLoadingChat(false);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim() || isSendingMessage) return;

    setIsSendingMessage(true);
    try {
      const res = await api.post('/chat/send', {
        taskId: activeChatTask?._id,
        message: newMessage.trim()
      });
      setChatMessages(prev => [...(Array.isArray(prev) ? prev : []), res.data]);
      setNewMessage('');
    } catch (error) {
      alert(error.response?.data?.message || "Failed to send message");
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleLogout = () => {
    if (isLoggingOut) return;
    setShowLogoutConfirm(true);
  };

  const performLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    setLogoutError(null);
    const start = Date.now();
    try {
      await api.post('/auth/logout');
    } catch (error) {
      setIsLoggingOut(false);
      setLogoutError(error.response?.data?.message || 'Logout failed. Please try again.');
      return;
    }
    // Clear cache on logout
    cachedTasks = null;
    cachedStats = null;
    cachedTotalPages = null;
    cachedWeeklyActivity = null;
    cachedTasksRequestKey = null;
    cachedTasksAt = 0;
    const remaining = Math.max(0, 800 - (Date.now() - start));
    setTimeout(() => {
      logout();
      navigate('/login', { replace: true });
    }, remaining);
  };

  const handleDemoLogout = () => {
    if (demoLogoutStartedRef.current) return;
    demoLogoutStartedRef.current = true;
    queryClient.removeQueries({ queryKey: ['dashboard-overview', user._id] });
    queryClient.removeQueries({ queryKey: ['admin-manage-tasks', user._id] });
    cachedTasks = null;
    cachedStats = null;
    cachedTotalPages = null;
    cachedWeeklyActivity = null;
    cachedTasksRequestKey = null;
    cachedTasksAt = 0;

    performInstantDemoLogout({ user, logout, navigate });
  };

  const handleRefreshManageTasks = async () => {
    if (isRefreshingManageTasks) return;
    setIsRefreshingManageTasks(true);
    try {
      await invalidateManageTasksQueries();
    } finally {
      setIsRefreshingManageTasks(false);
    }
  };

  // AI Brief Renderer Component - SaaS-style bullets with clean pluralization
  const AIBriefRenderer = ({ brief }) => {
    if (!brief) return null;
    
    const lines = brief.split('\n').filter(line => line.trim());
    
    return (
      <div className="space-y-2">
        {lines.map((line, index) => {
          const trimmed = line.trim();
          // Match bullet lines starting with - or •
          const bulletMatch = trimmed.match(/^[-•]\s*(.+)$/);
          if (bulletMatch) {
            const content = bulletMatch[1];
            return (
              <div key={index} className="flex items-start gap-2">
                <span className="text-emerald-400 shrink-0 mt-0.5">•</span>
                <span className="text-slate-200 leading-relaxed">{content}</span>
              </div>
            );
          }
          // Non-bullet lines (fallback)
          return <div key={index} className="text-slate-200 leading-relaxed">{trimmed}</div>;
        })}
      </div>
    );
  };

  const handleRefreshYourTasks = async () => {
    if (isRefreshingYourTasks) return;
    setIsRefreshingYourTasks(true);
    try {
      await fetchTasks(true);
    } finally {
      setIsRefreshingYourTasks(false);
    }
  };

  return (
    <>
      {isNavigatingToManageTasks && <Loader overlay />}
      <div className="min-h-screen sm:h-screen bg-slate-900 text-white flex flex-col sm:flex-row sm:overflow-hidden relative overflow-x-hidden">

      {/* Subtle Green Ambient Glows - Top-Left & Bottom-Right */}
      <div className="pointer-events-none fixed -top-32 -left-32 w-80 sm:w-[480px] h-80 sm:h-[480px] bg-emerald-500/10 rounded-full blur-3xl z-0" />
      <div className="pointer-events-none fixed -bottom-32 -right-32 w-80 sm:w-[480px] h-80 sm:h-[480px] bg-emerald-500/10 rounded-full blur-3xl z-0" />

      {/* Main Content Area */}
      <main ref={mainContentRef} onScroll={() => { if (workloadTooltip) setWorkloadTooltip(null); }} className={clsx("flex-1 sm:overflow-y-auto no-scrollbar min-h-screen sm:h-full pt-40 p-5 relative z-10 scroll-smooth overscroll-contain", isTasksPage ? "sm:pt-8 sm:px-8 lg:px-10" : "sm:pt-10 sm:p-14")} style={{ marginLeft: 'var(--taskpilot-sidebar-w, 0px)' }}>
        <header className={clsx("flex gap-4", manageTasks ? "flex-col sm:flex-row sm:items-start sm:justify-between" : "flex-col sm:flex-row sm:items-center sm:justify-between", isTasksPage ? "mb-6" : "mb-10")}>
          <div className="min-w-0">
            <h1 className={clsx("font-bold text-white mb-2", isTasksPage ? "text-xl sm:text-2xl" : "text-2xl")}>{manageTasks ? 'Manage Tasks' : isTasksPage ? 'Your Tasks' : <>Hi, <span className={getRoleDetails(user?.role).textClass}>{user?.name || 'User'}</span></>}</h1>
            <p className={clsx("text-slate-400 font-medium", isTasksPage ? "text-xs sm:text-sm" : "text-sm")}>
              {isTasksPage ? (manageTasks ? 'Create, assign, and manage tasks across your team.' : 'Tasks assigned to you, with progress and due dates.') : isPendingApproval
                ? "Your account is awaiting admin approval. You'll get full access once your account is approved."
                : 'Here are your active tasks for today.'}
            </p>
          </div>
          {!isTasksPage && user?.role?.toLowerCase() === 'admin' && !isPendingApproval && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:ml-auto">
              <button
                type="button"
                onClick={() => {
                  setIsNavigatingToManageTasks(true);
                  window.setTimeout(() => navigate('/admin/tasks#create-task'), 250);
                }}
                className="inline-flex min-h-10 w-auto shrink-0 items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-2.5 py-2 text-sm font-medium text-white transition-colors duration-200 hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                <span>Create Task</span>
              </button>
              <button
                type="button"
                onClick={handleFetchAiBrief}
                disabled={aiBriefLoading}
                className="inline-flex min-h-10 w-auto shrink-0 items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/15 hover:bg-emerald-500/25 px-4 py-2 text-sm font-medium text-emerald-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {aiBriefLoading ? (
                  <div className="w-4 h-4 border-2 border-emerald-400/30 border-t-emerald-400 rounded-full animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                <span>AI Brief</span>
              </button>
            </div>
          )}
          {!isTasksPage && user?.role?.toLowerCase() !== 'admin' && !isPendingApproval && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:ml-auto">
              <button
                type="button"
                onClick={handleFetchAiBrief}
                disabled={aiBriefLoading}
                className="inline-flex min-h-10 w-auto shrink-0 items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/15 hover:bg-emerald-500/25 px-4 py-2 text-sm font-medium text-emerald-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {aiBriefLoading ? (
                  <div className="w-4 h-4 border-2 border-emerald-400/30 border-t-emerald-400 rounded-full animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                <span>AI Brief</span>
              </button>
            </div>
          )}
          {manageTasks && user?.role?.toLowerCase() === 'admin' && (
            <RefreshButton
              onClick={handleRefreshManageTasks}
              disabled={isRefreshingManageTasks}
              ariaLabel="Refresh Manage Tasks data"
              className="w-full sm:w-auto self-stretch sm:self-start"
            />
          )}
          {isTasksPage && !manageTasks && (
            <RefreshButton
              onClick={handleRefreshYourTasks}
              disabled={isRefreshingYourTasks || refreshingTasks}
              ariaLabel="Refresh Your Tasks"
              className="w-full sm:w-auto self-stretch sm:self-start"
            />
          )}
        </header>

        {/* AI Brief Collapsible Card */}
        {aiBriefOpen && !isTasksPage && (
          <div className="mb-6 animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="bg-slate-900/80 border border-emerald-500/20 rounded-2xl p-4 text-sm text-slate-200 flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                {aiBriefLoading ? (
                  <div className="flex items-center gap-2 text-slate-400">
                    <div className="w-4 h-4 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
                    <span className="font-medium">Generating AI brief...</span>
                  </div>
                ) : aiBriefError ? (
                  <p className="text-red-400">{aiBriefError}</p>
        ) : aiBriefData ? (
          <AIBriefRenderer brief={aiBriefData} />
        ) : null}
              </div>
              <button
                type="button"
                onClick={() => { setAiBriefOpen(false); setAiBriefData(null); setAiBriefError(null); }}
                className="shrink-0 p-1 hover:bg-white/10 rounded-lg text-slate-400 hover:text-white transition-colors"
                aria-label="Close AI Brief"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {isDemoUser && (
          <div
            className={clsx(
              'mb-6 flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 shadow-lg',
              isDemoAdmin ? 'shadow-emerald-500/10' : 'shadow-blue-500/10'
            )}
            style={isDemoAdmin
              ? { borderColor: 'rgba(16, 185, 129, 0.4)', backgroundColor: 'rgba(16, 185, 129, 0.1)' }
              : { borderColor: 'rgba(59, 130, 246, 0.4)', backgroundColor: 'rgba(59, 130, 246, 0.1)' }}
          >
            <div className="flex min-w-0 flex-1 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2.5">
              <span className={clsx(
                'text-xs font-bold sm:text-sm',
                isDemoAdmin ? 'text-white-300' : 'text-white-300'
              )}>Demo Mode</span>
              <RoleBadge role={demoRole} />
            </div>
            <button
              type="button"
              onClick={handleDemoLogout}
              className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-red-400/50 bg-red-500/80 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout from Demo
            </button>
          </div>
        )}

        {/* Top Completion Alert (Admin Only) */}
        {completionAlert && (
          <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[100] w-[90vw] max-w-md animate-in slide-in-from-top-4 duration-500">
            <div className="bg-emerald-600/90 backdrop-blur-xl border border-emerald-400/50 rounded-2xl p-4 flex items-center gap-4 shadow-2xl shadow-emerald-500/20">
              <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center shrink-0">
                {extraCount > 0 ? <LayoutGrid className="w-6 h-6 text-white" /> : <CheckCircle2 className="w-6 h-6 text-white" />}
              </div>
              <div className="flex-1">
                <p className="text-white text-sm font-bold">
                  {extraCount > 0 ? "Multiple Tasks Finalized" : "Task Completed!"}
                </p>
                <p className="text-emerald-50 text-xs opacity-90">
                  <span className="font-black underline">{completionAlert.user}</span> finalized <span className="font-bold italic">"{completionAlert.taskTitle}"</span>
                  {extraCount > 0 && <span className="ml-1 font-bold text-white bg-white/20 px-1.5 py-0.5 rounded text-[10px]">+{extraCount} more update(s)</span>}
                </p>
              </div>
              <button 
                onClick={() => {
                  setCompletionAlert(null);
                  setExtraCount(0);
                }}
                className="p-1 hover:bg-white/10 rounded-lg text-white/70 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {!isTasksPage && isPendingApproval && (
          <PendingApprovalBanner user={user} />
        )}

        {/* One-time Urgency Toast (Hidden for Admin/Pending User) */}
        {showReminder && user?.role?.toLowerCase() !== 'admin' && !isPendingApproval && (
          <div className="mb-6 animate-in fade-in slide-in-from-top-4 duration-500">
            <div className="bg-amber-500/10 border border-amber-500/20 rounded-2xl p-4 flex items-center justify-between shadow-[0_0_15px_rgba(245,158,11,0.05)]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-amber-500/20 rounded-full flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-amber-500" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-amber-500">Pending Tasks</h4>
                    <p className="text-xs text-slate-400">
                      {urgentTasksCount > 0 
                        ? <>You have <span className="text-amber-200 font-bold">{urgentTasksCount} {urgentTasksCount === 1 ? 'task' : 'tasks'}</span> due tomorrow. Don't forget to check them!</>
                        : <>You have <span className="text-amber-200 font-bold">{pendingCount} pending {pendingCount === 1 ? 'task' : 'tasks'}</span>. Keep up the great work!</>
                      }
                    </p>
                </div>
              </div>
              <button 
                onClick={() => setShowReminder(false)}
                className="p-2 hover:bg-amber-500/10 rounded-xl text-slate-500 hover:text-amber-500 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Pending User Onboarding Tutorial OR Normal Dashboard Content */}
        {isPendingApproval ? (
          <PendingUserTutorial />
        ) : (
          <>
            {!isTasksPage && <>
            {showColdStartNotice && (loadingTasks || loadingWeekly) && (
              <p className="mb-3 text-xs font-medium text-emerald-300 animate-pulse motion-reduce:animate-none">
                Connecting to server, please wait...
              </p>
            )}
            {/* Stats Cards Row */}
        <div className={clsx("grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-y-3 gap-x-3 sm:gap-x-4 mb-12", !loadingTasks && stats && contentFadeClass)}>
          {loadingTasks ? (
            <>
              <StatsSkeletonCard />
              <StatsSkeletonCard />
              <StatsSkeletonCard />
              <StatsSkeletonCard />
              <StatsSkeletonCard />
            </>
          ) : stats ? (
            <>
              {/* Total Tasks */}
              <div className="min-h-[104px] rounded-2xl p-3 sm:p-4 flex flex-col justify-center shadow-sm shadow-black/10 transition-colors duration-150" style={{ backgroundColor: '#2D3439' }}>
                <h3 className="text-slate-400 text-[10px] sm:text-xs font-semibold mb-1 uppercase tracking-wider">Total Tasks</h3>
                <p className="text-[28px] leading-none font-bold text-white">{stats.total}</p>
                <p className="text-xs font-medium text-slate-400 mt-1">Assigned to you</p>
              </div>
              
              {/* Pending Tasks */}
              <div className="min-h-[104px] rounded-2xl p-3 sm:p-4 flex flex-col justify-center shadow-sm shadow-black/10 transition-colors duration-150" style={{ backgroundColor: '#2D3439' }}>
                <h3 className="text-slate-400 text-[10px] sm:text-xs font-semibold mb-1 uppercase tracking-wider">Pending</h3>
                <p className="text-[28px] leading-none font-bold text-amber-500">{stats.pending}</p>
                <p className="text-xs font-medium text-slate-400 mt-1">Not started yet</p>
              </div>
              
              {/* In Progress Tasks */}
              <div className="min-h-[104px] rounded-2xl p-3 sm:p-4 flex flex-col justify-center shadow-sm shadow-black/10 transition-colors duration-150" style={{ backgroundColor: '#2D3439' }}>
                <h3 className="text-slate-400 text-[10px] sm:text-xs font-semibold mb-1 uppercase tracking-wider">In Progress</h3>
                <p className="text-[28px] leading-none font-bold text-sky-500">{stats.inProgress || 0}</p>
                <p className="text-xs font-medium text-slate-400 mt-1">Work underway</p>
              </div>
              
              {/* Completed Tasks */}
              <div className="min-h-[104px] rounded-2xl p-3 sm:p-4 flex flex-col justify-center shadow-sm shadow-black/10 transition-colors duration-150" style={{ backgroundColor: '#2D3439' }}>
                <h3 className="text-slate-400 text-[10px] sm:text-xs font-semibold mb-1 uppercase tracking-wider">Completed</h3>
                <p className="text-[28px] leading-none font-bold text-emerald-500">{stats.completed}</p>
                <p className="text-xs font-medium text-slate-400 mt-1">Successfully finished</p>
              </div>
              
              {/* Overdue Tasks */}
              <div className="min-h-[104px] rounded-2xl p-3 sm:p-4 flex flex-col justify-center shadow-sm shadow-black/10 transition-colors duration-150" style={{ backgroundColor: '#2D3439' }}>
                <h3 className="text-slate-400 text-[10px] sm:text-xs font-semibold mb-1 uppercase tracking-wider">Overdue</h3>
                <p className="text-[28px] leading-none font-bold text-red-500">{stats.overdue || 0}</p>
                <p className="text-xs font-medium text-slate-400 mt-1">Past deadline</p>
              </div>
            </>
          ) : (
            <>
              {['Total Tasks', 'Pending', 'In Progress', 'Completed', 'Overdue'].map(label => (
                <div key={label} className="min-h-[104px] rounded-2xl p-3 sm:p-4 flex flex-col justify-center shadow-sm shadow-black/10" style={{ backgroundColor: '#2D3439' }}>
                  <h3 className="text-slate-400 text-[10px] sm:text-xs font-semibold mb-1 uppercase tracking-wider">{label}</h3>
                  <p className="text-[28px] leading-none font-bold text-white">—</p>
                </div>
              ))}
            </>
          )}
        </div>

        {/* Overall Progress and Weekly Task Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mb-8 items-stretch">
          <div className="lg:col-span-4 min-w-0">
            <TaskProgressBar stats={stats} loading={loadingTasks} />
          </div>

          {/* Weekly Task Activity Chart */}
          <div className="lg:col-span-8 min-w-0 bg-slate-900 border border-slate-700/50 rounded-2xl px-4 pt-3.5 pb-4 sm:px-5 sm:pt-4 sm:pb-5 shadow-lg">
          <h2 className="text-base font-semibold text-white mb-4">
            {chartTitle}
          </h2>
          {loadingWeekly ? (
            <div className="h-[250px] flex flex-col rounded-xl border border-slate-800 px-4 pt-3 pb-3" aria-label="Loading activity chart">
              <svg className="w-full min-h-0 flex-1" viewBox="0 0 700 140" preserveAspectRatio="none" aria-hidden="true">
                {[18, 44, 70, 96, 122].map(y => (
                  <line key={y} x1="0" y1={y} x2="700" y2={y} stroke="#475569" strokeOpacity="0.35" strokeDasharray="3 5" />
                ))}
                <path
                  d="M0 70 C50 68 75 59 120 62 S190 75 240 69 S310 58 360 62 S430 73 480 68 S550 59 600 63 S660 70 700 65"
                  fill="none"
                  stroke="#64748b"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="animate-pulse"
                />
              </svg>
              <div className="flex justify-between gap-3 px-1 pt-2" aria-hidden="true">
                {Array.from({ length: 7 }, (_, index) => (
                  <span key={index} className="h-2 w-5 rounded-sm bg-slate-700/60 animate-pulse" />
                ))}
              </div>
            </div>
          ) : chartError ? (
            <div className="h-[250px] flex items-center justify-center bg-red-500/5 border border-red-500/20 text-red-400 rounded-xl">
              <p>{chartError}</p>
            </div>
          ) : weeklyActivity.every(d => d.count === 0) ? (
            <div className="h-[250px] flex flex-col items-center justify-center bg-transparent rounded-xl border border-slate-800 text-slate-500 text-center px-4">
              <Calendar className="w-8 h-8 mb-2 opacity-30" />
              {isPendingApproval ? (
                <>
                  <p className="text-sm font-bold text-slate-300">No task activity yet.</p>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm">Analytics will appear after your account is approved and tasks are assigned.</p>
                </>
              ) : (
                <p className="text-sm font-medium">{emptyStateMessage}</p>
              )}
            </div>
          ) : (
            <div className="h-[250px] w-full min-w-0 relative overflow-hidden" style={{ top: '25px' }}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={300}>
                <AreaChart data={weeklyActivity} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="weeklyTaskActivityFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#10b981" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid horizontal vertical={false} stroke="#64748b" strokeDasharray="3 5" opacity={0.18} />
                  <XAxis 
                    dataKey="day" 
                    tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 500 }}
                    tickLine={false} 
                    axisLine={false} 
                  />
                  <YAxis 
                    tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 500 }}
                    tickLine={false} 
                    axisLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: '#1e293b', 
                      borderColor: '#475569', 
                      borderRadius: '12px',
                      color: '#f8fafc' 
                    }}
                    labelStyle={{ fontWeight: 'bold', color: '#10b981' }}
                  />
                  <Area
                    type="monotone" 
                    dataKey="count" 
                    name={tooltipLabel}
                    stroke="#10b981"
                    strokeWidth={2}
                    fill="url(#weeklyTaskActivityFill)"
                    activeDot={{ r: 4, stroke: '#064e3b', strokeWidth: 1.5, fill: '#34d399' }}
                    dot={{ r: 2.5, stroke: '#34d399', strokeWidth: 1, fill: '#0f0f0f' }}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/tasks')}
          className="group mt-6 w-full rounded-2xl border border-slate-700/50 bg-slate-800/50 p-4 sm:p-5 text-left shadow-sm shadow-black/10 transition-colors duration-150 hover:border-slate-600/70 hover:bg-slate-800/70 focus-visible:ring-2 focus-visible:ring-emerald-500/50"
        >
          <span className="flex items-center gap-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700/50 bg-slate-800/50 text-slate-400">
              <ListTodo className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-white">Your Tasks</span>
              <span className="mt-1 block text-xs text-slate-400">View and manage all your tasks.</span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-slate-500 transition-all group-hover:translate-x-1 group-hover:text-emerald-400" aria-hidden="true" />
          </span>
        </button>
        </>}

        {isTasksPage && <div>
          {manageTasks && user?.role?.toLowerCase() === 'admin' && (
            <div className="grid grid-cols-2 gap-3 mb-5 sm:grid-cols-3 xl:grid-cols-5">
              {loadingTeamAnalytics && !teamAnalytics ? (
                ['Total', 'Pending', 'In Progress', 'Completed', 'Overdue'].map(label => (
                  <div key={label} className="cursor-default rounded-2xl border border-slate-700/40 bg-slate-900/80 p-4 shadow-lg">
                    <p className="text-xs font-medium text-slate-400">{label}</p>
                    <div className="mt-2 h-7 w-12 animate-pulse rounded bg-slate-700/60" />
                    <div className="mt-1.5 h-3 w-24 max-w-full animate-pulse rounded bg-slate-700/40" />
                  </div>
                ))
              ) : [
                { label: 'Total', value: teamAnalytics?.stats?.total ?? '—', subtitle: 'All team tasks', color: 'text-white' },
                { label: 'Pending', value: teamAnalytics?.stats?.pending ?? '—', subtitle: 'Not started yet', color: 'text-amber-300' },
                { label: 'In Progress', value: teamAnalytics?.stats?.inProgress ?? '—', subtitle: 'Currently active', color: 'text-sky-300' },
                { label: 'Completed', value: teamAnalytics?.stats?.completed ?? '—', subtitle: 'Finished tasks', color: 'text-emerald-300' },
                { label: 'Overdue', value: teamAnalytics?.stats?.overdue ?? '—', subtitle: 'Past due date', color: 'text-red-300' }
              ].map(stat => (
                <div
                  key={stat.label}
                  className="cursor-default rounded-2xl border border-slate-700/40 bg-slate-900/80 p-4 shadow-lg"
                >
                  <p className="text-xs font-medium text-slate-400">{stat.label}</p>
                  <p className={clsx("mt-1.5 text-2xl font-bold", stat.color)}>{stat.value}</p>
                  <p className="mt-1 text-xs text-slate-400">{stat.subtitle}</p>
                </div>
              ))}
            </div>
          )}
          {manageTasks && user?.role?.toLowerCase() === 'admin' && (
            <section className="mb-5 h-auto min-h-0 self-start cursor-default rounded-2xl border border-slate-700/40 bg-slate-900/80 p-4 pb-6 shadow-lg sm:p-5 sm:pb-6">
              <div className="mb-4 flex flex-row items-center justify-between gap-2 sm:gap-2.5">
                <h2 className="whitespace-nowrap text-base font-bold sm:text-lg">Team Workload</h2>
                <div className="relative w-[150px] shrink-0 sm:w-44" ref={workloadSortRef}>
                  <button
                    type="button"
                    onClick={() => setIsWorkloadSortOpen(!isWorkloadSortOpen)}
                    className="w-full cursor-pointer flex items-center justify-between bg-slate-800 border border-slate-700/80 rounded-xl px-4 py-2.5 text-xs font-medium text-slate-200 outline-none transition-colors hover:border-slate-600 focus:border-slate-500/50 focus:ring-2 focus:ring-slate-500/20 sm:text-sm"
                  >
                    <span>{teamWorkloadSort === 'mostAssigned' ? 'Most Assigned' : 'Lowest Progress'}</span>
                    <ChevronDown className={clsx("w-4 h-4 transition-transform text-slate-400", isWorkloadSortOpen && "rotate-180")} />
                  </button>

                  {isWorkloadSortOpen && (
                    <div className="absolute right-0 left-0 sm:left-auto sm:w-44 mt-1 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl z-[100] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                      {[
                        { val: 'mostAssigned', label: 'Most Assigned' },
                        { val: 'lowestProgress', label: 'Lowest Progress' }
                      ].map(opt => (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => {
                            setTeamWorkloadSort(opt.val);
                            setTeamWorkloadPage(1);
                            setIsWorkloadSortOpen(false);
                          }}
                          className={clsx(
                            "w-full text-left cursor-pointer px-4 py-2.5 text-sm font-medium transition-colors border-b border-slate-700/50 last:border-0 hover:bg-sky-600 hover:text-white",
                            teamWorkloadSort === opt.val ? "bg-slate-700 text-white" : "text-slate-300"
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {teamAnalyticsError && (
                <p role="alert" className="mb-3 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-300">
                  Unable to load team analytics: {teamAnalyticsError}
                </p>
              )}
              {/* Mobile Stacked Cards (< 768px) */}
              <div className="space-y-2.5 overflow-visible md:hidden">
                {paginatedTeamWorkload.map(member => {
                  const isSelectedMember = activeWorkloadMember?._id === member._id;
                  return (
                    <div
                      key={`mobile-${member._id}`}
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSelectedMember}
                      onClick={() => handleTeamWorkloadMemberClick(member)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          handleTeamWorkloadMemberClick(member);
                        }
                      }}
                      className={clsx(
                        'cursor-pointer overflow-visible rounded-xl border p-3.5 text-slate-200 transition-colors hover:bg-slate-800/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500/70',
                        isSelectedMember
                          ? 'border-slate-700/70 bg-slate-800/70 hover:bg-slate-800/70'
                          : 'border-slate-800/90 bg-slate-900/60'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <UserAvatar user={member} size="sm" />
                          <span className="truncate text-sm font-medium text-slate-100">{member.name}</span>
                        </div>
                        <RoleBadge role={member.role} />
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-md border border-slate-700/70 bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                          <span className="text-slate-400">Assigned:</span>
                          <span className={member.assigned === 0 ? 'text-slate-500' : 'font-semibold text-slate-100'}>{member.assigned}</span>
                        </span>
                        <span className={clsx(
                          'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium',
                          member.overdue > 0
                            ? 'border-red-500/30 bg-red-500/10 text-red-300'
                            : 'border-slate-800 bg-slate-800/50 text-slate-500'
                        )}>
                          <span>Overdue:</span>
                          <span className="font-semibold">{member.overdue}</span>
                        </span>
                      </div>
                      <div className="mt-3 overflow-visible">
                        <SegmentedWorkloadProgress
                          member={member}
                          fullWidth
                          onTooltipShow={setWorkloadTooltip}
                          onTooltipHide={() => setWorkloadTooltip(null)}
                        />
                      </div>
                    </div>
                  );
                })}
                {!loadingTeamAnalytics && !teamAnalyticsError && (teamAnalytics?.workload || []).length === 0 && (
                  <p className="px-3 py-8 text-center text-sm text-slate-500">No team members found.</p>
                )}
                {teamAnalyticsError && (teamAnalytics?.workload || []).length === 0 && (
                  <p className="px-3 py-8 text-center text-sm text-slate-400">Team workload is unavailable.</p>
                )}
                {loadingTeamAnalytics && (teamAnalytics?.workload || []).length === 0 && (
                  Array.from({ length: 5 }, (_, index) => (
                    <div key={`workload-mobile-skeleton-${index}`} className="animate-pulse rounded-xl border border-slate-800/80 bg-slate-900/50 p-3.5 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="h-5 w-32 rounded bg-slate-700/50" />
                        <div className="h-5 w-14 rounded-full bg-slate-700/50" />
                      </div>
                      <div className="flex gap-2">
                        <div className="h-5 w-20 rounded bg-slate-700/40" />
                        <div className="h-5 w-20 rounded bg-slate-700/40" />
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-700/50" />
                    </div>
                  ))
                )}
              </div>

              {/* Desktop Table (>= 768px) */}
              <div
                className="hidden md:block h-auto min-h-0 self-start overflow-x-auto lg:overflow-visible"
                onScroll={() => { if (workloadTooltip) setWorkloadTooltip(null); }}
              >
                <table className="w-full min-w-[600px] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-slate-400">
                    <tr className="border-b border-slate-700/60">
                      <th className="px-3 py-3 font-semibold">User</th>
                      <th className="w-28 px-3 py-3 font-semibold">Role</th>
                      <th className="px-3 py-3 font-semibold">Assigned</th>
                      <th className="px-3 py-3 font-semibold">Overdue</th>
                      <th className="px-3 py-3 font-semibold">Progress</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700/40 overflow-visible">
                    {paginatedTeamWorkload.map(member => {
                      const isSelectedMember = activeWorkloadMember?._id === member._id;

                      return (
                      <tr
                        key={member._id}
                        role="button"
                        tabIndex={0}
                        aria-pressed={isSelectedMember}
                        onClick={() => handleTeamWorkloadMemberClick(member)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            handleTeamWorkloadMemberClick(member);
                          }
                        }}
                        className={clsx(
                          'cursor-pointer overflow-visible text-slate-200 transition-colors hover:bg-slate-800/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500/70',
                          isSelectedMember && 'bg-slate-800/70 hover:bg-slate-800/70 border-slate-700/70 ring-1 ring-inset ring-slate-700/70'
                        )}
                      >
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <UserAvatar user={member} size="sm" />
                            <span className="font-medium">{member.name}</span>
                          </div>
                        </td>
                        <td className="w-28 px-3 py-2.5"><RoleBadge role={member.role} /></td>
                        <td className={clsx("px-3 py-2.5", member.assigned === 0 ? "text-slate-500" : "text-slate-300")}>
                          <span>{member.assigned}</span>
                        </td>
                        <td className={clsx("px-3 py-2.5", member.overdue > 0 ? "text-red-300" : "text-slate-600")}>{member.overdue}</td>
                        <td className="px-3 py-2.5 overflow-visible">
                          <SegmentedWorkloadProgress
                            member={member}
                            onTooltipShow={setWorkloadTooltip}
                            onTooltipHide={() => setWorkloadTooltip(null)}
                          />
                        </td>
                      </tr>
                      );
                    })}
                    {!loadingTeamAnalytics && !teamAnalyticsError && (teamAnalytics?.workload || []).length === 0 && (
                      <tr><td colSpan="5" className="px-3 py-8 text-center text-slate-500">No team members found.</td></tr>
                    )}
                    {teamAnalyticsError && (teamAnalytics?.workload || []).length === 0 && (
                      <tr><td colSpan="5" className="px-3 py-8 text-center text-slate-400">Team workload is unavailable.</td></tr>
                    )}
                    {loadingTeamAnalytics && (teamAnalytics?.workload || []).length === 0 && (
                      Array.from({ length: 5 }, (_, index) => (
                        <tr key={`workload-skeleton-${index}`} className="animate-pulse">
                          <td className="px-3 py-2.5"><div className="h-5 w-32 rounded bg-slate-700/50" /></td>
                          <td className="w-28 px-3 py-2.5"><div className="h-5 w-12 rounded-full bg-slate-700/50" /></td>
                          <td className="px-3 py-2.5"><div className="h-4 w-6 rounded bg-slate-700/50" /></td>
                          <td className="px-3 py-2.5"><div className="h-4 w-6 rounded bg-slate-700/50" /></td>
                          <td className="px-3 py-2.5"><div className="h-2 w-28 rounded-full bg-slate-700/50" /></td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {teamWorkloadTotalPages > 1 && <div className="mt-6 flex flex-col items-center justify-between gap-4 border-t border-slate-800 pt-6 sm:flex-row">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={teamWorkloadPage === 1}
                      onClick={() => setTeamWorkloadPage(page => Math.max(1, page - 1))}
                      className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span>Prev</span>
                    </button>
                    <span className="px-2 text-xs font-medium text-slate-400">Page {teamWorkloadPage} of {teamWorkloadTotalPages}</span>
                    <button
                      type="button"
                      disabled={teamWorkloadPage === teamWorkloadTotalPages}
                      onClick={() => setTeamWorkloadPage(page => Math.min(teamWorkloadTotalPages, page + 1))}
                      className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <span>Next</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
              </div>}
            </section>
          )}


          {/* Add Task Form Section */}
          {manageTasks && user?.role?.toLowerCase() === 'admin' && (
          <div id="create-task-form" className="scroll-mt-6 bg-slate-900/80 border border-slate-700/40 rounded-2xl p-4 sm:p-5 shadow-lg mb-5">
            <h2 className="text-base font-bold mb-4 sm:text-lg">Create Task</h2>
            
            {taskError && (
              <div className="bg-red-500/10 border border-red-500/20 text-red-400 px-3 py-2 rounded-lg text-sm mb-4">
                {taskError}
              </div>
            )}
            <form onSubmit={handleAddTask} className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Row 1 Col 1: Task Title */}
                <div className="col-span-12 lg:col-span-4">
                  <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block sm:text-sm">Task Title</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
                    placeholder="e.g. Design homepage"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-200 outline-none h-20 resize-none placeholder-slate-500"
                  />
                </div>

                {/* Row 1 Col 2: Description */}
                <div className="col-span-12 lg:col-span-5">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block sm:text-sm">Description</label>
                    <button
                      type="button"
                      onClick={handleGenerateAiDescription}
                      disabled={isGeneratingAi}
                      className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 px-2.5 py-1 rounded-md transition-all flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                      title="Generate description using AI based on Task Title"
                    >
                      {isGeneratingAi ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                          <span>Generating...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Generate with AI</span>
                        </>
                      )}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Add details..."
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-200 outline-none h-20 placeholder-slate-500"
                  />
                </div>

                {/* Row 1 Col 3: Status */}
                <div className="col-span-12 lg:col-span-3 relative" ref={statusRef}>
                  <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block sm:text-sm">Status</label>
                  <button
                    type="button"
                    onClick={() => setIsStatusOpen(!isStatusOpen)}
                    className="w-full flex items-center justify-between bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-200 outline-none h-11 lg:min-h-[80px] transition-colors"
                  >
                    {status}
                    <Clock className={clsx("w-4 h-4 transition-transform", isStatusOpen && "rotate-180")} />
                  </button>
                  
                  {isStatusOpen && (
                    <div className="absolute left-0 right-0 mt-1 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl z-[100] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                      <div className="max-h-48 overflow-y-auto no-scrollbar">
                        {[
                          { val: 'Pending', color: 'hover:bg-amber-500/10 hover:text-amber-400' },
                          { val: 'In Progress', color: 'hover:bg-sky-500/10 hover:text-sky-400' },
                          { val: 'Completed', color: 'hover:bg-emerald-500/10 hover:text-emerald-400' }
                        ].map(opt => (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() => { setStatus(opt.val); setIsStatusOpen(false); }}
                            className={clsx(
                              "w-full text-left px-4 py-2.5 text-sm font-medium transition-colors border-b border-slate-700/50 last:border-0",
                              status === opt.val ? "bg-slate-700 text-white" : "text-slate-300",
                              opt.color
                            )}
                          >
                            {opt.val}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Row 2 Col 1: Assign To */}
                <div className="col-span-12 lg:col-span-4">
                  <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block sm:text-sm">Assign To</label>
                  <AssigneeMultiSelect
                    idPrefix="create-task-assign"
                    users={usersList}
                    selectedIds={assignedTo}
                    onChange={setAssignedTo}
                    onOpen={fetchUsers}
                    triggerClassName="h-11 w-full flex items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm font-medium text-slate-200 outline-none transition-colors lg:min-h-[80px]"
                  />
                </div>

                {/* Row 2 Col 2: Due Date */}
                <div className="col-span-12 lg:col-span-5">
                  <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block sm:text-sm">Due Date</label>
                  <div className="date-input-wrapper">
                    <input
                      type="date"
                      min={new Date().toISOString().split('T')[0]}
                      required 
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className={clsx("w-full appearance-none bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-200 outline-none h-11 lg:min-h-[80px] transition-colors", !dueDate && "is-empty")}
                    />
                    {!dueDate && (
                      <span className="date-placeholder pointer-events-none absolute left-3 top-1/2 z-[1] -translate-y-1/2 select-none text-[13px] font-medium text-slate-500 sm:text-sm">dd-mm-yyyy</span>
                    )}
                    <Calendar className="custom-calendar-icon w-4 h-4 text-white-500" />
                  </div>
                </div>

                {/* Row 2 Col 3: Add Task Button */}
                <div className="col-span-12 lg:col-span-3">
                  <label className="hidden lg:block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 invisible select-none sm:text-sm">Action</label>
                  <button
                    type="submit"
                    disabled={isAddingTask || !title.trim()}
                    className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-medium py-2.5 px-4 rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed h-11 lg:min-h-[80px]"
                  >
                    {isAddingTask ? <Loader2 className="w-4 h-4 animate-spin" /> : "Add Task"}
                  </button>
                </div>
              </div>
            </form>
            {taskCreated && (
              <div role="status" className="task-success-message flex items-center gap-2 text-emerald-300 text-xs font-medium mt-3">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Task created successfully.</span>
              </div>
            )}
          </div>
          )}

          {/* Task List Section */}
          <div ref={allTasksSectionRef} className="w-full scroll-mt-20">
            <div className="bg-slate-900/80 border border-slate-700/40 rounded-2xl p-4 sm:p-5 min-h-[400px]" style={!isTasksPage ? { backgroundColor: '#141E37' } : undefined}>
              <div className="flex flex-col gap-4 mb-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold sm:text-xl">{manageTasks ? 'All tasks' : isTasksPage ? 'Assigned to you' : 'Your Tasks'}</h2>
                    {manageTasks && activeWorkloadMember && (
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentPage(1);
                          setSelectedWorkloadMember(null);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-700/80"
                      >
                        <span>{activeWorkloadMember.name}</span>
                        <span aria-hidden="true" className="text-slate-500">·</span>
                        <span className="font-semibold text-slate-100">Clear user filter</span>
                        <X className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      </button>
                    )}
                    {((!manageTasks && refreshingTasks) || (manageTasks && (manageTasksQuery.isPlaceholderData || (Boolean(activeWorkloadMember) && workloadMemberTasksQuery.isFetching && !workloadMemberTasksQuery.isPending)))) && (
                      <span role="status" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                        Updating
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(manageTasks
                      ? ['All', 'Pending', 'In Progress', 'Completed', 'Overdue', 'Unassigned']
                      : ['All', 'Pending', 'In Progress', 'Completed', 'Overdue']
                    ).map(f => (
                      <button 
                        key={f} 
                        onClick={() => {
                          setFilter(f);
                          setCurrentPage(1);
                        }}
                        className={clsx(
                          "px-3.5 py-1.5 text-xs font-semibold rounded-full border transition flex items-center gap-2 sm:text-sm", 
                          filter === f 
                            ? clsx(
                                f === 'All' && "bg-slate-800 text-white border-slate-800",
                                f === 'Unassigned' && "bg-slate-800 text-white border-slate-800",
                                f === 'Pending' && "bg-amber-500/15 text-amber-200 border-amber-500/30",
                                f === 'In Progress' && "bg-sky-500/15 text-sky-200 border-sky-500/30",
                                f === 'Completed' && "bg-emerald-500/15 text-emerald-200 border-emerald-500/30",
                                f === 'Overdue' && "bg-red-500/15 text-red-200 border-red-500/30"
                              )
                            : "bg-transparent border-slate-700 text-gray-400 hover:border-slate-500"
                        )}
                      >
                        {f}
                        {f === 'Overdue' && (stats?.overdue || 0) > 0 && (
                          <span className={clsx(
                            "w-2 h-2 rounded-full",
                            filter === 'Overdue' ? "bg-white" : "bg-red-500 animate-pulse"
                          )} />
                        )}
                        {f === 'Overdue' && (stats?.overdue || 0) > 0 && (
                          <span className="text-[10px] opacity-80 bg-black/20 px-1 rounded-sm">
                            {stats.overdue}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Search & Sort Controls */}
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    placeholder="Search by title, description, or assignee..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="flex-1 bg-slate-800 border border-slate-700/50 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-200 placeholder-slate-500 focus:border-slate-500/50 outline-none transition-colors"
                  />
                  <div className="relative sm:w-44 shrink-0" ref={sortRef}>
                    <button
                      type="button"
                      onClick={() => setIsSortOpen(!isSortOpen)}
                      className="w-full flex items-center justify-between bg-slate-800 border border-slate-700/80 rounded-xl px-4 py-2.5 text-xs font-medium text-slate-200 outline-none transition-colors sm:text-sm"
                    >
                      <span>{sortOrder === 'latest' ? 'Latest First' : 'Oldest First'}</span>
                      <ChevronDown className={clsx("w-4 h-4 transition-transform text-slate-400", isSortOpen && "rotate-180")} />
                    </button>
                    
                    {isSortOpen && (
                      <div className="absolute right-0 left-0 sm:left-auto sm:w-44 mt-1 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl z-[100] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                        {[
                          { val: 'latest', label: 'Latest First' },
                          { val: 'oldest', label: 'Oldest First' }
                        ].map(opt => (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() => {
                              setSortOrder(opt.val);
                              setCurrentPage(1);
                              setIsSortOpen(false);
                            }}
                            className={clsx(
                              "w-full text-left px-4 py-2.5 text-sm font-medium transition-colors border-b border-slate-700/50 last:border-0 hover:bg-sky-600 hover:text-white",
                              sortOrder === opt.val ? "bg-slate-700 text-white" : "text-slate-300"
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              
              {loadingTasks ? (
                <div className="space-y-5">
                  {showColdStartNotice && (
                    <p className="text-xs font-medium text-emerald-300 animate-pulse motion-reduce:animate-none">
                      Connecting to server, please wait...
                    </p>
                  )}
                  <TaskSkeleton />
                  <TaskSkeleton />
                  <TaskSkeleton />
                </div>
              ) : activeWorkloadMember && workloadMemberTasksQuery.isError ? (
                <p role="alert" className="rounded-xl border border-red-500/20 bg-red-500/5 px-4 py-6 text-center text-sm text-red-300">
                  {workloadMemberTasksQuery.error?.response?.data?.message || `Unable to load tasks for ${activeWorkloadMember.name}.`}
                </p>
              ) : displayTasks.length === 0 && !isTaskCreationPending ? (
                <div className={clsx("flex flex-col items-center justify-center text-slate-500 pt-12 border-2 border-dashed border-slate-700 rounded-xl p-8 text-center", contentFadeClass)}>
                  <p>
                    {isPendingApproval
                      ? "No tasks assigned yet. Please wait for admin approval."
                      : activeWorkloadMember
                        ? `No tasks assigned to ${activeWorkloadMember.name}.`
                        : "No tasks found. Tasks created will appear here."}
                  </p>
                </div>
              ) : (
                <div className={clsx("space-y-3", contentFadeClass)}>
                  {isTaskCreationPending && sortOrder === 'latest' && <NewTaskSkeleton />}
                  {displayTasks.map(task => {
                    const assignedUsers = Array.isArray(task.assignedTo)
                      ? task.assignedTo
                      : task.assignedTo
                        ? [task.assignedTo]
                        : [];
                    const taskAssignees = assignedUsers.map(assignedUser => {
                      const assigneeId = assignedUser?._id?.toString()
                        || (typeof assignedUser === 'string' ? assignedUser : assignedUser?.toString?.());
                      const matchedUser = usersList.find(userOption => userOption._id === assigneeId);
                      if (assignedUser && typeof assignedUser === 'object' && assignedUser.name) return assignedUser;
                      if (matchedUser) return matchedUser;
                      return assigneeId ? { _id: assigneeId, name: 'Unknown user' } : null;
                    }).filter(Boolean);
                    const isTaskAssignee = taskAssignees.some(assignee => (
                      assignee._id?.toString() === user?._id?.toString()
                    ));
                    const todayDate = new Date();
                    todayDate.setHours(0,0,0,0);
                    const tomorrowDate = new Date(todayDate);
                    tomorrowDate.setDate(todayDate.getDate() + 1);

                    const dueDateObj = task.dueDate ? new Date(task.dueDate) : null;
                    if (dueDateObj) dueDateObj.setHours(0, 0, 0, 0);
                    
                    const diffDays = dueDateObj ? Math.floor((dueDateObj - todayDate) / (1000 * 60 * 60 * 24)) : null;
                    const isOverdue = task.status !== 'Completed' && diffDays !== null && diffDays < 0;
                    const isDueSoon = task.status !== 'Completed' && diffDays !== null && (diffDays === 0 || diffDays === 1);
                    const otherActivities = getNewestFirstActivity(task.activityLog).filter(activity => (
                      activity.type !== 'created'
                      && (activity.action || activity.message || '').trim().toLowerCase() !== 'task created'
                    ));
                    const taskBorderColor = isOverdue
                      ? "border-rose-500/40 hover:border-rose-400/75 hover:shadow-[0_0_22px_-4px_rgba(244,63,94,0.3)] data-[expanded=true]:border-rose-400/75 data-[expanded=true]:shadow-[0_0_22px_-4px_rgba(244,63,94,0.3)]"
                      : task.status === "Pending"
                        ? "border-amber-500/40 hover:border-amber-400/75 hover:shadow-[0_0_22px_-4px_rgba(245,158,11,0.3)] data-[expanded=true]:border-amber-400/75 data-[expanded=true]:shadow-[0_0_22px_-4px_rgba(245,158,11,0.3)]"
                        : task.status === "In Progress"
                          ? "border-sky-500/40 hover:border-sky-400/75 hover:shadow-[0_0_22px_-4px_rgba(14,165,233,0.3)] data-[expanded=true]:border-sky-400/75 data-[expanded=true]:shadow-[0_0_22px_-4px_rgba(14,165,233,0.3)]"
                          : task.status === "Completed"
                            ? "border-emerald-500/40 hover:border-emerald-400/75 hover:shadow-[0_0_22px_-4px_rgba(16,185,129,0.3)] data-[expanded=true]:border-emerald-400/75 data-[expanded=true]:shadow-[0_0_22px_-4px_rgba(16,185,129,0.3)]"
                            : "border-slate-700/50 hover:border-slate-600/70";
                    const isExpanded = expandedTaskIds.has(task._id);
                    
                    return (
                    <div 
                      key={task._id} 
                      onAnimationEnd={(event) => {
                        if (event.target === event.currentTarget && newlyCreatedTaskId === task._id?.toString()) setNewlyCreatedTaskId(null);
                      }}
                      onClick={(event) => {
                        if (event.target.closest('button, input, textarea, select, a, form, [role="button"]')) return;
                        if (editingTask !== task._id) toggleTaskExpanded(task._id);
                      }}
                      onKeyDown={(event) => {
                        if ((event.key === 'Enter' || event.key === ' ') && !event.target.closest('button, input, textarea, select, a, form, [role="button"]') && editingTask !== task._id) {
                          event.preventDefault();
                          toggleTaskExpanded(task._id);
                        }
                      }}
                      tabIndex={editingTask === task._id ? undefined : 0}
                      aria-expanded={isExpanded}
                      data-expanded={isExpanded}
                      className={clsx(
                        "rounded-xl p-3 sm:p-4 cursor-pointer transition-colors duration-150 border shadow-sm shadow-black/20 hover:bg-slate-800/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50",
                        (editingTask === task._id || isExpanded) ? "overflow-visible will-change-transform" : "overflow-hidden",
                        editingTask === task._id && "relative z-[120]",
                        "bg-slate-800/35",
                        taskBorderColor,
                        newlyCreatedTaskId === task._id?.toString() && "animate-in fade-in duration-300"
                      )}
                    >
                      
                      {/* === INLINE EDIT MODE === */}
                      {editingTask === task._id ? (
                        <form onSubmit={(e) => handleUpdateTask(e, task._id)} className="edit-task-container min-w-0 space-y-3 py-1">
                          {updateError && (
                            <div className="bg-red-500/10 border border-red-500/20 text-red-400 px-3 py-2 rounded-lg text-xs">
                              {updateError}
                            </div>
                          )}
                          {manageTasks && user?.role?.toLowerCase() === 'admin' ? (
                            <form onSubmit={(e) => handleUpdateTask(e, task._id)} className="edit-task-container min-w-0 space-y-3 py-1" onClick={(e) => e.stopPropagation()}>
                              {updateError && (
                                <div className="bg-red-500/10 border border-red-500/20 text-red-400 px-3 py-2 rounded-lg text-xs">
                                  {updateError}
                                </div>
                              )}
                              <input
                                type="text"
                                required
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                className="h-11 w-full min-w-0 box-border bg-slate-800 border border-slate-500 rounded-lg px-3 text-sm text-slate-200 outline-none"
                              />
                              <textarea
                                value={editDescription}
                                onChange={(e) => setEditDescription(e.target.value)}
                                onClick={(e) => e.stopPropagation()}
                                onWheel={(e) => e.stopPropagation()}
                                onTouchMove={(e) => e.stopPropagation()}
                                className="h-16 max-h-16 w-full min-w-0 box-border bg-slate-800 border border-slate-500/50 rounded-lg px-3 py-2 text-sm text-slate-200 outline-none resize-none overflow-y-auto overscroll-contain touch-pan-y"
                              />
                            </form>
                          ) : (
                            <div className="pb-2">
                              <h3 className="text-sm font-semibold text-white break-words sm:text-md">{task.title}</h3>
                              {task.description && <p className="text-xs text-slate-400 mt-1 break-words sm:text-sm">{task.description}</p>}
                            </div>
                          )}
                          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_220px]">
                              <div className="relative min-w-0" ref={editStatusRef}>
                                <button
                                  type="button"
                                  onClick={() => setIsEditStatusOpen(!isEditStatusOpen)}
                                  className="h-11 w-full flex items-center justify-between gap-2 bg-slate-800 border border-slate-500/50 rounded-lg px-3 text-sm font-medium text-slate-200 outline-none"
                                >
                                  <span className="truncate">{editStatus}</span>
                                  <Clock className={clsx("w-3.5 h-3.5 transition-transform shrink-0", isEditStatusOpen && "rotate-180")} />
                                </button>
                                
                                {isEditStatusOpen && (
                                  <div className="absolute left-0 right-0 mt-1 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl z-[110] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                                    <div className="max-h-40 overflow-y-auto no-scrollbar">
                                      {[
                                        { val: 'Pending', color: 'hover:bg-amber-500/10 hover:text-amber-400' },
                                        { val: 'In Progress', color: 'hover:bg-blue-500/10 hover:text-blue-400' },
                                        { val: 'Completed', color: 'hover:bg-emerald-500/10 hover:text-emerald-400' }
                                      ].map(opt => (
                                        <button
                                          key={opt.val}
                                          type="button"
                                          onClick={() => { setEditStatus(opt.val); setIsEditStatusOpen(false); }}
                                          className={clsx(
                                            "w-full text-left px-3 py-2 text-xs font-semibold transition-colors border-b border-slate-800/50 last:border-0",
                                            editStatus === opt.val ? "bg-slate-800 text-white" : "text-slate-400",
                                            opt.color
                                          )}
                                        >
                                          {opt.val}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>

                              {manageTasks && user?.role?.toLowerCase() === 'admin' && (
                                <>
                                  <AssigneeMultiSelect
                                    idPrefix={`edit-task-assign-${task._id}`}
                                    users={usersList}
                                    selectedIds={editAssignedTo}
                                    onChange={setEditAssignedTo}
                                    onOpen={fetchUsers}
                                    showSingleUserName
                                    menuZIndex="z-[120]"
                                    triggerClassName="h-11 w-full min-w-0 flex items-center justify-between gap-2 rounded-lg border border-slate-500/50 bg-slate-800 px-3 text-sm font-medium text-slate-200 outline-none"
                                  />
                                  <div className="date-input-wrapper min-w-0 w-full sm:col-span-2 lg:col-span-1 lg:max-w-[220px]">
                                    <input
                                      type="date"
                                      value={editDueDate}
                                      onChange={(e) => setEditDueDate(e.target.value)}
                                      className="h-11 w-full min-w-0 box-border appearance-none bg-slate-800 border border-slate-500/50 rounded-lg px-3 text-sm text-slate-200 outline-none"
                                    />
                                    <Calendar className="custom-calendar-icon w-4 h-4 text-slate-200" />
                                  </div>
                                </>
                              )}
                          </div>

                          <div className="edit-actions flex items-center justify-end gap-2 pt-1">
                              <button 
                                type="button"
                                onClick={cancelEditing} 
                                className="flex-1 sm:flex-none min-h-11 sm:min-w-24 px-4 text-xs font-semibold rounded-lg bg-slate-700 text-slate-300 hover:bg-slate-600 transition sm:text-sm"
                              >
                                Cancel
                              </button>
                              <button 
                                type="submit" 
                                disabled={isUpdating}
                                className="flex-1 sm:flex-none min-h-11 sm:min-w-24 px-4 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 transition flex items-center justify-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed sm:text-sm"
                              >
                                {isUpdating ? <Loader2 className="w-3 h-3 animate-spin"/> : <Save className="w-3.5 h-3.5"/>}
                                Save
                              </button>
                          </div>
                        </form>
                      ) : (
                        /* === NORMAL VIEW MODE === */
                        <>
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-3 min-w-0">
                          <div className="min-w-0 flex-1">
                            <h3 className="text-sm font-semibold text-white break-words sm:text-base">
                              {task.title}
                            </h3>
                            {task.description && (
                              <p className={clsx("text-xs leading-relaxed mt-0.5 break-words text-slate-300 sm:text-[13px]", !isExpanded && "line-clamp-2")}>
                                {task.description}
                              </p>
                            )}
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                                <span className={clsx(
                                  "text-[11px] font-semibold px-2.5 py-1 rounded-full whitespace-nowrap sm:text-xs",
                                  "border",
                                  isOverdue && "bg-red-500/10 text-red-300 border-red-500/20",
                                  !isOverdue && task.status === "Pending" && "bg-amber-500/10 text-amber-300 border-amber-500/20",
                                  !isOverdue && task.status === "In Progress" && "bg-sky-500/10 text-sky-300 border-sky-500/20",
                                  task.status === "Completed" && "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                                )}>
                                  {isOverdue ? "Overdue" : task.status}
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-full border bg-slate-800 text-slate-100 border-slate-700 sm:text-xs">
                                  <span className="text-slate-400 shrink-0">Assigned To:</span>
                                  <AvatarStack users={taskAssignees} showSingleUserName />
                                </div>
                                {task.dueDate && (
                                  <div className={clsx(
                                    "flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold rounded-full border shrink-0 sm:text-xs",
                                    isOverdue ? "bg-red-500/20 text-red-100 border-red-500/30" : "bg-slate-800 text-slate-100 border-slate-700"
                                  )}>
                                    Due: {new Date(task.dueDate).toLocaleDateString()}
                                  </div>
                                )}
                                {/* Urgency Badge (Only if not overdue) */}
                                {isDueSoon && !isOverdue && (
                                  <div className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold rounded-full animate-pulse w-100 sm:w-auto mt-1 sm:mt-0 bg-amber-500/20 text-amber-100 border border-amber-500/30 sm:text-xs">
                                    ⚠️ {diffDays === 0 ? "Due Today" : "1 day left"} 
                                  </div>
                                )}
                            </div>
                            {!isExpanded && <AssignedBy task={task} />}
                          </div>
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0 cursor-auto">
                            {((manageTasks && user?.role?.toLowerCase() === 'admin') || (isTaskAssignee && ['admin', 'member'].includes(user?.role?.toLowerCase()))) && (
                              <button
                                onClick={() => startEditing(task)}
                                className="h-9 w-9 shrink-0 p-2 text-slate-300 hover:text-white hover:bg-emerald-600 focus-visible:text-white focus-visible:bg-emerald-600 active:bg-emerald-700 rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
                                title="Edit Task"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                            )}
                            {manageTasks && user?.role?.toLowerCase() === 'admin' && (
                              <button
                                onClick={() => setTaskPendingDelete(task)}
                                disabled={deletingTaskIds.has(task._id)}
                                className="h-9 w-9 shrink-0 p-2 text-slate-300 hover:text-white hover:bg-[#DC2626] focus-visible:text-white focus-visible:bg-[#DC2626] active:bg-[#B91C1C] rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/70 disabled:opacity-60 disabled:cursor-not-allowed"
                                title="Delete Task"
                                aria-label="Delete task"
                              >
                                {deletingTaskIds.has(task._id) ? <Loader2 className="w-4 h-4 animate-spin text-white" /> : <Trash2 className="w-4 h-4" />}
                              </button>
                            )}
                            <button
                              onClick={() => setSelectedHistoryTask(task)}
                              className="h-9 w-9 shrink-0 p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-700/70 active:bg-slate-700 rounded-lg transition-colors duration-150"
                              title="View History"
                            >
                              <History className="w-4 h-4" />
                            </button>
                            {(user?.role?.toLowerCase() === 'admin' || isTaskAssignee) && (
                              <button
                                onClick={() => fetchChatMessages(task)}
                                className="h-9 w-9 shrink-0 p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-700/70 active:bg-slate-700 rounded-lg transition-colors duration-150"
                                title="Task Chat"
                              >
                                <MessageSquare className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleTaskExpanded(task._id)}
                              className="h-9 w-9 shrink-0 p-2 cursor-pointer text-slate-400 hover:text-slate-100 hover:bg-slate-700/70 active:bg-slate-700 rounded-lg transition-colors duration-150"
                              title={isExpanded ? 'Collapse task details' : 'Expand task details'}
                              aria-label={isExpanded ? 'Collapse task details' : 'Expand task details'}
                              aria-expanded={isExpanded}
                            >
                              <ChevronDown className={clsx("w-4 h-4 transition-transform duration-200 ease-out motion-reduce:transition-none", isExpanded && "rotate-180")} />
                            </button>
                          </div>
                        </div>
                        <div className={clsx(
                          "grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
                          isExpanded
                            ? "grid-rows-[1fr] opacity-100"
                            : "grid-rows-[0fr] opacity-0"
                        )} aria-hidden={!isExpanded} inert={isExpanded ? undefined : ''}>
                          <div className="overflow-hidden min-w-0">
                            <div className="mt-3 pt-3 border-t border-slate-700/60 space-y-3 text-xs sm:text-sm">
                              <AssignedBy task={task} showDate />
                              <div className="flex flex-wrap items-baseline gap-x-1.5 text-xs text-slate-400">
                                <span>Assigned to:</span>
                                <span className="text-slate-300">
                                  {taskAssignees.length > 0
                                    ? taskAssignees.map(assignee => assignee.name).join(', ')
                                    : 'Unassigned'}
                                </span>
                              </div>
                              <div>
                                <h4 className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1.5">Activity history</h4>
                                {otherActivities.length === 0 ? (
                                  <p className="text-xs text-slate-500">No other activity yet</p>
                                ) : (
                                  <div className="space-y-2">
                                    {otherActivities.map((log, index) => {
                                      return (
                                        <div key={`${log._id || log.timestamp || index}`} className="min-w-0 text-xs">
                                          <div className="flex flex-wrap items-baseline gap-x-2">
                                            <span className="flex min-w-0 flex-wrap items-baseline gap-x-1">
                                              <span className="text-emerald-400 font-medium break-words">{log.user || log.name || 'User'}</span>
                                              <span className="text-xs text-slate-500">({getActivityRoleLabel(log)})</span>
                                            </span>
                                            <span className="text-slate-300 break-words min-w-0">{getDisplayActivityAction(log)}</span>
                                            {formatActivityTime(log.timestamp) && (
                                              <span className="whitespace-nowrap text-slate-500 shrink-0">
                                                <span aria-hidden="true" className="text-muted-foreground/60">·</span>
                                                {' '}{formatActivityTime(log.timestamp)}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                              {Array.isArray(task.comments) && task.comments.length > 0 && <div><h4 className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1.5">Comments</h4><div className="space-y-2">{task.comments.map((comment, index) => <p key={comment?._id || index} className="text-xs text-slate-300 break-words"><span className="text-slate-400">{comment?.user?.name || comment?.author?.name || 'User'}:</span> {comment?.text || comment?.message || ''}</p>)}</div></div>}
                            </div>
                          </div>
                        </div>
                        </>
                      )}
                    </div>
                  )})}
                  {isTaskCreationPending && sortOrder === 'oldest' && <NewTaskSkeleton />}
                  
                  {/* Single All Tasks / Your Tasks pagination bar */}
                  {totalPages > 1 && (
                    <div className="mt-6 flex items-center justify-between border-t border-slate-800 pt-6">
                      <button
                        type="button"
                        disabled={currentPage === 1}
                        onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                        className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span>Prev</span>
                      </button>
                      <span className="px-2 text-xs font-medium text-slate-400">
                        Page {currentPage} of {totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={currentPage === totalPages}
                        onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                        className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <span>Next</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          
        </div>}
        </>
        )}
      </main>

      {taskPendingDelete && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={(event) => {
            if (event.target === event.currentTarget && !deleteTaskLocks.current.has(taskPendingDelete._id)) setTaskPendingDelete(null);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="task-delete-title"
            aria-describedby="task-delete-description"
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-red-500/25 bg-slate-900 shadow-2xl shadow-black/50 animate-in zoom-in-95 duration-150"
          >
            <div className="flex items-start gap-3 border-b border-slate-800 p-5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-500/20 bg-red-500/10 text-red-400">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 id="task-delete-title" className="text-base font-bold text-white">Delete task?</h2>
                <p id="task-delete-description" className="mt-1 break-words text-sm text-slate-400">
                  Delete “{taskPendingDelete.title}”? This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 p-4">
              <button
                type="button"
                autoFocus
                onClick={() => setTaskPendingDelete(null)}
                disabled={deletingTaskIds.has(taskPendingDelete._id)}
                className="min-h-10 rounded-lg bg-slate-800 px-4 text-sm font-semibold text-slate-300 transition-colors hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDeleteTask(taskPendingDelete._id);
                }}
                disabled={deletingTaskIds.has(taskPendingDelete._id)}
                className="flex min-h-10 w-32 items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-semibold text-white transition-colors hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {deletingTaskIds.has(taskPendingDelete._id) ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : 'Delete task'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Activity History Modal */}
      {selectedHistoryTask && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-slate-900/95 backdrop-blur-md border border-slate-700/50 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-300">
            <div className="p-6 border-b border-slate-800/50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-emerald-500/10 rounded-full flex items-center justify-center">
                  <History className="w-5 h-5 text-emerald-500" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-white">Activity Log</h2>
                  <p className="text-sm font-medium text-slate-400">History for: {selectedHistoryTask.title}</p>
                </div>
              </div>
              <button 
                onClick={() => setSelectedHistoryTask(null)}
                className="p-2 hover:bg-slate-800 rounded-xl text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6 max-h-[400px] overflow-y-auto custom-scrollbar">
              <div className="space-y-6 relative before:absolute before:left-[17px] before:top-2 before:bottom-2 before:w-[2px] before:bg-slate-800">
                {selectedHistoryTask.activityLog?.length > 0 ? (
                  [...selectedHistoryTask.activityLog].reverse().map((log, idx) => {
                    // Logic to determine icon and color
                    let Icon = Clock;
                    let iconColor = "text-slate-400";
                    let bgColor = "bg-slate-800/40";
                    let borderColor = "border-slate-700/30";

                    const actionLower = log.action.toLowerCase();
                    const assignees = getActivityAssignees(log);
                    const hasCreationAssigneeSnapshot = actionLower === 'task created'
                      && Array.isArray(log.assignedTo);
                    if (actionLower.includes('assign')) {
                      Icon = UserPlus;
                      iconColor = "text-blue-400";
                      bgColor = "bg-blue-500/5";
                      borderColor = "border-blue-500/20";
                    } else if (actionLower.includes('status changed')) {
                      Icon = RefreshCw;
                      iconColor = "text-yellow-400";
                      bgColor = "bg-yellow-500/5";
                      borderColor = "border-yellow-500/20";
                    } else if (actionLower.includes('completed')) {
                      Icon = CheckCircle2;
                      iconColor = "text-green-400";
                      bgColor = "bg-green-500/5";
                      borderColor = "border-green-500/20";
                    } else if (actionLower.includes('created')) {
                      Icon = Plus;
                      iconColor = "text-emerald-400";
                    }

                    return (
                    <div key={idx} className="relative pl-10 group transition-all">
                      <div className="absolute left-0 top-1 w-[36px] h-[36px] flex items-center justify-center">
                        <div className={clsx(
                          "w-3.5 h-3.5 rounded-full bg-slate-900 border-2 z-10 transition-colors shadow-[0_0_8px_rgba(0,0,0,0.5)]",
                          actionLower.includes('assign') ? "border-blue-500" :
                          actionLower.includes('status changed') ? "border-yellow-500" :
                          actionLower.includes('completed') ? "border-green-500" : "border-emerald-500"
                        )} />
                      </div>
                      <div className={clsx(
                        "border rounded-xl p-3 transition-all hover:translate-x-1",
                        bgColor, borderColor
                      )}>
                        <div className="flex items-start gap-2">
                          <Icon className={clsx("w-3.5 h-3.5 mt-0.5 shrink-0", iconColor)} />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-slate-200">{log.action}</p>
                            {hasCreationAssigneeSnapshot && (
                              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                                <span>Assigned to:</span>
                                {assignees.length > 0 ? (
                                  <>
                                    <AvatarStack users={assignees} showLabel={false} />
                                    <span className="break-words">{assignees.map(assignee => assignee.name).join(', ')}</span>
                                  </>
                                ) : <span>Unassigned</span>}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-700/30">
                          <span className="text-[11px] text-slate-400 font-medium">
                            By <span className="text-slate-200">{log.user}</span>
                            <span className="ml-1 text-xs text-slate-500">({getActivityRoleLabel(log)})</span>
                          </span>
                          <span className="text-[10px] text-slate-500 italic" title={new Date(log.timestamp).toLocaleString()}>
                            {dayjs(log.timestamp).fromNow()}
                          </span>
                        </div>
                      </div>
                    </div>
                  )})
                ) : (
                  <p className="text-center text-slate-500 py-4 font-medium italic">No history available for this task.</p>
                )}
              </div>
            </div>
            
            <div className="p-4 bg-transparent border-t border-slate-800/50 flex justify-end">
              <button 
                onClick={() => setSelectedHistoryTask(null)}
                className="px-6 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-sm font-bold transition-all"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Task Chat Modal */}
      {activeChatTask && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-slate-900/95 backdrop-blur-md border border-slate-700/50 w-full max-w-lg h-[600px] max-h-[90vh] rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-300">
            {/* Modal Header */}
            <div className="p-4 border-b border-slate-800/50 flex items-center justify-between bg-transparent">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-500/10 rounded-lg">
                  <MessageSquare className="w-5 h-5 text-emerald-500" />
                </div>
                <div>
                  <h3 className="font-bold text-white leading-none">Task Chat</h3>
                  <p className="text-[11px] text-slate-500 mt-1 truncate max-w-[200px]">Project: {activeChatTask.title}</p>
                </div>
              </div>
              <button 
                onClick={() => setActiveChatTask(null)}
                className="p-2 hover:bg-slate-800 rounded-xl text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Chat Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-transparent custom-scrollbar">
              {isLoadingChat ? (
                <div className="h-full flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
                </div>
              ) : !Array.isArray(chatMessages) || chatMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-600 gap-2">
                  <MessageSquare className="w-8 h-8 opacity-20" />
                  <p className="text-sm italic">No messages yet. Start the conversation!</p>
                </div>
              ) : (
                (Array.isArray(chatMessages) ? chatMessages : []).map((msg, idx) => {
                  const isMe = msg?.sender?._id === user?._id;
                  return (
                    <div key={idx} className={clsx("flex flex-col", isMe ? "items-end" : "items-start")}>
                      <div className={clsx(
                        "max-w-[80%] rounded-2xl px-4 py-2.5 text-sm shadow-sm",
                        isMe 
                          ? "bg-emerald-600 text-white rounded-tr-none" 
                          : "bg-slate-800 text-slate-200 rounded-tl-none border border-slate-700"
                      )}>
                        {!isMe && <p className="text-[10px] font-bold text-emerald-400 mb-1 uppercase tracking-tighter">{msg?.sender?.name || 'User'}</p>}
                        <p>{msg?.message || ''}</p>
                      </div>
                      <span className="text-[10px] text-slate-500 mt-1 px-1">
                        {dayjs(msg?.createdAt).format('hh:mm A')}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            {/* Chat Input */}
            <form onSubmit={handleSendMessage} className="p-4 border-t border-slate-800/50 bg-transparent">
              <div className="relative flex items-center gap-2">
                <input 
                  type="text"
                  placeholder="Type your message..."
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-200 placeholder:text-xs outline-non transition-colors"
                />
                <button 
                  type="submit"
                  disabled={!newMessage.trim() || isSendingMessage}
                  className="p-3 bg-emerald-500 hover:bg-emerald-400 text-white rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-emerald-600/20"
                >
                  {isSendingMessage ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <div className="fixed top-16 sm:top-5 right-4 z-[60] flex flex-col gap-2 w-[calc(100vw-2rem)] sm:w-80 max-w-sm" aria-live="polite">
        {taskToasts.map(toast => (
          <div key={toast.id} className={clsx('flex items-start gap-3 px-4 py-3 rounded-xl border shadow-2xl text-sm font-medium backdrop-blur animate-[slideIn_0.25s_ease-out]', ['success', 'delete-success'].includes(toast.type) ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200' : 'bg-red-950/90 border-red-500/40 text-red-200')}>
            {toast.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" /> : toast.type === 'delete-success' ? <CircleCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" /> : <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />}
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button onClick={() => dismissTaskToast(toast.id)} className="opacity-50 hover:opacity-100 transition shrink-0" aria-label="Dismiss notification"><X className="w-3.5 h-3.5" /></button>
          </div>
        ))}
      </div>
      <LogoutOverlay show={isLoggingOut} error={logoutError} />
      <ConfirmLogoutModal
        open={showLogoutConfirm}
        onCancel={() => setShowLogoutConfirm(false)}
        onConfirm={() => { setShowLogoutConfirm(false); performLogout(); }}
      />
      {workloadTooltip && (
        <div
          role="tooltip"
          style={{ left: `${workloadTooltip.x}px`, top: `${workloadTooltip.y - 8}px` }}
          className="pointer-events-none fixed z-30 -translate-x-1/2 -translate-y-full rounded-lg border border-slate-700/80 bg-slate-900/95 px-2.5 py-1 text-xs shadow-lg whitespace-nowrap"
        >
          <span className="text-emerald-400 font-medium">Completed: {workloadTooltip.completed}</span>
          <span className="mx-1.5 text-slate-500">·</span>
          <span className="text-sky-400 font-medium">In Progress: {workloadTooltip.inProgress}</span>
          <span className="mx-1.5 text-slate-500">·</span>
          <span className="text-amber-400 font-medium">Pending: {workloadTooltip.pending}</span>
        </div>
      )}
      </div>
    </>
  );
}
