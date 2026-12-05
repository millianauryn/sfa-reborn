import { Alert, Platform, Linking } from 'react-native';
import { useStore } from '../store';

export interface ApiError {
  code: string;
  message: string;
  status?: number;
  details?: any;
  timestamp: string;
  retryable: boolean;
}

export interface ErrorFeedbackOptions {
  title?: string;
  message: string;
  type: 'error' | 'warning' | 'info' | 'success';
  actions?: Array<{
    label: string;
    onPress: () => void;
    style?: 'default' | 'cancel' | 'destructive';
  }>;
  showRetry?: boolean;
  onRetry?: () => void;
  duration?: number;
}

class ErrorHandler {
  private static instance: ErrorHandler;
  private errorQueue: ApiError[] = [];
  private listeners: Array<(error: ApiError) => void> = [];
  private networkStatus: 'online' | 'offline' | 'slow' = 'online';
  private slowRequestThreshold = 10000; // 10 seconds

  static getInstance(): ErrorHandler {
    if (!ErrorHandler.instance) {
      ErrorHandler.instance = new ErrorHandler();
    }
    return ErrorHandler.instance;
  }

  constructor() {
    this.setupNetworkListener();
  }

  private setupNetworkListener() {
    // In a real app, you'd use @react-native-community/netinfo
    // For now, we'll simulate with fetch timeouts
  }

  setNetworkStatus(status: 'online' | 'offline' | 'slow') {
    this.networkStatus = status;
    if (status === 'slow') {
      this.showFeedback({
        type: 'warning',
        message: 'Koneksi lambat. Mohon tunggu...',
        title: 'Koneksi Lambat',
      });
    }
  }

  getNetworkStatus() {
    return this.networkStatus;
  }

  createError(
    message: string,
    code: string = 'UNKNOWN_ERROR',
    status?: number,
    details?: any
  ): ApiError {
    const retryable = this.isRetryable(status, code);
    return {
      code,
      message,
      status,
      details,
      timestamp: new Date().toISOString(),
      retryable,
    };
  }

  private isRetryable(status?: number, code?: string): boolean {
    if (!status) return true; // Network errors are retryable
    if (status >= 500) return true; // Server errors
    if (status === 408 || status === 429) return true; // Timeout / Rate limit
    if (code === 'NETWORK_ERROR' || code === 'TIMEOUT') return true;
    return false; // 4xx errors (except 408/429) are not retryable
  }

  handleApiError(error: any, context?: string): ApiError {
    let apiError: ApiError;

    if (error?.response) {
      // Server responded with error status
      const { status, data } = error.response;
      apiError = this.createError(
        data?.message || data?.error || this.getDefaultMessage(status),
        data?.code || `HTTP_${status}`,
        status,
        data
      );
    } else if (error?.request) {
      // Network error
      apiError = this.createError(
        'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.',
        'NETWORK_ERROR',
        undefined,
        { originalError: error.message }
      );
    } else if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
      // Timeout
      apiError = this.createError(
        'Permintaan timeout. Server tidak merespons dalam waktu yang wajar.',
        'TIMEOUT',
        408,
        { originalError: error.message }
      );
    } else {
      // Unknown error
      apiError = this.createError(
        error?.message || 'Terjadi kesalahan yang tidak diketahui',
        'UNKNOWN_ERROR',
        undefined,
        { originalError: error }
      );
    }

    // Add context
    if (context) {
      apiError.details = { ...apiError.details, context };
    }

    // Log error
    this.logError(apiError);

    // Add to queue for potential retry
    if (apiError.retryable) {
      this.errorQueue.push(apiError);
    }

    // Notify listeners
    this.notifyListeners(apiError);

