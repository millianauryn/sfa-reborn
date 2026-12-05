// API client for SFA Return — typed fetch wrapper (cookie-auth, no token header)
const API_BASE_URL = __DEV__
  ? 'http://10.0.2.2:3002/api' // Android emulator -> host localhost
  : 'https://api.yourdomain.com/api';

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
  const config: RequestInit = {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    credentials: 'include',
  };
  const response = await fetch(url, config);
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
  post: <T = any>(endpoint: string, data?: unknown): Promise<T> =>
    request<T>(endpoint, { method: 'POST', body: data !== undefined ? JSON.stringify(data) : undefined }),
  patch: <T = any>(endpoint: string, data?: unknown): Promise<T> =>
    request<T>(endpoint, { method: 'PATCH', body: data !== undefined ? JSON.stringify(data) : undefined }),
  delete: <T = any>(endpoint: string): Promise<T> => request<T>(endpoint, { method: 'DELETE' }),
};

export default api;