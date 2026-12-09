import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuthStore, type User } from '../stores';
import { api, setAuthToken, getAuthToken, type LoginResponse } from '../utils/api';

const AUTH_STORAGE_KEY = 'sfa_auth_session';

interface MeResponse { user: User }

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const {
    user,
    token,
    isAuthenticated,
    login: storeLogin,
    logout: storeLogout,
    updateUser,
  } = useAuthStore();
  const [loading, setLoading] = useState(true);

  // Restore the persisted session on boot, then revalidate with the backend.
  useEffect(() => {
    const restore = async () => {
      try {
        const raw = await AsyncStorage.getItem(AUTH_STORAGE_KEY);
        if (raw) {
          const stored = JSON.parse(raw) as { user: User; token: string };
          if (stored.token && stored.user) {
            setAuthToken(stored.token);
            storeLogin(stored.user, stored.token);
            try {
              const me = await api.get<MeResponse>('/auth/me');
              if (me.user) updateUser(me.user);
            } catch {
              // Token expired/revoked — drop the local session.
              await AsyncStorage.removeItem(AUTH_STORAGE_KEY);
              setAuthToken(null);
              storeLogout();
            }
          }
        }
      } catch {
        // Corrupt storage — treat as signed out.
      } finally {
        setLoading(false);
      }
    };
    restore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = async (username: string, password: string) => {
    const response = await api.post<LoginResponse>('/auth/login', { username, password });
    if (!response.user || !response.token) {
      throw new Error('Login gagal: respons server tidak valid');
    }
    setAuthToken(response.token);
    storeLogin(response.user, response.token);
    await AsyncStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ user: response.user, token: response.token }),
    );
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Best-effort server-side invalidation; always sign out locally.
    } finally {
      setAuthToken(null);
      storeLogout();
      await AsyncStorage.removeItem(AUTH_STORAGE_KEY);
    }
  };

  const refreshUser = async () => {
    if (!getAuthToken()) return;
    try {
      const response = await api.get<MeResponse>('/auth/me');
      if (response.user) updateUser(response.user);
    } catch (error) {
      storeLogout();
      setAuthToken(null);
      await AsyncStorage.removeItem(AUTH_STORAGE_KEY);
      throw error;
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
