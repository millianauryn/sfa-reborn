import axios, { AxiosInstance, AxiosError, InternalAxiosRequestConfig } from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { errorHandler, ApiError } from './errorHandling';
// Lazy-circular with sync.ts: both modules only use each other inside
// method bodies at runtime, which is safe under ESM.
import { collections } from '../db';
import { Q } from '@nozbe/watermelondb';
import { syncService } from './sync';

const API_BASE_URL = __DEV__ 
  ? 'http://10.0.2.2:3000/api'  // Android emulator localhost
  : 'https://your-production-api.com/api';

interface RequestConfig {
  showLoading?: boolean;
  loadingMessage?: string;
  showError?: boolean;
  errorMessage?: string;
  retryable?: boolean;
  timeoutMs?: number;
}

interface UploadProgress {
  loaded: number;
  total: number;
  percentage: number;
}

type ProgressCallback = (progress: UploadProgress) => void;

class ApiService {
  private client: AxiosInstance;
  private token: string | null = null;
  private requestCount = 0;

  constructor() {
    this.client = axios.create({
      baseURL: API_BASE_URL,
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    this.setupInterceptors();
  }

  private setupInterceptors() {
    // Request interceptor - add auth token and track requests
    this.client.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
      const token = await this.getToken();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }

      // Track request for loading state
      this.requestCount++;
      config.metadata = { startTime: Date.now() };

      return config;
    });