    return apiError;
  }

  private getDefaultMessage(status: number): string {
    switch (status) {
      case 400: return 'Data yang dikirim tidak valid';
      case 401: return 'Sesi Anda telah berakhir. Silakan login kembali.';
      case 403: return 'Anda tidak memiliki akses untuk melakukan tindakan ini';
      case 404: return 'Data tidak ditemukan';
      case 409: return 'Data sudah ada atau konflik dengan data lain';
      case 422: return 'Data tidak valid';
      case 429: return 'Terlalu banyak permintaan. Coba lagi nanti.';
      case 500: return 'Terjadi kesalahan pada server. Tim kami telah diberitahu.';
      case 502: return 'Server tidak tersedia. Coba lagi nanti.';
      case 503: return 'Layanan sedang dalam pemeliharaan';
      case 504: return 'Server tidak merespons. Coba lagi nanti.';
      default: return `Terjadi kesalahan (${status})`;
    }
  }

  private logError(error: ApiError) {
    // In production, send to error tracking service (Sentry, etc.)
    console.error('[API Error]', {
      code: error.code,
      message: error.message,
      status: error.status,
      timestamp: error.timestamp,
      retryable: error.retryable,
      details: error.details,
    });
  }

  private notifyListeners(error: ApiError) {
    this.listeners.forEach(listener => {
      try {
        listener(error);
      } catch (e) {
        console.error('Error in error listener:', e);
      }
    });
  }

  onError(listener: (error: ApiError) => void) {
    this.listeners.push(listener);
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index > -1) this.listeners.splice(index, 1);
    };
  }

  async showFeedback(options: ErrorFeedbackOptions) {
    const {
      title = this.getDefaultTitle(options.type),
      message,
      type,
      actions = [],
      showRetry = false,
      onRetry,
      duration = 5000,
    } = options;

    const defaultActions = [
      ...(actions.length > 0 ? actions : [
        { label: 'OK', onPress: () => {}, style: 'default' as const },
      ]),
      ...(showRetry && onRetry ? [{
        label: 'Coba Lagi',
        onPress: onRetry,
        style: 'default' as const,
      }] : []),
    ];

    if (Platform.OS === 'web') {
      // Web fallback - use alert
      const actionLabels = defaultActions.map(a => a.label).join(', ');
      alert(`${title}\n\n${message}\n\n${actionLabels}`);
      if (showRetry && onRetry && defaultActions.some(a => a.label === 'Coba Lagi')) {
        onRetry();
      }
      return;
    }

    // React Native Alert
    Alert.alert(title, message, defaultActions, { cancelable: !showRetry });
  }

  private getDefaultTitle(type: string): string {
    switch (type) {
      case 'error': return 'Kesalahan';
      case 'warning': return 'Peringatan';
      case 'info': return 'Informasi';
      case 'success': return 'Berhasil';
      default: return 'Pemberitahuan';
    }
  }

  // Slow request detection wrapper
  async withTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number = this.slowRequestThreshold,
    timeoutMessage: string = 'Permintaan memakan waktu terlalu lama'
  ): Promise<T> {
    let timeoutId: NodeJS.Timeout;
    let slowWarningShown = false;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        if (!slowWarningShown) {
          slowWarningShown = true;
          this.showFeedback({
            type: 'warning',
            message: timeoutMessage,
            title: 'Permintaan Lambat',
            showRetry: false,
          });
        }
        // Don't reject immediately, let the request continue
        // Just show warning
      }, timeoutMs);
    });

    try {
      const result = await Promise.race([promise, timeoutPromise]);
      clearTimeout(timeoutId!);
      return result;
    } catch (error) {
      clearTimeout(timeoutId!);
      throw error;
    }
  }

  // Retry with exponential backoff
  async retryWithBackoff<T>(
    fn: () => Promise<T>,
    maxRetries: number = 3,
    baseDelay: number = 1000,
    onRetry?: (attempt: number, error: Error) => void
  ): Promise<T> {
    let lastError: Error;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error as Error;

        if (attempt === maxRetries) {
          throw error;
        }

        // Check if error is retryable
        const apiError = this.handleApiError(error);
        if (!apiError.retryable) {
          throw error;
        }

        const delay = baseDelay * Math.pow(2, attempt); // Exponential backoff
        
        if (onRetry) {
          onRetry(attempt + 1, error);
        }

        // Show feedback
        this.showFeedback({
          type: 'warning',
          message: `Percobaan ${attempt + 1} gagal. Mencoba lagi dalam ${Math.round(delay / 1000)} detik...`,
          title: 'Mencoba Lagi',
        });

        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    throw lastError!;
  }

  // Get queued errors for retry
  getQueuedErrors(): ApiError[] {
    return [...this.errorQueue];
  }

  clearQueuedErrors() {
    this.errorQueue = [];
  }

  // Retry all queued errors
  async retryQueuedErrors(
    onRetry: (error: ApiError) => Promise<boolean>,
    onProgress?: (completed: number, total: number) => void
  ): Promise<{ success: number; failed: number }> {
    const errors = [...this.errorQueue];
    let success = 0;
    let failed = 0;

    for (let i = 0; i < errors.length; i++) {
      const error = errors[i];
      try {
        const success_ = await onRetry(error);
        if (success_) {
          success++;
          // Remove from queue
          this.errorQueue = this.errorQueue.filter(e => e !== error);
        } else {
          failed++;
        }
      } catch {
        failed++;
      }
      onProgress?.(i + 1, errors.length);
    }

    return { success, failed };
  }
}

