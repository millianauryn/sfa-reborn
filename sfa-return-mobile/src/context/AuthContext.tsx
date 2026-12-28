import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { useAuthStore, type User } from '../stores';
import { api, setAuthToken, getAuthToken, type LoginResponse } from '../utils/api';
import { getDeviceId } from '../services/offlineQueue';
import { registerPushToken, unregisterPushToken } from '../services/pushNotifications';
import {
  clearSession,
  restoreSession,
  saveSession,
  type KVStorage,
} from '../services/secureToken';

// expo-secure-store adapter: the auth token lives here, never in AsyncStorage.
const secureStore: KVStorage = {
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
  removeItem: (key) => SecureStore.deleteItemAsync(key),
};

interface MeResponse { user: User }

// The mobile app is the salesman surface only. Admins and supervisors use
// the web dashboard, so other roles are rejected at login and on restore.
const MOBILE_ROLES = ['sales'];
function assertMobileRole(user: User): void {
  if (!MOBILE_ROLES.includes(user.role)) {
    throw new Error('Aplikasi mobile hanya untuk Sales. Gunakan web SFA untuk admin dan supervisor.');
  }
}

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
        const restored = await restoreSession(secureStore, AsyncStorage);
        if (restored && !MOBILE_ROLES.includes(restored.user.role)) {
          // Admin session on the phone: sign out and send them to the web.
          await clearSession(secureStore, AsyncStorage);
          setAuthToken(null);
          storeLogout();
        } else if (restored) {
          setAuthToken(restored.token);
          storeLogin(restored.user, restored.token);
          void registerPushToken();
          try {
            const me = await api.get<MeResponse>('/auth/me');
            if (me.user) updateUser(me.user);
          } catch {
            // Token expired/revoked — drop the local session.
            await clearSession(secureStore, AsyncStorage);
            setAuthToken(null);
            storeLogout();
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
    // The device marker is part of the login: a sales account can be locked
    // to exactly one phone by the admin.
    const deviceId = await getDeviceId();
    const response = await api.post<LoginResponse>('/auth/login', { username, password, deviceId });
    if (!response.user || !response.token) {
      throw new Error('Login gagal: respons server tidak valid');
    }
    assertMobileRole(response.user);
    setAuthToken(response.token);
    storeLogin(response.user, response.token);
    await saveSession(secureStore, AsyncStorage, response.user, response.token);
    void registerPushToken();
  };

  const logout = async () => {
    await unregisterPushToken();
    try {
      await api.post('/auth/logout');
    } catch {
      // Best-effort server-side invalidation; always sign out locally.
    } finally {
      setAuthToken(null);
      storeLogout();
      await clearSession(secureStore, AsyncStorage);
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
      await clearSession(secureStore, AsyncStorage);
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