    // Response interceptor - handle errors and track response time
    this.client.interceptors.response.use(
      (response) => {
        this.requestCount = Math.max(0, this.requestCount - 1);
        
        // Log response time
        const duration = Date.now() - (response.config.metadata?.startTime || Date.now());
        if (duration > 5000) {
          console.warn(`Slow response: ${response.config.url} took ${duration}ms`);
        }

        return response;
      },
      async (error: AxiosError) => {
        this.requestCount = Math.max(0, this.requestCount - 1);

        // Handle specific error cases
        if (error.response?.status === 401) {
          await this.clearToken();
          // Could trigger logout here via event emitter
        }

        // Network errors get handled by error handler
        return Promise.reject(error);
      }
    );
  }

  async setToken(token: string) {
    this.token = token;
    await AsyncStorage.setItem('auth_token', token);
  }

  async getToken(): Promise<string | null> {
    if (this.token) return this.token;
    this.token = await AsyncStorage.getItem('auth_token');
    return this.token;
  }

  async clearToken() {
    this.token = null;
    await AsyncStorage.removeItem('auth_token');
  }

  // Generic request with error handling and feedback
  private async request<T>(
    requestFn: () => Promise<T>,
    config: RequestConfig = {}
  ): Promise<T> {
    const {
      showLoading = false,
      loadingMessage,
      showError = true,
      errorMessage,
      retryable = true,
      timeoutMs = 30000,
    } = config;

    const startTime = Date.now();

    try {
      const result = await errorHandler.withTimeout(
        requestFn(),
        timeoutMs,
        'Permintaan memakan waktu terlalu lama. Server mungkin sibuk atau koneksi lambat.'
      );

      const duration = Date.now() - startTime;
      
      // Log slow requests
      if (duration > 3000) {
        console.warn(`Slow request completed in ${duration}ms`);
      }

      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      
      // Handle error with our error handler
      const apiError = errorHandler.handleApiError(error, `Request to ${error.config?.url || 'unknown'}`);
      
      // Add timing info
      apiError.details = {
        ...apiError.details,
        duration,
        url: error.config?.url,
        method: error.config?.method,
      };

      // Show error feedback if enabled
      if (showError) {
        errorHandler.showFeedback({
          type: 'error',
          title: 'Gagal',
          message: errorMessage || apiError.message,
          showRetry: apiError.retryable && retryable,
          onRetry: retryable ? () => {
            // Could implement retry logic here
            console.log('Retry requested for:', apiError.code);
          } : undefined,
        });
      }

      throw apiError;
    }
  }

  // Auth
  async login(email: string, password: string) {
    return this.request(
      async () => {
        const response = await this.client.post('/sales/login', { email, password });
        await this.setToken(response.data.token);
        return response.data;
      },
      {
        loadingMessage: 'Masuk...',
        errorMessage: 'Gagal masuk. Periksa email dan password Anda.',
        timeoutMs: 15000,
      });
  }

  async logout() {
    await this.clearToken();
  }

  // Offline data
  async getOfflineData() {
    return this.request(
      async () => {
        const response = await this.client.get('/sales/offline-data');
        return response.data;
      },
      {
        loadingMessage: 'Mengunduh data offline...',
        errorMessage: 'Gagal mengunduh data offline. Coba lagi nanti.',
        timeoutMs: 60000, // Longer timeout for initial sync
      });
  }

  // Sync orders
  async syncOrders(orders: any[]) {
    return this.request(
      async () => {
        const response = await this.client.post('/sales/orders/sync-batch', { orders });
        return response.data;
      },
      {
        loadingMessage: 'Menyinkronkan order...',
        errorMessage: 'Gagal menyinkronkan order. Data tersimpan offline.',
        timeoutMs: 30000,
      });
  }

  // Sync visits
  async syncVisits(visits: any[]) {
    return this.request(
      async () => {
        const response = await this.client.post('/sales/visits/sync-batch', { visits });
        return response.data;
      },
      {
        loadingMessage: 'Menyinkronkan kunjungan...',
        errorMessage: 'Gagal menyinkronkan kunjungan. Data tersimpan offline.',
        timeoutMs: 30000,
      });
  }

  // Upload photo with progress
  async uploadPhoto(uri: string, onProgress?: ProgressCallback): Promise<string> {
    const formData = new FormData();
    formData.append('file', {
      uri,
      type: 'image/jpeg',
      name: `photo_${Date.now()}.jpg`,
    } as any);

    return this.request(
      async () => {
        const response = await this.client.post('/sales/uploads/photo', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
          onUploadProgress: (progressEvent) => {
            if (onProgress && progressEvent.total) {
              const percentage = Math.round((progressEvent.loaded * 100) / progressEvent.total);
              onProgress({
                loaded: progressEvent.loaded,
                total: progressEvent.total,
                percentage,
              });
            }
          },
        });
        return response.data;
      },
      {
        loadingMessage: 'Mengunggah foto...',
        errorMessage: 'Gagal mengunggah foto. Coba lagi.',
        timeoutMs: 60000, // Longer timeout for uploads
      }
    );
  }

  // Get outlet detail
  async getOutlet(id: number) {
    return this.request(
      async () => {
        const response = await this.client.get(`/sales/outlets/${id}`);
        return response.data;
      },
      {
        errorMessage: 'Gagal memuat detail outlet.',
      });
  }

  // Get product detail
  async getProduct(id: number) {
    return this.request(
      async () => {
        const response = await this.client.get(`/sales/products/${id}`);
        return response.data;
      },
      {
        errorMessage: 'Gagal memuat detail produk.',
      });
  }

  // Sync all pending data with retry — delegates to the shared SyncService
  // (single sync path; the same service the screens call directly).
  async syncAll(onProgress?: (type: string, completed: number, total: number) => void): Promise<{
    ordersSynced: number;
    visitsSynced: number;
    photosSynced: number;
    errors: ApiError[];
  }> {
    const errors: ApiError[] = [];

    const pending = async () => ({
      orders: (await collections.orders.query(Q.where('synced', false)).fetch()).length,
      visits: (await collections.visits.query(Q.where('synced', false)).fetch()).length,
      photos: (await collections.photos.query(Q.where('synced', false)).fetch()).length,
    });

    try {
      const before = await pending();
      if (onProgress) {
        const total = before.orders + before.visits + before.photos;
        onProgress('all', 0, total);
      }

      await syncService.syncAll();

      const after = await pending();
      const result = {
        ordersSynced: Math.max(0, before.orders - after.orders),
        visitsSynced: Math.max(0, before.visits - after.visits),
        photosSynced: Math.max(0, before.photos - after.photos),
        errors,
      };
      if (onProgress) {
        const total = before.orders + before.visits + before.photos;
        const completed = result.ordersSynced + result.visitsSynced + result.photosSynced;
        onProgress('all', completed, total);
      }
      return result;
    } catch (error) {
      const apiError = errorHandler.handleApiError(error, 'syncAll');
      errors.push(apiError);
      throw apiError;
    }
  }

  // Check if API is reachable
  async healthCheck(): Promise<boolean> {
    try {
      const response = await this.client.get('/health', { timeout: 5000 });
      return response.status === 200;
    } catch {
      return false;
    }
  }

  // Generic GET returning response.data (used by tab screens)
  async get(url: string, config?: { params?: Record<string, string> }) {
    return this.request(
      async () => {
        const response = await this.client.get(url, { params: config?.params });
        return response.data;
      },
      { showError: true });
  }

  // Export download; returns file content + encoding for expo-file-system
  async exportGet(url: string, params: Record<string, string>, format: 'csv' | 'excel'): Promise<{ data: string; encoding: 'utf8' | 'base64'; ext: string }> {
    const response = await this.client.get(url, {
      params,
      responseType: format === 'csv' ? 'text' : 'arraybuffer',
      timeout: 60000,
    });
    if (format === 'csv') {
      return { data: response.data as string, encoding: 'utf8', ext: 'csv' };
    }
    const bytes = new Uint8Array(response.data as ArrayBuffer);
    return { data: bytesToBase64(bytes), encoding: 'base64', ext: 'xlsx' };
  }
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    out += B64_CHARS[b0 >> 2];
    out += B64_CHARS[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)];
    out += i + 1 < bytes.length ? B64_CHARS[((b1 ?? 0 & 15) << 2) | ((b2 ?? 0) >> 6)] : '=';
    out += i + 2 < bytes.length ? B64_CHARS[(b2 ?? 0) & 63] : '=';
  }
  return out;
}

export const api = new ApiService();

// Export types
export type { RequestConfig, UploadProgress, ProgressCallback };
export { ApiError };