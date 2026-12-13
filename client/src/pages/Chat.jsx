import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, Send, Loader2, Trash2 } from 'lucide-react';
import { socket } from '../socket';
import api from '../services/api';
import {
  readDemoData,
  readDemoChatMessages,
  writeDemoChatMessages,
  mergeDemoChatMessages,
  deleteDemoChatMessage,
  DEMO_CHAT_STORAGE_KEY,
  DEMO_DELETED_CHAT_STORAGE_KEY,
  DEMO_CHAT_CLEARED_AT_KEY,
  markDemoModified,
  seededDemoChatMessages,
  readDemoChatClearedAt,
  writeDemoChatClearedAt,
  clearDemoChatClearedAt,
} from '../utils/demoSession';
import { toast } from '../utils/toast';
import clsx from 'clsx';
import UserAvatar from '../components/UserAvatar';
import RoleBadge from '../components/RoleBadge';
import LogoutOverlay from '../components/LogoutOverlay';
import ConfirmLogoutModal from '../components/ConfirmLogoutModal';

// Shared socket instance imported above

// Module-level caches to prevent flashing loading states when returning to Chat
const CACHE_STALE_TIME_MS = 60_000;
let cachedForUserKey = null;
let cachedMessages = null;
let cachedMessagesAt = 0;
const contentFadeClass = 'transition-opacity duration-150 animate-[content-fade-in_150ms_ease-out_both] motion-reduce:animate-none';
const getSafeMessageDate = (message) => {
  for (const raw of [message?.createdAt, message?.timestamp]) {
    if (raw == null) continue;
    const date = new Date(raw);
    if (!Number.isNaN(date.getTime())) return date;
  }
  return new Date();
};

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const renderTextWithMentions = (text, roleByName, isSelf) => {
  if (!text) return text || '';
  const names = [...roleByName.keys()].sort((a, b) => b.length - a.length);
  const pattern = names.length
    ? new RegExp(`@(${names.map(escapeRegExp).join('|')})(?![\\w])`, 'gi')
    : /@(\w+)/g;
  const parts = text.split(pattern);
  if (parts.length === 1) return text;
  return parts.map((part, index) => {
    if (index % 2 !== 1) return part;
    if (isSelf) {
      return <span key={index} className="bg-black/20 text-white font-semibold px-1.5 py-0.5 rounded">@{part}</span>;
    }
    const role = roleByName.get(part.toLowerCase());
    return (
      <span key={index} className={role === 'admin' ? 'text-emerald-400 font-semibold' : 'text-sky-400 font-semibold'}>
        @{part}
      </span>
    );
  });
};

const ChatMessageSkeleton = ({ isSelf, width, lineWidths }) => (
  <div className={clsx(
    'flex max-w-[80%] sm:max-w-[75%] items-end gap-2 animate-pulse',
    isSelf ? 'ml-auto flex-row-reverse' : 'mr-auto'
  )}>
    {!isSelf && <div className="h-7 w-7 shrink-0 rounded-full bg-slate-700/50" aria-hidden="true" />}
    <div className="flex min-w-0 flex-col">
      {!isSelf && <div className="mb-0.5 hidden h-2.5 w-12 rounded bg-slate-700/50 sm:block" aria-hidden="true" />}
      <div className={clsx(
        'relative w-fit max-w-full rounded-lg px-2.5 py-1.5 sm:rounded-2xl sm:px-3 break-words shadow-sm',
        width,
        isSelf
          ? 'bg-orange-700/40 text-white rounded-br-sm sm:rounded-br-none'
          : 'bg-slate-700/50 text-slate-100 border border-slate-700/50 rounded-bl-sm sm:rounded-bl-none'
      )}>
        <div className={clsx('mb-1 h-2.5 w-12 rounded sm:hidden', isSelf ? 'bg-orange-200/30' : 'bg-slate-700/50')} aria-hidden="true" />
        <div className="flex items-end gap-1">
          <div className={clsx('space-y-0', isSelf && 'pr-6')}>
            {lineWidths.map((lineWidth, index) => (
              <div
                key={index}
                className={clsx('h-4 rounded', isSelf ? 'bg-orange-200/30' : 'bg-slate-500/50', lineWidth)}
                aria-hidden="true"
              />
            ))}
          </div>
          <span className={clsx(
            'mb-0.5 block h-2.5 w-7 shrink-0 rounded sm:hidden',
            isSelf ? 'bg-orange-100/30' : 'bg-slate-500/50'
          )} aria-hidden="true" />
        </div>
        <span className={clsx(
          'ml-auto mt-1 hidden h-2.5 w-7 rounded sm:block',
          isSelf ? 'bg-orange-100/30' : 'bg-slate-500/50'
        )} aria-hidden="true" />
      </div>
    </div>
  </div>
);

