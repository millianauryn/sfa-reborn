import { useState, useCallback, useRef, useEffect } from 'react';
import { api, ApiError, RequestConfig } from '../services/api';
import { errorHandler, ErrorFeedbackOptions } from '../services/errorHandling';

interface UseApiState<T> {
  data: T | null;
  loading: boolean;
  error: ApiError | null;
}

interface UseApiOptions<T> {
  onSuccess?: (data: T) => void;
  onError?: (error: ApiError) => void;
  showLoading?: boolean;
  loadingMessage?: string;
  showError?: boolean;
  errorMessage?: string;
}

export function useApi<T>() {
  const [state, setState] = useState<UseApiState<T>>({
    data: null,
    loading: false,
    error: null,
  });

  const abortControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const execute = useCallback(async <T>(
    fn: (signal: AbortSignal) => Promise<T>,
    options: {
      showLoading?: boolean;
      loadingMessage?: string;
      showError?: boolean;
      errorMessage?: string;
      onSuccess?: (data: T) => void;
      onError?: (error: ApiError) => void;
    } = {}
  ): Promise<{ data: T | null; error: ApiError | null }> => {
    // Cancel any ongoing request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    abortControllerRef.current = new AbortController();
    const signal = abortControllerRef.current.signal;

    setState(prev => ({ ...prev, loading: true, error: null }));

    try {
      const result = await fn(signal);

      if (!mountedRef.current) {
        return { data: null, error: null };
      }

      setState({ data: result, loading: false, error: null });

      if (options.onSuccess) {
        options.onSuccess(result);
      }

      return { data: result, error: null };
    } catch (error: any) {
      if (error.name === 'AbortError' || error.name === 'CancellationError') {
        return { data: null, error: null };
      }

      const apiError = errorHandler.handleApiError(error);

      if (mountedRef.current) {
        setState(prev => ({ ...prev, loading: false, error: apiError }));
      }

      if (options.onError) {
        options.onError(apiError);
      }

      return { data: null, error: apiError };
    }
  }, []);

  // Convenience methods for common API calls
  const login = useCallback(async (email: string, password: string) => {
    return execute(
      (signal) => api.login(email, password),
      {
        loadingMessage: 'Masuk...',
        errorMessage: 'Gagal masuk. Periksa email dan password Anda.',
      }
    );
  }, []);

  const getOfflineData = useCallback(() => {
    return execute(
      (signal) => api.getOfflineData(),
      {
        loadingMessage: 'Mengunduh data offline...',
        errorMessage: 'Gagal mengunduh data offline. Coba lagi nanti.',
      }
    );
  }, []);

  const syncOrders = useCallback((orders: any[]) => {
    return execute(
      (signal) => api.syncOrders(orders),
      {
        loadingMessage: 'Menyinkronkan order...',
        errorMessage: 'Gagal menyinkronkan order.',
      }
    );
  }, []);

  const syncVisits = useCallback((visits: any[]) => {
    return execute(
      (signal) => api.syncVisits(visits),
      {
        loadingMessage: 'Menyinkronkan kunjungan...',
        errorMessage: 'Gagal menyinkronkan kunjungan.',
      }
    );
  }, []);

  const uploadPhoto = useCallback((uri: string, onProgress?: (progress: { loaded: number; total: number; percentage: number }) => void) => {
    return api.uploadPhoto(uri, onProgress);
  }, []);

  const getOutlet = useCallback((id: number) => {
    return execute(
      (signal) => api.getOutlet(id),
      {
        errorMessage: 'Gagal memuat detail outlet.',
      }
    );
  }, []);

  const getProduct = useCallback((id: number) => {
    return execute(
      (signal) => api.getProduct(id),
      {
        errorMessage: 'Gagal memuat detail produk.',
      }
    );
  }, []);

  const healthCheck = useCallback(async () => {
    return api.healthCheck();
  }, []);

  const clearError = useCallback(() => {
    setState(prev => ({ ...prev, error: null }));
  }, []);

  const retry = useCallback(async (fn: () => Promise<any>) => {
    setState(prev => ({ ...prev, loading: true, error: null }));
    try {
      const result = await fn();
      setState({ data: result, loading: false, error: null });
      return result;
    } catch (error) {
      const apiError = errorHandler.handleApiError(error);
      setState(prev => ({ ...prev, loading: false, error: apiError }));
      throw apiError;
    }
  }, []);

  return {
    // State
    ...state,
    
    // Core execute function
    execute,
    
    // API Methods
    login,
    getOfflineData,
    syncOrders,
    syncVisits,
    uploadPhoto,
    getOutlet,
    getProduct,
    healthCheck,
    
    // Utilities
    clearError,
    retry,
    
    // Feedback
    showFeedback: errorHandler.showFeedback.bind(errorHandler),
  };
}

interface UseApiOptions<T> {
  onSuccess?: (data: T) => void;
  onError?: (error: ApiError) => void;
  showLoading?: boolean;
  loadingMessage?: string;
  showError?: boolean;
  errorMessage?: string;
}

export function useApiCall<T>(fn: () => Promise<T>, options: UseApiOptions<T> = {}) {
  const [state, setState] = useState<UseApiState<T>>({
    data: null,
    loading: false,
    error: null,
  });

  const execute = useCallback(async () => {
    setState(prev => ({ ...prev, loading: true, error: null }));

    try {
      const result = await fn();
      
      if (!mountedRef.current) return { data: result, error: null };
      
      setState({ data: result, loading: false, error: null });
      
      if (options.onSuccess) {
        options.onSuccess(result);
      }
      
      if (options.showLoading && options.loadingMessage) {
        errorHandler.showFeedback({
          type: 'success',
          message: options.loadingMessage,
        });
      }
      
      return { data: result, error: null };
    } catch (error: any) {
      const apiError = errorHandler.handleApiError(error);
      
      if (!mountedRef.current) return { data: null, error: apiError };
      
      setState({ data: null, loading: false, error: apiError });
      
      if (options.showError !== false) {
        errorHandler.showFeedback({
          type: 'error',
          title: 'Gagal',
          message: options.errorMessage || apiError.message,
          showRetry: apiError.retryable,
        });
      }
      
      if (options.onError) {
        options.onError(apiError);
      }
      
      return { data: null, error: apiError };
    }
  }, [fn, options]);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  return { ...state, execute, clearError: () => setState(prev => ({ ...prev, error: null })) };
}

export default useApi;