// API client for SFA Return — typed fetch wrapper (cookie + Bearer token auth)
import type { User } from '../stores';

// Android emulator reaches the host machine via 10.0.2.2.
// Backend dev port: 3003 (sfa-backend, PORT env).
// Release builds must get their API origin from EXPO_PUBLIC_API_URL at build
// time (e.g. EXPO_PUBLIC_API_URL=https://api.example.com/api eas build ...).
// Dev can target a physical device: EXPO_PUBLIC_API_URL=http://localhost:3003/api
// with `adb reverse tcp:3003 tcp:3003` (emulator default stays 10.0.2.2).
const API_BASE_URL = __DEV__
  ? (process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:3003/api')
  : (process.env.EXPO_PUBLIC_API_URL ?? '');
if (!__DEV__ && !API_BASE_URL) {
  throw new Error('EXPO_PUBLIC_API_URL is required in release builds');
}

// Bearer token set by AuthContext on login/restore — more reliable than
// cookie jars in React Native, and the backend accepts either.
let authToken: string | null = null;
export function setAuthToken(token: string | null): void {
  authToken = token;
}
export function getAuthToken(): string | null {
  return authToken;
}

export interface LoginResponse {
  user: User;
  token: string;
}

class ApiError extends Error {
  code: string;
  status: number;
  constructor(message: string, code: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function request<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE_URL}${endpoint}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;

  const response = await fetch(url, { ...options, headers, credentials: 'include' });
  if (!response.ok) {
    let code = 'REQUEST_FAILED';
    let message = `HTTP ${response.status}`;
    try {
      const body = await response.json();
      code = body?.error?.code || code;
      message = body?.error?.message || message;
    } catch { /* non-JSON error body */ }
    throw new ApiError(message, code, response.status);
  }
  return response.json() as Promise<T>;
}

export const api = {
  get: <T = any>(endpoint: string): Promise<T> => request<T>(endpoint, { method: 'GET' }),
  // multipart upload: no Content-Type header, the runtime sets the boundary
  postForm: async <T = any>(endpoint: string, form: FormData): Promise<T> => {
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      method: 'POST', body: form, headers, credentials: 'include',
    });
    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      try {
        const body = await response.json();
        message = body?.error?.message || message;
      } catch { /* non-JSON error body */ }
      throw new ApiError(message, 'UPLOAD_FAILED', response.status);
    }
    return response.json() as Promise<T>;
  },
  post: <T = any>(endpoint: string, data?: unknown): Promise<T> =>
    request<T>(endpoint, { method: 'POST', body: data !== undefined ? JSON.stringify(data) : undefined }),
  patch: <T = any>(endpoint: string, data?: unknown): Promise<T> =>
    request<T>(endpoint, { method: 'PATCH', body: data !== undefined ? JSON.stringify(data) : undefined }),
  put: <T = any>(endpoint: string, data?: unknown): Promise<T> =>
    request<T>(endpoint, { method: 'PUT', body: data !== undefined ? JSON.stringify(data) : undefined }),
  delete: <T = any>(endpoint: string): Promise<T> => request<T>(endpoint, { method: 'DELETE' }),
};

export default api;
