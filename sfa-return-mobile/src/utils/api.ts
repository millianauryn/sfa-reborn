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

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(message: string, code: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export const NETWORK_ERROR_MESSAGE =
  'Tidak dapat terhubung ke server. Periksa koneksi USB/internet, aplikasi akan mencoba lagi otomatis.';

export function isNetworkError(error: unknown): boolean {
  if (error instanceof ApiError) return error.status === 0;
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /network request failed|fetch failed|connectexception|failed to connect|network error|aborted|timeout/i.test(msg);
}

const ATTEMPT_TIMEOUT_MS = 15_000;
const GET_RETRY_DELAYS_MS = [800, 2000, 4500];

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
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

  const method = (options.method ?? 'GET').toUpperCase();
  // Idempotent verbs retry with backoff so a dropped USB link or a backend
  // restart heals itself instead of surfacing raw ConnectException text.
  const delays = method === 'GET' ? GET_RETRY_DELAYS_MS
    : method === 'DELETE' || method === 'PUT' ? [1000]
    : [];
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      const response = await fetchWithTimeout(url, { ...options, headers, credentials: 'include' });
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
    } catch (e) {
      if (e instanceof ApiError) throw e;
      lastError = e;
      if (attempt < delays.length) {
        await new Promise((r) => setTimeout(r, delays[attempt]));
        continue;
      }
    }
  }
  if (isNetworkError(lastError)) {
    throw new ApiError(NETWORK_ERROR_MESSAGE, 'NETWORK_ERROR', 0);
  }
  throw lastError;
}

export const api = {
  get: <T = any>(endpoint: string): Promise<T> => request<T>(endpoint, { method: 'GET' }),
  // multipart upload: no Content-Type header, the runtime sets the boundary
  postForm: async <T = any>(endpoint: string, form: FormData): Promise<T> => {
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    let response: Response;
    try {
      response = await fetchWithTimeout(`${API_BASE_URL}${endpoint}`, {
        method: 'POST', body: form, headers, credentials: 'include',
      });
    } catch (e) {
      if (isNetworkError(e)) throw new ApiError(NETWORK_ERROR_MESSAGE, 'NETWORK_ERROR', 0);
      throw e;
    }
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