export const errorHandler = ErrorHandler.getInstance();

// React hook for error handling
export function useErrorHandler() {
  const errorHandler = ErrorHandler.getInstance();

  return {
    handleError: (error: any, context?: string) => errorHandler.handleApiError(error, context),
    showFeedback: (options: ErrorFeedbackOptions) => errorHandler.showFeedback(options),
    withTimeout: <T>(promise: Promise<T>, timeoutMs?: number, message?: string) =>
      errorHandler.withTimeout(promise, timeoutMs),
    retryWithBackoff: <T>(
      fn: () => Promise<T>,
      maxRetries?: number,
      baseDelay?: number,
      onRetry?: (attempt: number, error: Error) => void
    ) => errorHandler.retryWithBackoff(fn, maxRetries, 1000, onRetry),
    showFeedback: errorHandler.showFeedback.bind(errorHandler),
    networkStatus: errorHandler.getNetworkStatus(),
  };
}

// React hook for API calls with error handling
export function useApiCall<T>() {
  const { handleError, showFeedback, withTimeout, retryWithBackoff } = useErrorHandler();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const execute = async (
    fn: () => Promise<T>,
    options: {
      loadingMessage?: string;
      errorMessage?: string;
      retryable?: boolean;
      onSuccess?: (data: T) => void;
      onError?: (error: ApiError) => void;
    } = {}
  ): Promise<T | null> => {
    setLoading(true);
    setError(null);

    try {
      // Wrap with timeout
      const result = await withTimeout(fn(), 15000, 'Permintaan memakan waktu terlalu lama');
      
      if (options.onSuccess) {
        options.onSuccess(result);
      }
      
      if (options.loadingMessage) {
        showFeedback({
          type: 'success',
          message: options.loadingMessage,
        });
      }
      
      return result;
    } catch (error) {
      const apiError = handleError(error);
      setError(apiError);

      showFeedback({
        type: 'error',
        title: 'Gagal',
        message: apiError.message,
        showRetry: apiError.retryable,
        onRetry: apiError.retryable ? async () => {
          // Could implement retry logic here
        } : undefined,
      });

      if (options.onError) {
        options.onError(apiError);
      }

      return null;
    } finally {
      setLoading(false);
    }
  };

  const executeWithRetry = async (
    fn: () => Promise<T>,
    options: {
      maxRetries?: number;
      baseDelay?: number;
      onRetry?: (attempt: number, error: Error) => void;
      onSuccess?: (data: T) => void;
      onError?: (error: ApiError) => void;
    } = {}
  ): Promise<T | null> => {
    setLoading(true);
    setError(null);

    try {
      const result = await retryWithBackoff(fn, 3, 1000, options.onRetry);
      
      if (options.onSuccess) {
        options.onSuccess(result);
      }
      
      showFeedback({
        type: 'success',
        message: 'Berhasil',
      });
      
      return result;
    } catch (error) {
      const apiError = handleError(error);
      setError(apiError);

      showFeedback({
        type: 'error',
        title: 'Gagal',
        message: apiError.message,
      });

      if (options.onError) {
        options.onError(apiError);
      }

      return null;
    } finally {
      setLoading(false);
    }
  };

  return { loading, error, execute, executeWithRetry };
}

// Need to import useState
import { useState } from 'react';

// Network status hook
export function useNetworkStatus() {
  const [status, setStatus] = useState<'online' | 'offline' | 'slow'>('online');
  const errorHandler = ErrorHandler.getInstance();

  useEffect(() => {
    const unsubscribe = errorHandler.onError((error) => {
      if (error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT') {
        setStatus('offline');
      } else if (error.status && error.status >= 500) {
        setStatus('slow');
      }
    });

    // Periodic connectivity check
    const interval = setInterval(async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        await fetch('https://www.google.com', { 
          method: 'HEAD', 
          signal: controller.signal,
          cache: 'no-cache'
        });
        clearTimeout(timeoutId);
        setStatus('online');
      } catch {
        setStatus('offline');
      }
    }, 30000);

    return () => {
      clearInterval(interval);
      // unsubscribe would be needed here
    };
  }, []);

  return status;
}

export default errorHandler;