import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { signOut } from 'firebase/auth';
import toast from 'react-hot-toast';
import api, { clearApiCache } from '../services/api';
import { auth, isFirebaseClientConfigured } from '../config/firebase';
import { releaseSyncLock } from '../utils/offlineQueue';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('messmate_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [token, setToken] = useState(() => localStorage.getItem('messmate_token'));
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('messmate_token')));
  const skipNextProfileFetchRef = useRef(false);

  const logout = useCallback(() => {
    toast.dismiss();
    clearApiCache();
    skipNextProfileFetchRef.current = false;
    setToken(null);
    setUser(null);
    setLoading(false);
    localStorage.removeItem('messmate_token');
    localStorage.removeItem('messmate_user');
    localStorage.removeItem('messmate_cached_customer_qr');
    releaseSyncLock();
    if (isFirebaseClientConfigured && auth) {
      signOut(auth).catch((err) => {
        console.warn('[Firebase Auth] Defensive signOut error:', err?.message || err);
      });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const checkAuth = async () => {
      if (!token) {
        setLoading(false);
        return;
      }
      if (skipNextProfileFetchRef.current) {
        skipNextProfileFetchRef.current = false;
        setLoading(false);
        return;
      }
      try {
        const res = await api.get('/auth/me');
        if (!cancelled && res?.data?.user) {
          setUser(res.data.user);
          localStorage.setItem('messmate_user', JSON.stringify(res.data.user));
        }
      } catch (err) {
        console.error('Session validation error:', err);
        if (!cancelled && err?.status === 401) {
          logout();
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    checkAuth();
    return () => {
      cancelled = true;
    };
  }, [token, logout]);

  const login = useCallback((authToken, userData) => {
    toast.dismiss();
    clearApiCache();
    skipNextProfileFetchRef.current = true;
    setToken(authToken);
    setUser(userData);
    setLoading(false);
    localStorage.setItem('messmate_token', authToken);
    localStorage.setItem('messmate_user', JSON.stringify(userData));
  }, []);

  useEffect(() => {
    const handlePasswordChangeRequired = () => {
      setUser((prev) => {
        if (!prev) return prev;
        const updated = {
          ...prev,
          mustChangePassword: true,
          customer: prev.customer ? { ...prev.customer, mustChangePassword: true } : null,
        };
        localStorage.setItem('messmate_user', JSON.stringify(updated));
        return updated;
      });
    };
    window.addEventListener('messmate:password-change-required', handlePasswordChangeRequired);
    return () => window.removeEventListener('messmate:password-change-required', handlePasswordChangeRequired);
  }, []);

  const updateUser = (updatedData) => {
    setUser(prev => {
      const merged = { ...prev, ...updatedData };
      localStorage.setItem('messmate_user', JSON.stringify(merged));
      return merged;
    });
  };

  const isAdmin = user && ['SUPER_ADMIN', 'ADMIN'].includes(user.role);
  const isStaff = user && (user.role === 'STAFF' || isAdmin);
  const isCustomer = user && user.role === 'CUSTOMER';

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        logout,
        updateUser,
        isAdmin,
        isStaff,
        isCustomer,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