export default function Chat() {
  const { user, logout, updateUserData } = useAuth();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  const updateUserDataRef = useRef(updateUserData);
  navigateRef.current = navigate;
  updateUserDataRef.current = updateUserData;
  const isDemoChatUser = user?.isDemo === true || user?.email?.toLowerCase()?.endsWith('@demo.com') === true;
  const chatCacheUserKey = `${user?._id || ''}:${isDemoChatUser ? 'demo' : 'real'}:${user?.chatJoinedAt || ''}`;

  // Clear user cache if user changes
  if (cachedForUserKey !== chatCacheUserKey) {
    cachedMessages = null;
    cachedMessagesAt = 0;
    cachedForUserKey = chatCacheUserKey;
  }

  // Helper functions for chat cleared timestamp persistence
  const getUserChatClearedAtKey = () => `chatClearedAt_${user?._id || 'anonymous'}`;
  const readUserChatClearedAt = () => {
    try {
      const stored = localStorage.getItem(getUserChatClearedAtKey());
      return stored ? parseInt(stored, 10) : 0;
    } catch {
      return 0;
    }
  };
  const writeUserChatClearedAt = (timestamp) => {
    try {
      localStorage.setItem(getUserChatClearedAtKey(), String(timestamp));
    } catch { /* Storage may be unavailable. */ }
  };

  const messageListRef = useRef(null);
  const deleteMessageTimerRef = useRef(null);
  const [selectedMessageId, setSelectedMessageId] = useState(null);
  
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showClearChatConfirm, setShowClearChatConfirm] = useState(false);
  const [clearingChat, setClearingChat] = useState(false);
  const [messages, setMessages] = useState(() => (isDemoChatUser ? readDemoChatMessages() : cachedMessages) || []);
  const [loadingMessages, setLoadingMessages] = useState(!cachedMessages);
  const [inputMessage, setInputMessage] = useState('');
  const [typingUser, setTypingUser] = useState(null);
  const [chatNotice, setChatNotice] = useState('');
  const typingTimeoutRef = useRef(null);
  const inputRef = useRef(null);
  const [mentionUsers, setMentionUsers] = useState([]);
  const [mention, setMention] = useState(null);
  const [mentionIndex, setMentionIndex] = useState(0);

  // Socket Connection & Listeners
  useEffect(() => {
    let isEffectActive = true;

    if (!isDemoChatUser) {
      setMessages(cachedMessages || []);
      setLoadingMessages(!cachedMessages);
    }

    const fetchMessages = async () => {
      try {
        const res = await api.get('/messages');
        if (!isEffectActive) return;
        const rawMessages = Array.isArray(res.data) ? res.data : [];
        
        // Get the cleared timestamp for filtering
        const userClearedAt = isDemoChatUser ? readDemoChatClearedAt() : readUserChatClearedAt();
        
        const history = rawMessages
          .filter(m => isDemoChatUser || m?.isDemo !== true)
          // Filter out messages created before the cleared timestamp
          .filter(m => {
            if (!userClearedAt) return true;
            const msgDate = new Date(m.createdAt || m.timestamp);
            return msgDate && !Number.isNaN(msgDate.getTime()) && msgDate.getTime() > userClearedAt;
          })
          .map(m => ({
            _id: m._id,
            clientMessageId: m.clientMessageId || m._id,
            senderId: m.senderId || m.user?._id || m.user || '',
            senderName: m.senderName || m.name,
            senderRole: m.senderRole || m.role || m.user?.role || '',
            user: m.senderId || m.user?._id || m.user || '',
            name: m.senderName || m.name,
            profilePhotoUrl: m.profilePhotoUrl || '',
            role: m.senderRole || m.role || m.user?.role || '',
            status: m.status || '',
            text: m.text || m.content,
            content: m.content || m.text,
            isDemo: m.isDemo === true,
            isSeeded: m.isSeeded === true,
            createdAt: m.createdAt || m.timestamp,
            timestamp: m.timestamp || m.createdAt,
          }));
        const nextMessages = isDemoChatUser
          ? writeDemoChatMessages(mergeDemoChatMessages(readDemoChatMessages(), history))
          : history;
        setMessages(nextMessages);
        cachedMessages = nextMessages;
        cachedMessagesAt = Date.now();
      } catch (error) {
        if (!isEffectActive) return;
        console.error("Failed to load chat history", error);
        if (error.response?.data?.errorCode === 'CHAT_ACCESS_REQUIRED') {
          cachedMessages = null;
          cachedMessagesAt = 0;
          setMessages([]);
          updateUserDataRef.current({ canAccessChat: false });
          navigateRef.current('/dashboard', {
            replace: true,
            state: { toastMessage: 'Available after admin approval' },
          });
        }
      } finally {
        if (isEffectActive) setLoadingMessages(false);
      }
    };
    if (isDemoChatUser || !cachedMessages || Date.now() - cachedMessagesAt >= CACHE_STALE_TIME_MS) {
      fetchMessages();
    } else {
      setLoadingMessages(false);
      fetchMessages();
    }

    socket.connect();

    const handleReceiveMessage = (messageData) => {
      if (isDemoChatUser) {
        const next = writeDemoChatMessages(mergeDemoChatMessages(readDemoChatMessages(), [messageData]));
        setMessages(next);
        cachedMessages = next;
        cachedMessagesAt = Date.now();
        return;
      }
      if (messageData?.isDemo === true) return;
      setMessages((prev) => {
        if (prev.some(m => m._id === messageData._id)) return prev;
        const next = [...prev, messageData];
        cachedMessages = next;
        cachedMessagesAt = Date.now();
        return next;
      });
    };

    const handleMessageDeleted = (messageId) => {
      if (isDemoChatUser) {
        setMessages((prev) => {
          const next = deleteDemoChatMessage(messageId, prev);
          cachedMessages = next;
          cachedMessagesAt = Date.now();
          return next;
        });
        return;
      }
      setMessages((prev) => {
        const next = prev.filter((msg) => String(msg._id) !== String(messageId));
        cachedMessages = next;
        cachedMessagesAt = Date.now();
        return next;
      });
    };

    const handleDemoMessageLimitReached = ({ message } = {}) => {
      setChatNotice(message || 'The demo chat has reached its visitor message limit.');
    };

    const handleUserTyping = (name) => {
      if (name === user?.name) return;
      setTypingUser(name);
    };

    const handleUserStopTyping = () => {
      setTypingUser(null);
    };

    const handleChatAccessRevoked = () => {
      cachedMessages = null;
      cachedMessagesAt = 0;
      setMessages([]);
      updateUserDataRef.current({ canAccessChat: false });
      navigateRef.current('/dashboard', {
        replace: true,
        state: { toastMessage: 'Available after admin approval' },
      });
    };

    socket.on('receiveMessage', handleReceiveMessage);
    socket.on('messageDeleted', handleMessageDeleted);
    socket.on('demoMessageLimitReached', handleDemoMessageLimitReached);
    socket.on('userTyping', handleUserTyping);
    socket.on('userStopTyping', handleUserStopTyping);
    socket.on('chatAccessRevoked', handleChatAccessRevoked);

    const syncSharedDemoMessages = () => {
      if (!isDemoChatUser) return;
      const next = readDemoChatMessages();
      setMessages(next);
      cachedMessages = next;
      cachedMessagesAt = Date.now();
    };
    const handleStorage = event => {
      if (event.key === DEMO_CHAT_STORAGE_KEY) syncSharedDemoMessages();
    };
    if (isDemoChatUser) {
      window.addEventListener('storage', handleStorage);
      window.addEventListener('demoSandboxReset', syncSharedDemoMessages);
    }

    return () => {
      isEffectActive = false;
      socket.off('receiveMessage', handleReceiveMessage);
      socket.off('messageDeleted', handleMessageDeleted);
      socket.off('userTyping', handleUserTyping);
      socket.off('userStopTyping', handleUserStopTyping);
      socket.off('demoMessageLimitReached', handleDemoMessageLimitReached);
      socket.off('chatAccessRevoked', handleChatAccessRevoked);
      if (isDemoChatUser) {
        window.removeEventListener('storage', handleStorage);
        window.removeEventListener('demoSandboxReset', syncSharedDemoMessages);
      }
    };
  }, [chatCacheUserKey, isDemoChatUser, user?._id, user?.name]);

  useEffect(() => {
    if (!isDemoChatUser || !user?.token || user.token === 'demo-local-token') return undefined;
    socket.disconnect();
    socket.connect();
    let active = true;
    let syncInProgress = false;
    const syncBackendMessages = async () => {
      if (!active || syncInProgress) return;
      syncInProgress = true;
      try {
        const response = await api.get('/messages');
        if (!active) return;
        let next = writeDemoChatMessages(mergeDemoChatMessages(readDemoChatMessages(), response.data || []));
        setMessages(next);
        cachedMessages = next;
        cachedMessagesAt = Date.now();

        const pending = readDemoChatMessages().filter(message => !message.isSeeded && message.syncStatus === 'pending');
        for (const message of pending) {
          if (!active) break;
          const sent = await api.post('/messages', {
            text: message.text,
            clientMessageId: message.clientMessageId || message._id,
          });
          if (!active) break;
          next = writeDemoChatMessages(mergeDemoChatMessages(readDemoChatMessages(), [{ ...sent.data, syncStatus: 'synced' }]));
          setMessages(next);
          cachedMessages = next;
          cachedMessagesAt = Date.now();
        }
      } catch (error) {
        // Keep unsynced messages in shared local storage and retry quietly.
        console.warn('[Chat] Demo message sync will retry:', error.message);
      } finally {
        syncInProgress = false;
      }
    };
    void syncBackendMessages();
    const retryTimer = window.setInterval(syncBackendMessages, 7000);
    return () => {
      active = false;
      window.clearInterval(retryTimer);
    };
  }, [isDemoChatUser, user?.token]);

  useEffect(() => {
    if (!isDemoChatUser) return undefined;
    const resetExpiredLocalMessages = () => {
      const next = readDemoChatMessages();
      setMessages(next);
      cachedMessages = next;
      cachedMessagesAt = Date.now();
    };
    const timer = window.setInterval(resetExpiredLocalMessages, 30000);
    return () => window.clearInterval(timer);
  }, [isDemoChatUser]);

  // Lock chat shell to visual viewport on mobile to handle virtual keyboard
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const sync = () => {
      const el = document.querySelector('[data-chat-shell]');
      if (el) el.style.height = `${vv.height}px`;
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      const list = messageListRef.current;
      if (list) list.scrollTo({ top: list.scrollHeight, behavior: 'instant' });
    };
    vv.addEventListener('resize', sync);
    vv.addEventListener('scroll', sync);
    return () => {
      vv.removeEventListener('resize', sync);
      vv.removeEventListener('scroll', sync);
    };
  }, []);
  useEffect(() => {
    const messageList = messageListRef.current;
    if (messageList) messageList.scrollTo({ top: messageList.scrollHeight, behavior: 'smooth' });
  }, [messages, typingUser]);

  useEffect(() => {
    if (!selectedMessageId) return undefined;
    const handleOutsideClick = (event) => {
      if (event.target.closest('[data-chat-bubble], [data-chat-delete-btn]')) return;
      setSelectedMessageId(null);
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, [selectedMessageId]);

  useEffect(() => () => {
    if (deleteMessageTimerRef.current) clearTimeout(deleteMessageTimerRef.current);
  }, []);

  // Approved users available for @mentions (Admin/Member only, excluding pending/blocked and self)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get('/user/assignable');
        if (cancelled) return;
        const list = Array.isArray(res.data) ? res.data : [];
        setMentionUsers(list.filter((person) => {
          const role = person?.role?.toLowerCase();
          const status = person?.status?.toLowerCase();
          return (role === 'admin' || role === 'member')
            && status !== 'pending'
            && status !== 'blocked'
            && person?.isBlocked !== true
            && String(person?._id) !== String(user?._id);
        }));
      } catch {
        // Mentions are a progressive enhancement; failures are ignored silently.
      }
    })();
    return () => { cancelled = true; };
  }, [user?._id]);

  const mentionRoleByName = useMemo(() => {
    const roles = new Map();
    const add = (name, role) => {
      const key = name?.trim().toLowerCase();
      if (key) roles.set(key, role?.toLowerCase() === 'admin' ? 'admin' : 'member');
    };
    add(user?.name, user?.role);
    mentionUsers.forEach((person) => add(person?.name, person?.role));
    return roles;
  }, [mentionUsers, user?.name, user?.role]);

  const mentionCandidates = useMemo(() => {
    if (!mention) return [];
    const query = mention.query.trim().toLowerCase();
    return mentionUsers
      .filter(person => !query || person?.name?.toLowerCase().includes(query))
      .slice(0, 6);
  }, [mention, mentionUsers]);

  const handleInputChange = (e) => {
    setInputMessage(e.target.value);

    const caret = e.target.selectionStart ?? e.target.value.length;
    const beforeCaret = e.target.value.slice(0, caret);
    const atIndex = beforeCaret.lastIndexOf('@');
    const isMentionToken = atIndex >= 0
      && (atIndex === 0 || /\s/.test(beforeCaret[atIndex - 1]))
      && !/\s/.test(beforeCaret.slice(atIndex + 1));
    if (isMentionToken) {
      setMention({ start: atIndex, query: beforeCaret.slice(atIndex + 1) });
      setMentionIndex(0);
    } else {
      setMention(null);
    }

    // Clear existing timeout to restart debounce timer
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    if (e.target.value.trim() === '') {
      socket.emit('stopTyping');
      return;
    }

    // Ping the active user flag
    socket.emit('typing', user?.name);

    // Apply the 1.5 seconds debounce
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit('stopTyping');
    }, 1500);
  };

  const selectMention = (person) => {
    if (!person || !mention) return;
    const input = inputRef.current;
    const caret = input?.selectionStart ?? inputMessage.length;
    const before = inputMessage.slice(0, mention.start);
    const after = inputMessage.slice(caret);
    const inserted = `@${person.name} `;
    setInputMessage(before + inserted + after);
    setMention(null);
    setMentionIndex(0);
    requestAnimationFrame(() => {
      if (!input) return;
      input.focus();
      const pos = before.length + inserted.length;
      input.setSelectionRange(pos, pos);
    });
  };

  const handleInputKeyDown = (e) => {
    if (!mention) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      setMention(null);
      return;
    }
    if (mentionCandidates.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setMentionIndex(index => (index + 1) % mentionCandidates.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setMentionIndex(index => (index - 1 + mentionCandidates.length) % mentionCandidates.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      selectMention(mentionCandidates[mentionIndex] || mentionCandidates[0]);
    }
  };

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!inputMessage.trim()) return;

    const messageData = { text: inputMessage };

    if (isDemoChatUser) {
      const now = new Date().toISOString();
      const clientMessageId = `demo-message-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const message = {
        _id: clientMessageId,
        clientMessageId,
        senderId: user?._id,
        senderName: user?.name === 'Demo Admin' ? 'Demo Admin' : 'Demo Member',
        senderRole: user?.role?.toLowerCase() === 'admin' ? 'admin' : 'member',
        user: user?._id,
        name: user?.name === 'Demo Admin' ? 'Demo Admin' : 'Demo Member',
        role: user?.role?.toLowerCase() === 'admin' ? 'admin' : 'member',
        text: inputMessage.trim(),
        content: inputMessage.trim(),
        isDemo: true,
        isSeeded: false,
        syncStatus: 'pending',
        createdAt: now,
        timestamp: now,
      };
      const nextMessages = writeDemoChatMessages(mergeDemoChatMessages(readDemoChatMessages(), [message]));
      const demoData = readDemoData();
      if (demoData) markDemoModified(demoData);
      setMessages(nextMessages);
      cachedMessages = nextMessages;
      cachedMessagesAt = Date.now();
    } else socket.emit('sendMessage', messageData);
    setInputMessage('');
    setMention(null);
    setChatNotice('');
    socket.emit('stopTyping');
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
  };

  const handleDeleteMessage = async (messageId) => {
    if (!messageId) return;
    try {
      const res = await api.delete(`/messages/${encodeURIComponent(messageId)}`);
      const deletedId = res?.data?.deletedId || messageId;

      if (isDemoChatUser) {
        deleteDemoChatMessage(messageId);
        if (String(deletedId) !== String(messageId)) {
          deleteDemoChatMessage(deletedId);
        }
        const demoData = readDemoData();
        if (demoData) markDemoModified(demoData);
      }

      setMessages((prev) => {
        const next = prev.filter(
          (m) => String(m._id) !== String(deletedId)
            && String(m._id) !== String(messageId)
            && String(m.clientMessageId) !== String(deletedId)
            && String(m.clientMessageId) !== String(messageId)
        );
        cachedMessages = next;
        cachedMessagesAt = Date.now();
        return next;
      });
      setSelectedMessageId(null);
    } catch (error) {
      console.error('Failed to delete message:', error);
      toast.error(error?.response?.data?.message || 'Failed to delete message. Please try again.');
    }
  };

  const handleClearChat = async () => {
    if (clearingChat) return;
    setClearingChat(true);
    const clearedAt = Date.now();
    try {
      await api.patch('/chat/clear');
      toast.success('Chat cleared from your view');
      if (isDemoChatUser) {
        writeDemoChatMessages([]);
        writeDemoChatClearedAt(clearedAt);
        const demoData = readDemoData();
        if (demoData) markDemoModified(demoData);
      } else {
        // For real users, backend updates user.chatClearedAt; we clear local cache
        writeUserChatClearedAt(clearedAt);
      }
      setMessages([]);
      cachedMessages = [];
      cachedMessagesAt = Date.now();
    } catch (error) {
      console.error('Failed to clear chat:', error);
      toast.error(error?.response?.data?.message || 'Failed to clear chat. Please try again.');
    } finally {
      setClearingChat(false);
      setShowClearChatConfirm(false);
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
    } catch (err) {
      setIsLoggingOut(false);
      setLogoutError(err.response?.data?.message || 'Logout failed. Please try again.');
      return;
    }
    const remaining = Math.max(0, 800 - (Date.now() - start));
    setTimeout(() => {
      logout();
      navigate('/login', { replace: true });
    }, remaining);
  };

  return (
    <div data-chat-shell className="fixed inset-0 h-screen h-dvh bg-slate-900 text-white flex flex-col min-h-0 overflow-hidden sm:static sm:h-screen sm:flex-row sm:overflow-hidden" style={{ height: '100dvh' }}>
      
      {/* Subtle Green Ambient Glows - Top-Left & Bottom-Right */}
      <div className="pointer-events-none fixed -top-32 -left-32 w-80 sm:w-[480px] h-80 sm:h-[480px] bg-emerald-500/10 rounded-full blur-3xl z-0" />
      <div className="pointer-events-none fixed -bottom-32 -right-32 w-80 sm:w-[480px] h-80 sm:h-[480px] bg-emerald-500/10 rounded-full blur-3xl z-0" />

      <LogoutOverlay show={isLoggingOut} error={logoutError} />
      <ConfirmLogoutModal
        open={showLogoutConfirm}
        onCancel={() => setShowLogoutConfirm(false)}
        onConfirm={() => { setShowLogoutConfirm(false); performLogout(); }}
      />
      
      {/* Clear Chat Confirmation Modal */}
      {showClearChatConfirm && (
        <div
          className="fixed inset-0 z-[150] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setShowClearChatConfirm(false); }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-chat-title"
          aria-describedby="clear-chat-desc"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-700/50 bg-slate-900 p-6 shadow-2xl">
            <h2 id="clear-chat-title" className="text-lg font-bold text-white">
              Clear chat from your view?
            </h2>
            <p id="clear-chat-desc" className="mt-2 text-sm text-slate-400">
              This will remove all messages from your view only. Other team members will still see the chat history.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setShowClearChatConfirm(false)}
                disabled={clearingChat}
                className="inline-flex h-10 items-center justify-center rounded-lg bg-slate-800 px-4 text-sm font-semibold text-slate-200 transition-colors hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearChat}
                disabled={clearingChat}
                className="inline-flex h-10 items-center justify-center rounded-lg bg-red-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {clearingChat ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2" />
                    <span>Clearing...</span>
                  </>
                ) : (
                  'Clear Chat'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 flex flex-col pt-16 pb-0 sm:px-8 lg:px-10 sm:pt-4 sm:pb-3 relative z-10 sm:[margin-left:var(--taskpilot-sidebar-w,0px)]">
        <header className="w-full py-2 px-3 sm:px-4 sm:py-2.5 flex items-center justify-between shrink-0 border-b border-white/[0.06] bg-transparent">
          <div>
            <h2 className="text-base sm:text-2xl font-semibold text-white">
              Team Chat
            </h2>
          </div>
          
           {/* Clear Chat Button - Admin & Member */}
           {(user?.role?.toLowerCase() === 'admin' || user?.role?.toLowerCase() === 'member') && (
             <button
               type="button"
               onClick={() => setShowClearChatConfirm(true)}
               disabled={clearingChat}
               className="inline-flex h-8 items-center justify-center gap-1 sm:gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[11px] font-medium text-slate-300 hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-400 active:bg-red-500/15 active:text-red-400 transition disabled:opacity-50 disabled:cursor-not-allowed"
             >
               <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
               <span>Clear Chat</span>
             </button>
           )}
        </header>

        {chatNotice && (
          <p role="status" className="mx-3 mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 sm:mx-4">
            {chatNotice}
          </p>
        )}

        {/* Chat Area */}
        <div ref={messageListRef} className={clsx('flex flex-1 min-h-0 flex-col overflow-y-auto overscroll-contain p-3 sm:p-6 gap-2 sm:gap-3 no-scrollbar', !loadingMessages && contentFadeClass)}>
          {loadingMessages ? (
            <>
              <ChatMessageSkeleton isSelf={false} width="w-44" lineWidths={['w-32']} />
              <ChatMessageSkeleton isSelf={true} width="w-40" lineWidths={['w-28']} />
              <ChatMessageSkeleton isSelf={false} width="w-52" lineWidths={['w-40', 'w-24']} />
              <ChatMessageSkeleton isSelf={true} width="w-48" lineWidths={['w-36', 'w-20']} />
              <ChatMessageSkeleton isSelf={false} width="w-40" lineWidths={['w-28']} />
              <ChatMessageSkeleton isSelf={true} width="w-56" lineWidths={['w-44', 'w-32']} />
            </>
          ) : messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-600 border-2 border-dashed border-slate-800 rounded-2xl">
              <MessageSquare className="w-12 h-12 mb-4 opacity-50" />
              <p>No messages yet. Say hello!</p>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isSelf = isDemoChatUser
                ? (msg.senderName || msg.name) === user?.name
                : (msg.senderId || msg.user?._id || msg.user)?.toString() === user?._id?.toString();
              const startsGroup = idx === 0
                || (messages[idx - 1].senderId || messages[idx - 1].user?._id || messages[idx - 1].user)?.toString()
                  !== (msg.senderId || msg.user?._id || msg.user)?.toString();
              const timeStr = getSafeMessageDate(msg)
                .toLocaleTimeString([], {
                  hour: 'numeric',
                  minute: '2-digit',
                  hour12: true,
                })
                .replace(/\b(a\.?m\.?|p\.?m\.?)\b/i, period => period.replace(/\./g, '').toUpperCase());

              return (
                <div
                  key={msg._id || msg.clientMessageId || idx}
                  className={clsx(
                    'flex max-w-[80%] sm:max-w-[75%] items-end gap-2 group',
                    isSelf ? 'ml-auto flex-row-reverse' : 'mr-auto',
                    !startsGroup && 'max-[639px]:-mt-1'
                  )}
                >
                  {!isSelf && (startsGroup ? (
                    <UserAvatar user={{ name: msg.name, profilePhotoUrl: msg.profilePhotoUrl, role: msg.role, status: msg.status }} size="sm" className="flex h-7 w-7 items-center justify-center leading-none shrink-0 select-none" />
                  ) : (
                    <>
                      <span className="h-7 w-7 shrink-0 sm:hidden" aria-hidden="true" />
                      <UserAvatar user={{ name: msg.name, profilePhotoUrl: msg.profilePhotoUrl, role: msg.role, status: msg.status }} size="sm" className="hidden h-7 w-7 flex shrink-0 items-center justify-center leading-none select-none sm:flex" />
                    </>
                  ))}

                  <div className="flex min-w-0 flex-col">
                    {!isSelf && (
                      <span className="mb-0.5 hidden px-1 text-[11px] font-semibold leading-tight text-slate-200 sm:block">
                        {msg.name}
                      </span>
                    )}
                    <div className={clsx('group/msg flex items-center gap-1.5', isSelf ? 'flex-row-reverse' : 'flex-row')}>
                      <div
                        data-chat-bubble
                        className={clsx(
                          'relative group/bubble w-fit max-w-full rounded-lg px-2.5 py-1.5 sm:rounded-2xl sm:px-3 break-words shadow-sm',
                          isSelf
                            ? 'bg-orange-700 text-white rounded-br-sm sm:rounded-br-none cursor-pointer md:cursor-auto'
                            : 'bg-slate-800 text-slate-100 border border-slate-700/50 rounded-bl-sm sm:rounded-bl-none'
                        )}
                        onClick={isSelf ? (e) => {
                          if (typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches) return;
                          e.stopPropagation();
                          setSelectedMessageId(current => (current === msg._id ? null : msg._id));
                        } : undefined}
                        onContextMenu={isSelf ? event => {
                          event.preventDefault();
                          setSelectedMessageId(current => (current === msg._id ? null : msg._id));
                        } : undefined}
                      >
                        {startsGroup && (
                          <span className={clsx(
                            'mb-0.5 block text-[10px] font-semibold leading-tight sm:hidden',
                            isSelf ? 'text-orange-200' : 'text-sky-300'
                          )}>
                            {msg.name}
                          </span>
                        )}
                        <div className="flex flex-wrap items-end gap-x-2.5 gap-y-1">
                          <p className="min-w-0 whitespace-pre-wrap break-words text-[14px] leading-snug sm:text-[13px] sm:leading-snug">
                            {renderTextWithMentions(msg.text, mentionRoleByName, isSelf)}
                          </p>
                          <span className={clsx(
                            'ml-auto self-end whitespace-nowrap text-[10px] opacity-75 leading-none',
                            isSelf ? 'text-orange-100' : 'text-slate-400'
                          )}>
                            {timeStr}
                          </span>
                        </div>

                      </div>

                      {isSelf && (
                        <button
                          type="button"
                          data-chat-delete-btn
                          onTouchStart={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteMessage(msg._id);
                          }}
                          className={clsx(
                            'shrink-0 text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg p-1.5 transition-all duration-150 hover:bg-red-500/20',
                            selectedMessageId === msg._id
                              ? 'inline-flex items-center justify-center opacity-100 pointer-events-auto'
                              : 'hidden md:inline-flex md:items-center md:justify-center md:opacity-0 md:pointer-events-none md:group-hover/msg:opacity-100 md:group-hover/msg:pointer-events-auto md:focus-visible:opacity-100 md:focus-visible:pointer-events-auto'
                          )}
                          title="Delete message"
                          aria-label="Delete message"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Typing Indicator */}
        {typingUser && (
          <div className="px-4 sm:px-8 py-1.5 text-xs italic text-slate-400 bg-slate-800/80 border-t border-slate-800/50 shrink-0">
            {typingUser} is typing...
          </div>
        )}

        {/* Message Input Box */}
         <div className="w-full shrink-0 flex items-center gap-2 border-t border-slate-800 bg-slate-900/80 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-0 sm:border-t-0 sm:border-slate-800/50 sm:bg-transparent">
          <form onSubmit={handleSendMessage} className="relative w-full flex items-center gap-2 sm:gap-3">
            {mention && mentionCandidates.length > 0 && (
              <div className="absolute bottom-full left-0 mb-2 w-72 max-w-[calc(100vw-3rem)] overflow-hidden rounded-xl border border-[#262A30] bg-[#181B1F] py-1 shadow-2xl z-30">
                {mentionCandidates.map((person, index) => (
                  <button
                    key={person._id}
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); selectMention(person); }}
                    onMouseEnter={() => setMentionIndex(index)}
                    className={clsx('flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors', index === mentionIndex ? 'bg-white/5' : 'hover:bg-white/5')}
                  >
                    <UserAvatar user={person} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-200">{person.name}</span>
                    <RoleBadge role={person.role} />
                  </button>
                ))}
              </div>
            )}
            <input
              ref={inputRef}
              type="text"
              value={inputMessage}
              onChange={handleInputChange}
              onKeyDown={handleInputKeyDown}
              onBlur={() => setMention(null)}
              onFocus={() => { const list = messageListRef.current; if (list) list.scrollTo({ top: list.scrollHeight, behavior: 'instant' }); }}
              placeholder="Type your message..."
              className="flex-1 h-11 rounded-xl border border-slate-700/70 bg-slate-800/60 px-3 text-base text-white placeholder:text-sm placeholder:text-slate-400 outline-none focus:outline-none focus-visible:outline-none focus:border-slate-600 focus:ring-0 transition-colors md:bg-[#141516] md:border md:border-white/[0.06] md:focus:border-white/[0.06] md:focus:outline-none md:focus:ring-0 md:rounded-2xl md:h-12 text-neutral-100 placeholder:text-neutral-400 sm:bg-transparent sm:border-slate-700/70 sm:focus:border-slate-600 sm:rounded-3xl sm:px-4 sm:py-3 sm:placeholder:text-sm sm:font-medium sm:text-slate-200"
            />
            <button
              type="submit"
              disabled={!inputMessage.trim()}
              className={clsx(
                "h-11 w-11 shrink-0 rounded-xl bg-orange-700 hover:bg-orange-600 text-white flex items-center justify-center p-2.5 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg transition-all sm:p-3 md:rounded-2xl md:h-12 md:w-12"
              )}
            >
              <Send className="w-4 h-4 sm:w-5 sm:h-4" />
            </button>
          </form>
        </div>

      </main>
    </div>
  );
}
