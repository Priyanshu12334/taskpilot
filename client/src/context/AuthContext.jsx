import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import api from '../services/api';

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const initialLoadCompleteRef = useRef(false);
  const refreshPromiseRef = useRef(null);

  const refreshProfile = useCallback(async () => {
    const storedUser = localStorage.getItem('userInfo');
    if (!storedUser) return null;

    let parsed;
    try {
      parsed = JSON.parse(storedUser);
    } catch {
      localStorage.removeItem('userInfo');
      return null;
    }

    if (!parsed?.token) return null;
    if (refreshPromiseRef.current?.token === parsed.token) {
      return refreshPromiseRef.current.promise;
    }

    const request = (async () => {
      try {
        console.log('[AuthContext] 🔄 Syncing profile with backend...');
        const res = await api.get('/auth/profile');
        const latestStoredUser = localStorage.getItem('userInfo');
        if (!latestStoredUser) return null;

        const latestParsed = JSON.parse(latestStoredUser);
        if (latestParsed?.token !== parsed.token) return null;

        const refreshed = { ...latestParsed, ...res.data };
        localStorage.setItem('userInfo', JSON.stringify(refreshed));
        setUser(current => {
          const currentKeys = Object.keys(current || {});
          const refreshedKeys = Object.keys(refreshed);
          const isUnchanged = currentKeys.length === refreshedKeys.length
            && refreshedKeys.every(key => Object.is(current?.[key], refreshed[key]));
          return isUnchanged ? current : refreshed;
        });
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
          setUser(null);
          localStorage.removeItem('userInfo');
          return null;
        }
        console.warn('[AuthContext] Background refresh failed:', err.message);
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
    let isMounted = true;

    const initializeAuth = async () => {
      const storedUser = localStorage.getItem('userInfo');
      if (!storedUser) {
        initialLoadCompleteRef.current = true;
        setIsInitialLoading(false);
        return;
      }

      try {
        const parsed = JSON.parse(storedUser);
        if (parsed && parsed.token) {
          setUser(parsed);
          console.log('[AuthContext] 👤 User restored from localStorage:', parsed.name);
          await refreshProfile();
        } else {
          localStorage.removeItem('userInfo');
        }
      } catch {
        localStorage.removeItem('userInfo');
      } finally {
        initialLoadCompleteRef.current = true;
        if (isMounted) setIsInitialLoading(false);
      }
    };

    initializeAuth();
    return () => {
      isMounted = false;
    };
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

  const login = async (email, password) => {
    try {
      const response = await api.post('/auth/login', { email, password });
      setUser(response.data);
      localStorage.setItem('userInfo', JSON.stringify(response.data));
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || 'Login failed',
      };
    }
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem('userInfo');
  };

  const updateUserData = (newData) => {
    // Preserve token explicitly but overwrite variables like name/email seamlessly
    const updatedUser = { ...user, ...newData };
    setUser(updatedUser);
    localStorage.setItem('userInfo', JSON.stringify(updatedUser));
  };

  return (
    <AuthContext.Provider value={{ user, setUser, login, logout, isInitialLoading, updateUserData, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
};
