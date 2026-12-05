import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuthStore, type User } from '../stores';
import { api } from '../utils/api';

interface LoginResponse { user: User }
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

  useEffect(() => {
    const initAuth = async () => {
      if (isAuthenticated && token) {
        try {
          await refreshUser();
        } catch {
          storeLogout();
        }
      }
      setLoading(false);
    };
    initAuth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, token]);

  const refreshUser = async () => {
    try {
      const response = await api.get<MeResponse>('/auth/me');
      if (response.user) {
        updateUser(response.user);
      }
    } catch (error) {
      storeLogout();
      throw error;
    }
  };

  const login = async (username: string, password: string) => {
    const response = await api.post<LoginResponse>('/auth/login', { username, password });
    if (response.user) {
      storeLogin(response.user, '');
    }
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      storeLogout();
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