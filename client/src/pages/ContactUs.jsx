import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import UserAvatar from '../components/UserAvatar';
import { useAuth } from '../context/AuthContext';
import { 
  HelpCircle, Wrench, Lightbulb, UserCheck, Mail, Globe, 
  Github, Linkedin, ChevronDown, Send, CheckCircle2, 
  Loader2, ArrowUpRight, MessageSquare, Inbox, Search,
  X, Check, Clock, Eye, Filter, ChevronLeft, ChevronRight, CheckSquare, RotateCcw, Trash2
} from 'lucide-react';
import api from '../services/api';
import { socket } from '../socket';
import clsx from 'clsx';
import dayjs from 'dayjs';
import RoleBadge from '../components/RoleBadge';

let cachedInboxForUserId = null;
let cachedAdminInbox = null;

const InboxSkeletonBlock = ({ className = '' }) => (
  <div
    aria-hidden="true"
    className={`animate-pulse rounded-lg bg-slate-800/60 transition-opacity duration-150 ${className}`}
  />
);

function AdminInboxSkeleton() {
  return (
    <div role="status" aria-label="Loading support messages" className="space-y-3">
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} aria-hidden="true" className="flex flex-col justify-between gap-4 rounded-xl border border-slate-700/50 bg-slate-800/30 p-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex items-center gap-2">
              <InboxSkeletonBlock className="h-9 w-9 shrink-0 rounded-full" />
              <InboxSkeletonBlock className="h-4 w-36 max-w-full" />
              <InboxSkeletonBlock className="h-5 w-20" />
            </div>
            <InboxSkeletonBlock className="h-4 w-2/3 max-w-full" />
            <InboxSkeletonBlock className="h-3 w-full max-w-xl" />
          </div>
          <div className="flex items-center justify-between gap-3 sm:justify-end">
            <InboxSkeletonBlock className="h-3 w-28" />
            <InboxSkeletonBlock className="h-8 w-24 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function ContactUs({ supportInboxOnly = false }) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const openMessageModalRef = useRef(null);
  const isPendingUser = user?.role?.toLowerCase() === 'pendinguser';
  const isAdmin = user?.role?.toLowerCase() === 'admin';
  const [isSupportModalOpen, setIsSupportModalOpen] = useState(false);
  const [modalQueryType, setModalQueryType] = useState('General Query');
  const [modalSubject, setModalSubject] = useState('');
  const [modalMessage, setModalMessage] = useState('');
  const [isSendingSupport, setIsSendingSupport] = useState(false);
  const [supportToast, setSupportToast] = useState(null);
  const supportToastTimerRef = useRef(null);

  if (cachedInboxForUserId !== user?._id) {
    cachedInboxForUserId = user?._id;
    cachedAdminInbox = null;
  }

  // Form State
  const [fullName, setFullName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [queryType, setQueryType] = useState('General Query');
  const [subject, setSubject] = useState(isPendingUser ? 'Account approval request' : '');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  // Admin Support Messages Inbox State
  const [adminMessages, setAdminMessages] = useState(cachedAdminInbox?.messages || []);
  const [loadingAdminMsgs, setLoadingAdminMsgs] = useState(isAdmin && cachedAdminInbox === null);
  const [adminFilter, setAdminFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(cachedAdminInbox?.pages || 1);
  const [totalMessages, setTotalMessages] = useState(cachedAdminInbox?.total || 0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(cachedAdminInbox?.unreadCount || 0);

  useEffect(() => {
    if (cachedInboxForUserId !== user?._id || !cachedAdminInbox) return;
    cachedAdminInbox = {
      messages: adminMessages,
      pages: totalPages,
      total: totalMessages,
      unreadCount: unreadMessagesCount
    };
  }, [adminMessages, totalPages, totalMessages, unreadMessagesCount, user?._id]);

  // Selected Message Modal State
  const [selectedMessage, setSelectedMessage] = useState(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [messageToDelete, setMessageToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(prev => (prev === '' ? user.name || '' : prev));
      setEmail(prev => (prev === '' ? user.email || '' : prev));
    }
  }, [user]);

  useEffect(() => {
    if (isPendingUser) {
      setSubject(current => current || 'Account approval request');
    }
  }, [isPendingUser]);

  // Fetch admin support messages if user is Admin
  useEffect(() => {
    if (!isAdmin || !supportInboxOnly) return;

    fetchAdminSupportMessages(currentPage, adminFilter, statusFilter, searchQuery);

    socket.connect();
    const handleNewContactMessage = () => {
      fetchAdminSupportMessages(currentPage, adminFilter, statusFilter, searchQuery);
    };
    socket.on('newContactMessage', handleNewContactMessage);

    return () => {
      socket.off('newContactMessage', handleNewContactMessage);
    };
  }, [isAdmin, supportInboxOnly, currentPage, adminFilter, statusFilter, searchQuery]);

  useEffect(() => {
    if (!isAdmin || !supportInboxOnly) return;

    const handleProfilePhotoUpdated = ({ userId, name, profilePhotoUrl }) => {
      if (!userId) return;
      const updatedUserId = userId.toString();
      const updateSender = (message) => {
        const senderId = message.sender?._id?.toString();
        if (senderId !== updatedUserId) return message;
        return {
          ...message,
          profilePhotoUrl: profilePhotoUrl || '',
          sender: {
            ...message.sender,
            name: name || message.sender.name,
            profilePhotoUrl: profilePhotoUrl || ''
          }
        };
      };

      setAdminMessages(current => current.map(updateSender));
      setSelectedMessage(current => current ? updateSender(current) : current);
    };

    socket.on('profilePhotoUpdated', handleProfilePhotoUpdated);
    return () => socket.off('profilePhotoUpdated', handleProfilePhotoUpdated);
  }, [isAdmin, supportInboxOnly]);

  useEffect(() => {
    const messageId = new URLSearchParams(location.search).get('messageId');
    if (!messageId || !isAdmin || !supportInboxOnly) return undefined;

    let isActive = true;
    const openNotifiedMessage = async () => {
      try {
        const response = await api.get(`/support/${encodeURIComponent(messageId)}`);
        if (isActive && response.data?.data) {
          await openMessageModalRef.current?.(response.data.data);
        }
      } catch (openError) {
        console.error('Failed to open notified support message', openError);
      } finally {
        if (isActive) navigate(location.pathname, { replace: true, state: location.state });
      }
    };

    openNotifiedMessage();
    return () => { isActive = false; };
  }, [location.pathname, location.search, location.state, isAdmin, supportInboxOnly, navigate]);

  useEffect(() => () => {
    if (supportToastTimerRef.current) window.clearTimeout(supportToastTimerRef.current);
  }, []);

  const showSupportToast = (type, message) => {
    if (supportToastTimerRef.current) window.clearTimeout(supportToastTimerRef.current);
    setSupportToast({ type, message });
    supportToastTimerRef.current = window.setTimeout(() => {
      setSupportToast(null);
      supportToastTimerRef.current = null;
    }, 4000);
  };

  const fetchAdminSupportMessages = async (page = 1, category = 'All', status = 'All', search = '') => {
    const hasCachedInbox = cachedAdminInbox !== null;
    try {
      if (!hasCachedInbox) setLoadingAdminMsgs(true);
      const params = {
        page,
        limit: 10,
        queryType: category,
        status,
        search: search.trim()
      };
      const res = await api.get('/support', { params });
      if (res.data.success) {
        cachedAdminInbox = {
          messages: res.data.messages || [],
          pages: res.data.pages || 1,
          total: res.data.total || 0,
          unreadCount: res.data.unreadCount || 0
        };
        setAdminMessages(cachedAdminInbox.messages);
        setTotalPages(cachedAdminInbox.pages);
        setTotalMessages(cachedAdminInbox.total);
        setUnreadMessagesCount(cachedAdminInbox.unreadCount);
      }
    } catch (err) {
      console.error('Failed to fetch support messages', err);
    } finally {
      if (!hasCachedInbox) setLoadingAdminMsgs(false);
    }
  };

  const openMessageModal = async (msg) => {
    setSelectedMessage(msg);

    // Auto mark as read if message is unread
    if (!msg.isRead) {
      try {
        await api.patch(`/support/${msg._id}/read`);
        setAdminMessages(prev =>
          prev.map(m => (m._id === msg._id ? { ...m, isRead: true } : m))
        );
        setSelectedMessage(prev => (prev ? { ...prev, isRead: true } : null));
        setUnreadMessagesCount(prev => Math.max(0, prev - 1));
        window.dispatchEvent(new Event('supportInboxUpdated'));
      } catch (err) {
        console.error('Failed to mark message as read', err);
      }
    }
  };
  openMessageModalRef.current = openMessageModal;

  const handleToggleReadState = async (msg) => {
    if (!msg) return;
    const nextIsRead = !msg.isRead;
    try {
      const response = await api.patch(`/support/${msg._id}/read`, { isRead: nextIsRead });
      const updatedIsRead = response.data.data?.isRead ?? nextIsRead;
      setAdminMessages(prev =>
        prev.map(m => (m._id === msg._id ? { ...m, isRead: updatedIsRead } : m))
      );
      setSelectedMessage(prev => (prev?._id === msg._id ? { ...prev, isRead: updatedIsRead } : prev));
      setUnreadMessagesCount(prev => Math.max(0, prev + (updatedIsRead ? -1 : 1)));
      window.dispatchEvent(new Event('supportInboxUpdated'));
    } catch (err) {
      console.error('Failed to update message read status', err);
    }
  };

  const handleToggleResolve = async (msg) => {
    if (!msg) return;
    const nextStatus = msg.status === 'resolved' ? 'pending' : 'resolved';
    setIsUpdatingStatus(true);
    try {
      const res = await api.patch(`/support/${msg._id}/resolve`, { status: nextStatus });
      if (res.data.success) {
        const updated = res.data.data;
        setAdminMessages(prev =>
          prev.map(m => (m._id === msg._id ? { ...m, status: updated.status } : m))
        );
        setSelectedMessage(prev => (prev ? { ...prev, status: updated.status } : null));
      }
    } catch (err) {
      console.error('Failed to update message status', err);
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleDeleteMessage = async (msg) => {
    if (!msg) return;
    setIsDeleting(true);
    try {
      const res = await api.delete(`/support/${msg._id}`);
      if (res.data.success) {
        setAdminMessages(prev => prev.filter(m => m._id !== msg._id));
        setTotalMessages(prev => Math.max(0, prev - 1));
        if (!msg.isRead) {
          setUnreadMessagesCount(prev => Math.max(0, prev - 1));
        }
        window.dispatchEvent(new Event('supportInboxUpdated'));
        if (selectedMessage?._id === msg._id) {
          setSelectedMessage(null);
        }
        setMessageToDelete(null);
      }
    } catch (err) {
      console.error('Failed to delete support message', err);
    } finally {
      setIsDeleting(false);
    }
  };

  const supportOptions = [
    {
      id: 'general',
      title: 'General Queries',
      description: 'Have a question about TaskPilot or how something works?',
      type: 'General Query',
      icon: HelpCircle,
      badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
    },
    {
      id: 'technical',
      title: 'Technical Support',
      description: 'Facing a bug, error, or technical issue?',
      type: 'Technical Issue',
      icon: Wrench,
      badgeColor: 'bg-sky-500/10 text-sky-400 border-sky-500/20'
    },
    {
      id: 'feedback',
      title: 'Feedback & Suggestions',
      description: 'Have an idea that could make TaskPilot better?',
      type: 'Feedback',
      icon: Lightbulb,
      badgeColor: 'bg-amber-500/10 text-amber-400 border-amber-500/20'
    },
    {
      id: 'account',
      title: 'Account & Access',
      description: 'Need help with your account, pending approval, or access?',
      type: 'Account / Access',
      icon: UserCheck,
      badgeColor: 'bg-purple-500/10 text-purple-400 border-purple-500/20'
    }
  ];

  const handleCardClick = (type) => {
    setModalQueryType(type);
    setModalSubject('');
    setModalMessage('');
    setError('');
    setIsSupportModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!fullName.trim() || !email.trim() || !subject.trim() || !message.trim()) {
      setError('Please fill in all required fields before submitting.');
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await api.post('/support', {
        name: fullName.trim(),
        email: email.trim(),
        queryType,
        subject: subject.trim(),
        message: message.trim()
      });

      if (res.data.success) {
        setSubmitted(true);
        setSubject('');
        setMessage('');
      } else {
        setError(res.data.message || 'Unable to submit your message.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send message. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSupportModalSubmit = async (event) => {
    event.preventDefault();
    if (!modalSubject.trim() || !modalMessage.trim() || isSendingSupport) return;

    setIsSendingSupport(true);
    try {
      await api.post('/support', {
        queryType: modalQueryType,
        subject: modalSubject.trim(),
        message: modalMessage.trim()
      });
      setIsSupportModalOpen(false);
      setModalSubject('');
      setModalMessage('');
      showSupportToast('success', 'Your message has been sent successfully.');
    } catch (submitError) {
      showSupportToast('error', submitError.response?.data?.message || 'Failed to send your message. Please try again.');
    } finally {
      setIsSendingSupport(false);
    }
  };

  const toggleFaq = (index) => {
    setOpenFaq(openFaq === index ? null : index);
  };

  const getQueryBadge = (type, messageCard = false) => {
    const t = type || 'General Query';
    const categoryStyles = {
      sky: messageCard ? 'bg-sky-500/40 text-white border-sky-500/20' : 'bg-sky-500/10 text-sky-400 border-sky-500/20',
      purple: messageCard ? 'bg-purple-500/40 text-white border-purple-500/20' : 'bg-purple-500/10 text-purple-400 border-purple-500/20',
      amber: messageCard ? 'bg-amber-500/40 text-white border-amber-500/20' : 'bg-amber-500/10 text-amber-400 border-amber-500/20',
      emerald: messageCard ? 'bg-emerald-500/40 text-white border-emerald-500/20' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
    };
    if (t === 'Technical Issue') {
      return <span className={clsx("text-[10px] font-semibold px-2 py-0.5 rounded border", categoryStyles.sky)}>Technical Issue</span>;
    }
    if (t === 'Account / Access') {
      return <span className={clsx("text-[10px] font-semibold px-2 py-0.5 rounded border", categoryStyles.purple)}>Account / Access</span>;
    }
    if (t === 'Feedback') {
      return <span className={clsx("text-[10px] font-semibold px-2 py-0.5 rounded border", categoryStyles.amber)}>Feedback</span>;
    }
    return <span className={clsx("text-[10px] font-semibold px-2 py-0.5 rounded border", categoryStyles.emerald)}>{t}</span>;
  };

  return (
    <div className="min-h-screen sm:h-screen bg-slate-900 text-white flex flex-col sm:flex-row sm:overflow-hidden relative overflow-x-hidden">

      {/* Subtle Green Ambient Glows - Top-Left & Bottom-Right */}
      <div className="pointer-events-none fixed -top-32 -left-32 w-80 sm:w-[480px] h-80 sm:h-[480px] bg-emerald-500/10 rounded-full blur-3xl z-0" />
      <div className="pointer-events-none fixed -bottom-32 -right-32 w-80 sm:w-[480px] h-80 sm:h-[480px] bg-emerald-500/10 rounded-full blur-3xl z-0" />

      <Sidebar />

      <main className="flex-1 sm:overflow-y-auto no-scrollbar min-h-screen sm:h-full pt-40 sm:pt-10 p-5 sm:p-14 relative overflow-x-hidden z-10" style={{ marginLeft: 'var(--taskpilot-sidebar-w, 0px)' }}>
        {/* Page Header */}
        <header className="mb-8">
          <h1 className="text-xl font-bold text-white mb-2 sm:text-2xl">{supportInboxOnly ? 'Support Inbox' : 'Support & Contact'}</h1>
          <p className="text-slate-400 text-xs font-medium sm:text-sm">
            {supportInboxOnly
              ? 'Review and manage messages submitted through Contact Us.'
              : "Have a question, found an issue, or need help with TaskPilot? Reach out to us and we'll be happy to help."}
          </p>
        </header>

        {!supportInboxOnly && <>
        {/* ROLE-NEUTRAL "NEED HELP?" INFORMATION CARD */}
        <div className="bg-slate-900 border border-slate-700/50 rounded-2xl p-6 sm:p-7 mb-10 shadow-lg relative overflow-hidden">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2.5 mb-2">
              <h3 className="text-lg font-bold text-white tracking-tight sm:text-xl">Need Help?</h3>

            </div>
            <p className="text-xs text-slate-300 font-medium leading-relaxed mb-3 sm:text-sm">
              Have a question, found an issue, or need assistance with your TaskPilot account? Send us a message and our team will get back to you.
            </p>
          </div>
        </div>

        {/* SUPPORT OPTIONS CARDS */}
        <div className="mb-12">
          <h2 className="text-lg font-bold text-white mb-6 sm:text-xl">Choose a Support Category</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {supportOptions.map((opt) => {
              const IconComp = opt.icon;
              return (
                <div
                  key={opt.id}
                  className="bg-slate-900 border border-slate-700/50 rounded-2xl p-6 hover:border-slate-600 transition-all duration-300 flex flex-col justify-between group shadow-lg"
                >
                  <div>
                    <div className="flex items-center gap-3 mb-4">
                      <div className={clsx("w-10 h-10 rounded-xl border flex items-center justify-center transition-transform group-hover:scale-105 shadow-inner shrink-0", opt.badgeColor)}>
                        <IconComp className="w-5 h-5" />
                      </div>
                      <h3 className="text-sm font-bold text-white leading-tight sm:text-base">{opt.title}</h3>
                    </div>
                    <p className="text-slate-400 text-xs font-medium leading-relaxed mb-6 sm:text-sm">
                      {opt.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCardClick(opt.type)}
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors flex items-center justify-center gap-2 group-hover:text-white border border-slate-700/50 sm:text-sm"
                  >
                    <span>Contact Support</span>
                    <ArrowUpRight className="w-4 h-4 opacity-70 group-hover:opacity-100 transition-opacity" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
        </>}

        {/* ADMIN ONLY: SCALABLE INBOX-STYLE SUPPORT MESSAGES UI */}
        {isAdmin && supportInboxOnly && (
          <div className="bg-slate-900 border border-slate-700/50 rounded-2xl p-6 sm:p-8 mb-12 shadow-lg">
            {/* Header & Unread Counter */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-6 border-b border-slate-800">
              <div>
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3">
                  <h2 className="text-lg font-bold text-white sm:text-xl">Received Support Messages</h2>
                  {unreadMessagesCount > 0 && (
                    <span className="h-5 min-w-[20px] rounded-full bg-emerald-400 px-2 text-center text-[11px] font-bold leading-none text-slate-900 flex items-center justify-center gap-1 shrink-0 whitespace-nowrap">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-900/60 animate-pulse"></span>
                      {unreadMessagesCount} Unread
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 font-medium mt-0.5">Manage and respond to support queries from admins, members and pending users.</p>
              </div>
            </div>

            {/* Search Bar & Filters Row */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
              {/* Search Field */}
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search support messages..."
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-10 pr-4 py-2 text-sm text-slate-200 focus:border-slate-500/50 outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => { setSearchQuery(''); setCurrentPage(1); }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Category Filter Pills */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-400 mr-1 flex items-center gap-1">
                  <Filter className="w-3 h-3" /> Category:
                </span>
                {['All', 'General Query', 'Technical Issue', 'Account / Access', 'Feedback', 'Other'].map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => { setAdminFilter(cat); setCurrentPage(1); }}
                    className={clsx(
                      "px-3 py-1 text-xs font-semibold rounded-full border transition-colors",
                      adminFilter === cat
                        ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                        : "bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200"
                    )}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Status Filter Sub-Row */}
            <div className="flex items-center gap-2 mb-6 text-xs border-b border-slate-800/80 pb-4">
              <span className="font-semibold text-slate-400">Status:</span>
              {['All', 'Unread', 'Read', 'Resolved'].map(st => (
                <button
                  key={st}
                  type="button"
                  onClick={() => { setStatusFilter(st); setCurrentPage(1); }}
                  className={clsx(
                    "px-2.5 py-0.5 rounded-md font-medium transition-colors border",
                    statusFilter === st
                      ? "bg-slate-700 text-white border-slate-600"
                      : "bg-slate-800/40 text-slate-400 border-slate-800 hover:text-slate-300"
                  )}
                >
                  {st}
                </button>
              ))}
            </div>

            {/* Compact Message List / Inbox */}
            {loadingAdminMsgs ? (
              <AdminInboxSkeleton />
            ) : adminMessages.length === 0 ? (
              <div className="p-12 text-center border-2 border-dashed border-slate-800 rounded-xl text-slate-400">
                <Inbox className="w-10 h-10 mx-auto mb-3 opacity-30 text-slate-500" />
                <p className="text-sm font-bold text-slate-300 mb-1 sm:text-base">
                  {searchQuery || adminFilter !== 'All' || statusFilter !== 'All' ? 'No support messages found' : 'No support messages yet'}
                </p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Messages submitted through the Contact Us page will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {adminMessages.map((msg) => {
                  const isUnread = !msg.isRead;
                  const isResolved = msg.status === 'resolved';

                  return (
                    <div
                      key={msg._id}
                      onClick={() => openMessageModal(msg)}
                      className={clsx(
                        "group p-4 rounded-xl border transition-all duration-200 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4",
                        isUnread
                          ? "bg-slate-800/80 border-emerald-500/50 hover:border-emerald-500/50 shadow-md"
                          : "bg-slate-800/30 border-slate-700/50 hover:bg-slate-800/60 hover:border-slate-600"
                      )}
                    >
                      {/* Left Block: Sender Info & Truncated Subject/Preview */}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1.5">
                          {/* Unread Glow Dot */}
                          {isUnread && (
                            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-sm shrink-0"></span>
                          )}

                          <UserAvatar
                            user={{
                              name: msg.sender?.name || msg.name,
                              profilePhotoUrl: msg.sender?.profilePhotoUrl || msg.profilePhotoUrl,
                              role: msg.sender?.role || msg.role,
                              status: msg.sender?.status || msg.status
                            }}
                            size="sm"
                          />

                          <span className={clsx("font-bold text-sm truncate", isUnread ? "text-white" : "text-slate-200")}>
                            {msg.name}
                          </span>
                          <span className="text-xs text-slate-400 truncate">({msg.email})</span>

                          <RoleBadge role={msg.role || msg.sender?.role} variant="message-card" />
                          {getQueryBadge(msg.queryType, true)}

                          {isResolved && (
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-500/80 text-white border border-emerald-500/20">
                              Resolved
                            </span>
                          )}
                        </div>

                        {/* Subject & Line-Clamp Preview */}
                        <p className={clsx("text-sm font-semibold truncate mb-0.5", isUnread ? "text-slate-100" : "text-slate-300")}>
                          {msg.subject}
                        </p>
                        <p className="text-xs text-slate-400 truncate line-clamp-1">
                          {msg.message}
                        </p>
                      </div>

                      {/* Right Block: Timestamp & View Details Button */}
                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-0 border-slate-800">
                        <span className="text-xs text-slate-400 font-mono whitespace-nowrap">
                          {dayjs(msg.createdAt).format('D MMM YYYY, h:mm A')}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openMessageModal(msg);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 group-hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700/60 transition-colors flex items-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-400" />
                          <span>View Details</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Server-Side Pagination Controls (Max 10 Messages Per Page) */}
            {totalPages > 1 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-6 pt-6 border-t border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>

                  <span className="px-2 text-xs font-medium text-slate-400">Page {currentPage} of {totalPages}</span>

                  <button
                    type="button"
                    disabled={currentPage === totalPages}
                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-1"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* FULL MESSAGE DETAIL MODAL (DARK SLATE THEME) */}
        {selectedMessage && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-slate-900 border border-slate-700/80 rounded-2xl p-6 sm:p-8 max-w-2xl w-full shadow-2xl overflow-hidden max-h-[90vh] flex flex-col text-white">
              {/* Modal Header */}
              <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-white tracking-tight sm:text-lg">Message Details</h3>
                  {getQueryBadge(selectedMessage.queryType)}
                  {selectedMessage.status === 'resolved' && (
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      Resolved
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMessage(null)}
                  className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto no-scrollbar py-5 space-y-5">
                {/* Sender Info Block */}
                <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-bold text-white text-sm sm:text-base">{selectedMessage.name}</span>
                      <RoleBadge role={selectedMessage.role || selectedMessage.sender?.role} />
                    </div>
                    <p className="text-xs text-slate-400 font-medium">{selectedMessage.email}</p>
                  </div>
                  <span className="text-xs text-slate-400 font-mono">
                    {dayjs(selectedMessage.createdAt).format('D MMMM YYYY, h:mm A')}
                  </span>
                </div>

                {/* Subject */}
                <div>
                  <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1 block">Subject</label>
                  <h4 className="text-sm font-bold text-white sm:text-base">{selectedMessage.subject}</h4>
                </div>

                {/* Message Body */}
                <div>
                  <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block">Message</label>
                  <div className="bg-slate-800/80 border border-slate-700/60 rounded-xl p-4 text-slate-200 text-xs leading-relaxed whitespace-pre-wrap font-sans sm:text-sm">
                    {selectedMessage.message}
                  </div>
                </div>

              </div>

              {/* Modal Footer / Actions */}
              <div className="pt-4 border-t border-slate-800 grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-between gap-3">
                <div className="contents sm:flex sm:items-center sm:gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleReadState(selectedMessage)}
                    className="w-full min-w-0 sm:w-auto px-1.5 sm:px-4 py-2 rounded-xl text-[10px] sm:text-xs font-bold bg-sky-500/10 text-sky-400 border border-sky-500/20 hover:bg-sky-500/20 transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
                  >
                    {selectedMessage.isRead ? <Clock className="w-3.5 h-3.5 shrink-0" /> : <Check className="w-3.5 h-3.5 shrink-0" />}
                    <span>{selectedMessage.isRead ? 'Mark as Unread' : 'Mark as Read'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isUpdatingStatus}
                    onClick={() => handleToggleResolve(selectedMessage)}
                    className={clsx(
                      "w-full min-w-0 sm:w-auto px-1.5 sm:px-4 py-2 rounded-xl text-[10px] sm:text-xs font-bold border transition-colors flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-50",
                      selectedMessage.status === 'resolved'
                        ? "bg-amber-500/10 text-amber-400 border-amber-500/20 hover:bg-amber-500/20"
                        : "bg-emerald-500/10 text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20"
                    )}
                  >
                    {isUpdatingStatus ? (
                      <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
                    ) : (
                      selectedMessage.status === 'resolved'
                        ? <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        : <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{selectedMessage.status === 'resolved' ? 'Reopen' : 'Mark as Resolved'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMessageToDelete(selectedMessage)}
                    className="w-full min-w-0 sm:w-auto px-1.5 sm:px-3.5 py-2 rounded-xl text-[10px] sm:text-xs font-bold bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Delete</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedMessage(null)}
                  className="w-full min-w-0 sm:w-auto px-1.5 sm:px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] sm:text-xs font-semibold transition-colors border border-slate-700 text-center whitespace-nowrap"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* CONFIRMATION MODAL FOR DELETING SUPPORT MESSAGE */}
        {messageToDelete && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-slate-900 border border-slate-700/80 rounded-2xl p-6 max-w-md w-full shadow-2xl text-white">
              <div className="flex items-start gap-3.5 mb-4">
                <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 flex items-center justify-center shrink-0 mt-0.5">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white sm:text-base">Delete this support message?</h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">This action cannot be undone.</p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setMessageToDelete(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => handleDeleteMessage(messageToDelete)}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-colors flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  <span>Delete</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {!supportInboxOnly && <>
        {/* SEND US A MESSAGE & CONTACT INFORMATION GRID */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-12 items-stretch">
          {/* Contact Form Column (2 Cols on Desktop) */}
          <div className="lg:col-span-2 bg-slate-900 border border-slate-700/50 rounded-2xl p-6 sm:p-8 shadow-lg flex flex-col justify-between h-full">
            <div className="mb-6">
              <h2 className="text-lg font-bold text-white mb-1 sm:text-xl">Send Us a Message</h2>
              <p className="text-xs text-slate-400 font-medium">Fill in the details below and we'll get back to you.</p>
              {isPendingUser && (
                <p className="mt-2 text-xs text-yellow-300">
                  Message the administrator to speed up your approval.
                </p>
              )}
            </div>

            {submitted ? (
              <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-8 text-center animate-in fade-in zoom-in-95 duration-300">
                <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto mb-4 border border-emerald-500/40">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-white mb-2 sm:text-lg">Message Sent Successfully!</h3>
                <p className="text-xs text-slate-300 font-medium max-w-md mx-auto mb-6 sm:text-sm">
                  Thank you for reaching out. We have received your query and will respond as soon as possible.
                </p>
                <button
                  type="button"
                  onClick={() => setSubmitted(false)}
                  className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs transition-colors shadow-lg sm:text-sm"
                >
                  Send Another Message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-6">
                {error && (
                  <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm font-medium">
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div>
                    <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block sm:text-sm">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. John Doe"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-200 focus:border-slate-500/50 outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block sm:text-sm">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="e.g. john@example.com"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-200 focus:border-slate-500/50 outline-none transition-colors"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div>
                    <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block sm:text-sm">
                      Query Type
                    </label>
                    <div className="relative">
                      <select
                        value={queryType}
                        onChange={(e) => setQueryType(e.target.value)}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-200 focus:border-slate-500/50 outline-none appearance-none transition-colors cursor-pointer pr-10"
                      >
                        <option value="General Query">General Query</option>
                        <option value="Technical Issue">Technical Issue</option>
                        <option value="Account / Access">Account / Access</option>
                        <option value="Feedback">Feedback</option>
                        <option value="Other">Other</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block sm:text-sm">
                      Subject
                    </label>
                    <input
                      type="text"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Summary of your inquiry"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-200 focus:border-slate-500/50 outline-none transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block sm:text-sm">
                    Message
                  </label>
                  <textarea
                    required
                    rows={5}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Provide details about your query or feedback..."
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-4 text-sm font-medium text-slate-200 focus:border-slate-500/50 outline-none transition-colors resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs transition-colors flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 disabled:cursor-not-allowed sm:text-sm"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Sending...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>Send Message</span>
                    </>
                  )}
                </button>
              </form>
            )}
          </div>

          {/* CONTACT INFORMATION CARD */}
          <div className="bg-slate-900 border border-slate-700/50 rounded-2xl p-6 sm:p-8 shadow-lg flex flex-col justify-between h-full">
            <div>
              <h2 className="text-lg font-bold text-white mb-6 sm:text-xl">Get in touch</h2>


              {/* Contact Links */}
              <div className="space-y-4">
                {/* Email */}
                <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-slate-800/50 hover:bg-slate-800 border border-slate-700/50 transition-all group">
                  <div className="w-9 h-9 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Email</p>
                    <p className="text-xs lg:text-[11.5px] xl:text-xs font-medium text-slate-200 tracking-tight pr-1.5 transition-colors">
                      suyalpriyanshu2@gmail.com
                    </p>
                  </div>
                </div>

                {/* Portfolio */}
                <a
                  href="https://portfolio-ten-blond-87.vercel.app"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-3.5 p-3.5 rounded-xl bg-slate-800/50 hover:bg-slate-800 border border-slate-700/50 transition-all group"
                >
                  <div className="w-9 h-9 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Portfolio</p>
                      <p className="text-xs font-medium text-slate-200 transition-colors sm:text-sm">
                        Priyanshu Suyal
                      </p>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-500 transition-colors" />
                  </div>
                </a>

                {/* GitHub */}
                <a
                  href="https://github.com/Priyanshu12334"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-3.5 p-3.5 rounded-xl bg-slate-800/50 hover:bg-slate-800 border border-slate-700/50 transition-all group"
                >
                  <div className="w-9 h-9 rounded-lg bg-slate-700/50 border border-slate-600/50 text-slate-200 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <Github className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">GitHub</p>
                      <p className="text-xs font-medium text-slate-200 transition-colors sm:text-sm">
                        Priyanshu12334
                      </p>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-500 transition-colors" />
                  </div>
                </a>

                {/* LinkedIn */}
                <a
                  href="https://www.linkedin.com/in/priyanshu-suyal-5732b224a"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-3.5 p-3.5 rounded-xl bg-slate-800/50 hover:bg-slate-800 border border-slate-700/50 transition-all group"
                >
                  <div className="w-9 h-9 rounded-lg bg-[#0A9FE8]/10 border border-[#0A9FE8]/20 text-[#0A9FE8] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <Linkedin className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">LinkedIn</p>
                      <p className="text-xs font-medium text-slate-200 transition-colors sm:text-sm">
                        Priyanshu Suyal
                      </p>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-500 transition-colors" />
                  </div>
                </a>
              </div>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-800 text-xs text-slate-400 font-medium">
              <p>Typical response time: Within 24 hours</p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="pt-8 border-t border-slate-800/60 text-center text-slate-500 text-xs font-medium pb-6">
          <p>© TaskPilot Support & Help Center. All rights reserved.</p>
        </footer>
        </>}
      </main>
      {!supportInboxOnly && isSupportModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div role="dialog" aria-modal="true" aria-labelledby="contact-support-title" className="bg-slate-900 border border-slate-700/80 rounded-2xl p-6 sm:p-8 max-w-xl w-full shadow-2xl text-white">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h2 id="contact-support-title" className="text-base font-bold text-white tracking-tight sm:text-lg">Contact Support</h2>
              <button type="button" onClick={() => setIsSupportModalOpen(false)} className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors" aria-label="Close support form">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSupportModalSubmit} className="pt-5 space-y-4">
              <div>
                <label htmlFor="support-category" className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block sm:text-sm">Category</label>
                <div className="relative">
                  <select id="support-category" value={modalQueryType} onChange={(event) => setModalQueryType(event.target.value)} className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-200 focus:border-slate-500/50 outline-none appearance-none transition-colors cursor-pointer pr-10">
                    {['General Query', 'Technical Issue', 'Account / Access', 'Feedback', 'Other'].map(category => <option key={category} value={category}>{category}</option>)}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
              <div>
                <label htmlFor="support-subject" className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block sm:text-sm">Subject</label>
                <input id="support-subject" type="text" required maxLength={160} value={modalSubject} onChange={(event) => setModalSubject(event.target.value)} placeholder="Summary of your inquiry" className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-200 focus:border-slate-500/50 outline-none transition-colors" />
              </div>
              <div>
                <label htmlFor="support-message" className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block sm:text-sm">Message</label>
                <textarea id="support-message" required maxLength={5000} rows={5} value={modalMessage} onChange={(event) => setModalMessage(event.target.value)} placeholder="Provide details about your query..." className="w-full bg-slate-800 border border-slate-700 rounded-xl p-4 text-sm font-medium text-slate-200 focus:border-slate-500/50 outline-none transition-colors resize-none" />
              </div>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button type="button" onClick={() => setIsSupportModalOpen(false)} className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 transition-colors">Cancel</button>
                <button type="submit" disabled={isSendingSupport} className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed">
                  {isSendingSupport ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>{isSendingSupport ? 'Sending...' : 'Send Message'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {!supportInboxOnly && supportToast && (
        <div role="status" aria-live="polite" className={clsx('fixed top-16 sm:top-5 right-4 z-[120] flex items-start gap-3 px-4 py-3 rounded-xl border shadow-2xl text-sm font-medium backdrop-blur animate-[slideIn_0.25s_ease-out]', supportToast.type === 'success' ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200' : 'bg-red-950/90 border-red-500/40 text-red-200')}>
          {supportToast.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" /> : <X className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />}
          <span className="flex-1 leading-snug">{supportToast.message}</span>
          <button type="button" onClick={() => setSupportToast(null)} className="opacity-50 hover:opacity-100 transition shrink-0" aria-label="Dismiss notification"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}
    </div>
  );
}
