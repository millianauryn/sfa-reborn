// SFA Return Web: API client (cookie auth via Vite proxy)
async function request<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(endpoint, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
    credentials: 'include',
  });
  if (!res.ok) {
    let code = 'REQUEST_FAILED';
    let message = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      code = body?.error?.code || code;
      message = body?.error?.message || message;
    } catch { /* non-JSON */ }
    throw new Error(message);
  }
  return res.json();
}

export const api = {
  get: <T = any>(ep: string) => request<T>(ep, { method: 'GET' }),
  post: <T = any>(ep: string, data?: unknown) =>
    request<T>(ep, { method: 'POST', body: data !== undefined ? JSON.stringify(data) : undefined }),
  patch: <T = any>(ep: string, data?: unknown) =>
    request<T>(ep, { method: 'PATCH', body: data !== undefined ? JSON.stringify(data) : undefined }),
  put: <T = any>(ep: string, data?: unknown) =>
    request<T>(ep, { method: 'PUT', body: data !== undefined ? JSON.stringify(data) : undefined }),
  delete: <T = any>(ep: string, data?: unknown) =>
    request<T>(ep, { method: 'DELETE', body: data !== undefined ? JSON.stringify(data) : undefined }),
};

export default api;