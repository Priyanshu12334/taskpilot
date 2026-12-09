import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import api, { isColdStartError } from '../services/api';
import { socket } from '../socket';
import { ensureDemoDataFresh } from '../utils/demoSession';
import { useQueryClient } from '@tanstack/react-query';

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

const readCachedUser = () => {
  if (typeof window === 'undefined') return null;
  ensureDemoDataFresh();
  const storedUser = localStorage.getItem('userInfo');
  if (!storedUser) return null;

  try {
    const parsed = JSON.parse(storedUser);
    if (parsed && parsed.token && (parsed._id || parsed.id)) {
      return parsed;
    }
  } catch {
    // Ignore malformed session data and clear it below.
  }

  localStorage.removeItem('userInfo');
  return null;
};

export const AuthProvider = ({ children }) => {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(() => readCachedUser());
  const [isAuthConfirmed, setIsAuthConfirmed] = useState(false);
  const isAuthenticated = Boolean(user?.token);
  const isInitialLoading = false;
  const initialLoadCompleteRef = useRef(false);
  const refreshPromiseRef = useRef(null);
  const coldStartRetryTimerRef = useRef(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (coldStartRetryTimerRef.current) {
        clearTimeout(coldStartRetryTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!user?.isDemo) return undefined;
    const handleDemoSandboxReset = () => {
      const refreshed = JSON.parse(localStorage.getItem('userInfo') || 'null');
      if (refreshed?.isDemo) setUser(refreshed);
      queryClient.clear();
    };
    window.addEventListener('demoSandboxReset', handleDemoSandboxReset);
    const checkDemoReset = () => {
      let deadline;
      try { deadline = JSON.parse(localStorage.getItem('taskpilotDemoData') || '{}').demoResetDeadline; } catch { deadline = null; }
      if (deadline && Date.now() > deadline) {
        ensureDemoDataFresh();
      }
    };
    const timer = window.setInterval(checkDemoReset, 30000);
    window.addEventListener('focus', checkDemoReset);
    checkDemoReset();
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', checkDemoReset);
      window.removeEventListener('demoSandboxReset', handleDemoSandboxReset);
    };
  }, [queryClient, user?._id, user?.isDemo]);

  const refreshProfile = useCallback(async () => {
    const storedUser = localStorage.getItem('userInfo');
    if (!storedUser) return null;

    let parsed;
    try {
      parsed = JSON.parse(storedUser);
    } catch {
      localStorage.removeItem('userInfo');
      if (isMountedRef.current) {
        setUser(null);
        setIsAuthConfirmed(false);
      }
      return null;
    }

    if (!parsed?.token) return null;
    if (refreshPromiseRef.current?.token === parsed.token) {
      return refreshPromiseRef.current.promise;
    }

    const request = (async () => {
      try {
        console.log('[AuthContext] 🔄 Syncing profile with backend...');
        const res = await api.get('/auth/me');
        const latestStoredUser = localStorage.getItem('userInfo');
        if (!latestStoredUser) return null;

        const latestParsed = JSON.parse(latestStoredUser);
        if (latestParsed?.token !== parsed.token) return null;

        const refreshed = { ...latestParsed, ...res.data };
        localStorage.setItem('userInfo', JSON.stringify(refreshed));
        if (isMountedRef.current) {
          setIsAuthConfirmed(true);
          setUser(current => {
            const currentKeys = Object.keys(current || {});
            const refreshedKeys = Object.keys(refreshed);
            const isUnchanged = currentKeys.length === refreshedKeys.length
              && refreshedKeys.every(key => Object.is(current?.[key], refreshed[key]));
            return isUnchanged ? current : refreshed;
          });
        }
        return refreshed;
      } catch (err) {
        const currentStoredUser = localStorage.getItem('userInfo');
        let currentToken;
        try {
          currentToken = JSON.parse(currentStoredUser || '{}')?.token;
        } catch {
          currentToken = null;
        }

        if (currentToken !== parsed.token) return null;
        if (err.response?.status === 401 || err.response?.data?.errorCode === 'ACCOUNT_BLOCKED') {
          console.warn('[AuthContext] 🔒 401/Blocked on profile refresh. Logging out...');
          if (isMountedRef.current) {
            setUser(null);
            setIsAuthConfirmed(false);
          }
          localStorage.removeItem('userInfo');
          return null;
        }
        console.warn('[AuthContext] Background refresh failed:', err.message);
        if (isColdStartError(err) && isMountedRef.current && !coldStartRetryTimerRef.current) {
          coldStartRetryTimerRef.current = setTimeout(() => {
            coldStartRetryTimerRef.current = null;
            if (isMountedRef.current) refreshProfile();
          }, 5000);
        }
        return null;
      }
    })();

    refreshPromiseRef.current = { token: parsed.token, promise: request };
    try {
      return await request;
    } finally {
      if (refreshPromiseRef.current?.promise === request) {
        refreshPromiseRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    initialLoadCompleteRef.current = true;
    const cachedUser = readCachedUser();
    if (!cachedUser) return;

    console.log('[AuthContext] 👤 User restored from localStorage:', cachedUser.name);
    refreshProfile();
  }, [refreshProfile]);

  useEffect(() => {
    const refreshOnFocus = () => {
      if (!initialLoadCompleteRef.current || document.visibilityState !== 'visible') return;
      refreshProfile();
    };

    window.addEventListener('focus', refreshOnFocus);
    document.addEventListener('visibilitychange', refreshOnFocus);
    return () => {
      window.removeEventListener('focus', refreshOnFocus);
      document.removeEventListener('visibilitychange', refreshOnFocus);
    };
  }, [refreshProfile]);

  const login = async (email, password, signal) => {
    try {
      const response = await api.post('/auth/login', { email, password }, { signal });
      setUser(response.data);
      setIsAuthConfirmed(true);
      localStorage.setItem('userInfo', JSON.stringify(response.data));
      if (socket.connected) socket.disconnect();
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || 'Login failed',
      };
    }
  };

  const startDemoSession = useCallback((demoUser) => {
    localStorage.setItem('userInfo', JSON.stringify(demoUser));
    setUser(demoUser);
    setIsAuthConfirmed(true);
    let attempts = 0;
    const syncDemo = async () => {
      if (!isMountedRef.current) return;
      try {
        const response = await api.post('/auth/demo', { role: demoUser.role }, { skipRetry: true, demoBackend: true, timeout: 15000 });
        const realUser = { ...response.data, isDemo: true };
        const current = JSON.parse(localStorage.getItem('userInfo') || '{}');
        if (current.token !== 'demo-local-token') return;
        localStorage.setItem('userInfo', JSON.stringify(realUser));
        setUser(realUser);
        setIsAuthConfirmed(true);
      } catch {
        attempts += 1;
        window.setTimeout(syncDemo, Math.min(30000, 1500 * (2 ** Math.min(attempts, 4))));
      }
    };
    window.setTimeout(syncDemo, 0);
  }, []);

  const logout = () => {
    if (coldStartRetryTimerRef.current) {
      clearTimeout(coldStartRetryTimerRef.current);
      coldStartRetryTimerRef.current = null;
    }
    socket.disconnect();
    setUser(null);
    setIsAuthConfirmed(false);
    localStorage.removeItem('userInfo');
  };

  const updateUserData = (newData) => {
    // Preserve token explicitly but overwrite variables like name/email seamlessly
    const updatedUser = { ...user, ...newData };
    setUser(updatedUser);
    localStorage.setItem('userInfo', JSON.stringify(updatedUser));
  };

  return (
    <AuthContext.Provider value={{ user, setUser, login, startDemoSession, logout, isInitialLoading, isAuthConfirmed, isAuthenticated, updateUserData, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
};
