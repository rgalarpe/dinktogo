import type { AuthUser, MeResponse, NotificationItem } from '@shared/types/api';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { apiFetch } from '@/lib/api-client';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  wakingDb: boolean;
  wakingAttempt: number;
  unreadCount: number;
  setUser: (user: AuthUser | null) => void;
  refreshUser: () => Promise<void>;
  refreshUnreadCount: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [wakingDb, setWakingDb] = useState(false);
  const [wakingAttempt, setWakingAttempt] = useState(1);
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnreadCount = useCallback(async () => {
    try {
      const data = await apiFetch<{ items: NotificationItem[] }>('/api/notifications');
      const count = (data.items ?? []).filter((item) => !item.readAt).length;
      setUnreadCount(count);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const controller = new AbortController();
    try {
      setWakingDb(false);
      const data = await apiFetch<MeResponse>('/api/me', {
        method: 'GET',
        signal: controller.signal,
        onWakingDb: (attempt) => {
          setWakingDb(true);
          setWakingAttempt(attempt);
        },
      });
      setUser(data.user);
      if (!data.user) {
        setUnreadCount(0);
      }
    } catch {
      setUser(null);
      setUnreadCount(0);
    } finally {
      setWakingDb(false);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      return;
    }

    void refreshUnreadCount();

    const onFocus = () => {
      void refreshUnreadCount();
    };
    window.addEventListener('focus', onFocus);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshUnreadCount();
      }
    }, 30_000);

    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(intervalId);
    };
  }, [user, refreshUnreadCount]);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
      setUnreadCount(0);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      wakingDb,
      wakingAttempt,
      unreadCount,
      setUser,
      refreshUser,
      refreshUnreadCount,
      logout,
    }),
    [user, loading, wakingDb, wakingAttempt, unreadCount, refreshUser, refreshUnreadCount, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
