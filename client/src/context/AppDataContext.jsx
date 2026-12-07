import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import api from '../services/api';
import { socket } from '../socket';

const AppDataContext = createContext(null);
const userDataCache = new Map();
const notificationsRequests = new Map();
const supportCountRequests = new Map();

const createUserCache = () => ({ notifications: [], supportUnreadCount: null });

export function AppDataProvider({ children }) {
  const { user } = useAuth();
  const userId = user?._id?.toString();
  const role = user?.role?.toLowerCase();
  const isAllowed = ['admin', 'member'].includes(role);
  const isAdmin = role === 'admin';
  const activeUserIdRef = useRef(userId);
  activeUserIdRef.current = userId;
  const [notifications, setNotificationsState] = useState(() => (
    userId ? (userDataCache.get(userId) || createUserCache()).notifications : []
  ));
  const [supportUnreadCount, setSupportUnreadCount] = useState(() => (
    userId ? (userDataCache.get(userId) || createUserCache()).supportUnreadCount : null
  ));
  const [isLoadingNotifications, setIsLoadingNotifications] = useState(Boolean(isAllowed));
  const [notificationsError, setNotificationsError] = useState(false);

  const updateNotifications = useCallback((updater) => {
    setNotificationsState(current => {
      const next = typeof updater === 'function' ? updater(current) : updater;
      if (activeUserIdRef.current) {
        const cache = userDataCache.get(activeUserIdRef.current) || createUserCache();
        userDataCache.set(activeUserIdRef.current, { ...cache, notifications: next });
      }
      return next;
    });
  }, []);

  const updateSupportCount = useCallback((updater) => {
    setSupportUnreadCount(current => {
      const next = typeof updater === 'function' ? updater(current) : updater;
      if (activeUserIdRef.current) {
        const cache = userDataCache.get(activeUserIdRef.current) || createUserCache();
        userDataCache.set(activeUserIdRef.current, { ...cache, supportUnreadCount: next });
      }
      return next;
    });
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (!userId || !isAllowed) return;
    setNotificationsError(false);
    const hasNotifications = (userDataCache.get(userId)?.notifications || []).length > 0;
    if (!hasNotifications) setIsLoadingNotifications(true);
    try {
      let request = notificationsRequests.get(userId);
      if (!request) {
        request = api.get('/notifications').then(response => response.data);
        notificationsRequests.set(userId, request);
      }
      const data = await request;
      const next = Array.isArray(data) ? data : [];
      const cache = userDataCache.get(userId) || createUserCache();
      userDataCache.set(userId, { ...cache, notifications: next });
      if (activeUserIdRef.current === userId) setNotificationsState(next);
    } catch (error) {
      setNotificationsError(true);
      console.error('Failed to fetch notifications', error);
    } finally {
      notificationsRequests.delete(userId);
      setIsLoadingNotifications(false);
    }
  }, [isAllowed, userId]);

  const fetchSupportUnreadCount = useCallback(async () => {
    if (!userId || !isAdmin) return;
    try {
      let request = supportCountRequests.get(userId);
      if (!request) {
        request = api.get('/support', { params: { page: 1, limit: 1 } }).then(response => response.data.unreadCount);
        supportCountRequests.set(userId, request);
      }
      const count = await request;
      if (activeUserIdRef.current === userId && Number.isFinite(count)) updateSupportCount(count);
    } catch (error) {
      console.error('Failed to fetch unread support count', error);
    } finally {
      supportCountRequests.delete(userId);
    }
  }, [isAdmin, updateSupportCount, userId]);

  useEffect(() => {
    const cache = userId ? (userDataCache.get(userId) || createUserCache()) : createUserCache();
    if (userId && !userDataCache.has(userId)) userDataCache.set(userId, cache);
    setNotificationsState(cache.notifications);
    setSupportUnreadCount(cache.supportUnreadCount);
    setIsLoadingNotifications(Boolean(isAllowed && cache.notifications.length === 0));
    setNotificationsError(false);
  }, [userId, isAllowed]);

  useEffect(() => {
    if (!userId) return undefined;
    const userInfo = localStorage.getItem('userInfo');
    if (!userInfo || !JSON.parse(userInfo || '{}').token) return undefined;

    socket.connect();
    if (isAllowed) void fetchNotifications();
    if (isAdmin) void fetchSupportUnreadCount();

    const handleNotification = notification => {
      updateNotifications(current => [notification, ...current.filter(item => item._id !== notification._id)]);
    };
    const handleProfilePhotoUpdated = ({ userId: updatedId, name, profilePhotoUrl }) => {
      if (!updatedId) return;
      const senderId = updatedId.toString();
      updateNotifications(current => current.map(notification => (
        notification.sender?._id?.toString() === senderId
          ? { ...notification, sender: { ...notification.sender, name: name || notification.sender.name, profilePhotoUrl: profilePhotoUrl || '' } }
          : notification
      )));
    };
    const handleSupportUpdate = () => {
      if (isAdmin) void fetchSupportUnreadCount();
    };

    if (isAllowed) {
      socket.on(`notification_${userId}`, handleNotification);
      socket.on('profilePhotoUpdated', handleProfilePhotoUpdated);
    }
    if (isAdmin) {
      socket.on('newContactMessage', handleSupportUpdate);
      window.addEventListener('supportInboxUpdated', handleSupportUpdate);
    }
    return () => {
      socket.off(`notification_${userId}`, handleNotification);
      socket.off('profilePhotoUpdated', handleProfilePhotoUpdated);
      socket.off('newContactMessage', handleSupportUpdate);
      window.removeEventListener('supportInboxUpdated', handleSupportUpdate);
      socket.disconnect();
    };
  }, [userId, isAllowed, isAdmin, fetchNotifications, fetchSupportUnreadCount, updateNotifications]);

  const value = useMemo(() => ({
    notifications,
    setNotifications: updateNotifications,
    refreshNotifications: fetchNotifications,
    notificationsLoading: isLoadingNotifications,
    notificationsError,
    unreadSupportCount: supportUnreadCount,
    refreshSupportUnreadCount: fetchSupportUnreadCount
  }), [notifications, updateNotifications, fetchNotifications, isLoadingNotifications, notificationsError, supportUnreadCount, fetchSupportUnreadCount]);

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData() {
  const context = useContext(AppDataContext);
  if (!context) throw new Error('useAppData must be used within AppDataProvider');
  return context;
}
