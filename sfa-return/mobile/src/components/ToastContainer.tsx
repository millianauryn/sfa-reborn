import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { errorHandler, ErrorFeedbackOptions } from '../services/errorHandling';

interface ToastItem {
  id: string;
  options: ErrorFeedbackOptions;
  timestamp: number;
}

interface ToastContainerProps {
  maxToasts?: number;
  position?: 'top' | 'bottom';
}

const ToastContainer: React.FC<ToastContainerProps> = ({
  maxToasts = 3,
  position = 'bottom',
}) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const listenerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    listenerRef.current = errorHandler.onError((error) => {
      // Auto-show toast for errors
      addToast({
        type: 'error',
        title: 'Kesalahan',
        message: error.message,
        showRetry: error.retryable,
        onRetry: () => {
          // Could implement retry logic
        },
      });
    });

    return () => {
      listenerRef.current = null;
    };
  }, []);

  const addToast = (options: ErrorFeedbackOptions) => {
    const id = `${Date.now()}-${Math.random()}`;
    const newToast: ToastItem = {
      id,
      options,
      timestamp: Date.now(),
    };

    setToasts(prev => {
      const updated = [newToast, ...prev].slice(0, maxToasts);
      return updated;
    });

    // Auto-dismiss after duration
    const duration = options.duration || 4000;
    setTimeout(() => {
      removeToast(id);
    }, duration);
  };

  const removeToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  const dismissAll = () => {
    setToasts([]);
  };

  const renderToast = (toast: ToastItem) => {
    const { options } = toast;
    const type = options.type || 'info';

    const getColors = (type: string) => {
      switch (type) {
        case 'error':
          return {
            bg: '#fff0f0',
            border: '#ff3b30',
            iconColor: '#ff3b30',
            textColor: '#c00',
            icon: '✕',
          };
        case 'warning':
          return {
            bg: '#fff8e1',
            border: '#ff9500',
            iconColor: '#ff9500',
            textColor: '#cc7700',
            icon: '⚠',
          };
        case 'success':
          return {
            bg: '#f0fff4',
            border: '#34c759',
            iconColor: '#34c759',
            textColor: '#1a8000',
            icon: '✓',
          };
        case 'info':
        default:
          return {
            bg: '#e8f0fe',
            border: '#007aff',
            iconColor: '#007aff',
            textColor: '#0056cc',
            icon: 'ℹ',
          };
      }
    };

    const colors = getColors(type);

    return (
      <Animated.View
        key={toast.id}
        style={[
          styles.toast,
          { borderLeftColor: colors.border },
          { transform: [{ translateY: toast.anim?.translateY || 0 }] },
        ]}
      >
        <View style={[styles.toastContent, { borderLeftColor: colors.border }]}>
          <View style={styles.iconContainer}>
            <Text style={{ fontSize: 18, color: colors.iconColor }}>
              {colors.icon}
            </Text>
          </View>
          <View style={styles.textContainer}>
            {options.title && (
              <Text style={[styles.title, { color: colors.textColor }]}>
                {options.title}
              </Text>
            )}
            <Text style={[styles.message, { color: '#333' }]}>
              {options.message}
            </Text>
          </View>
          {options.showRetry && options.onRetry && (
            <TouchableOpacity
              onPress={options.onRetry}
              style={styles.retryButton}
            >
              <Text style={styles.retryText}>Coba Lagi</Text>
            </TouchableOpacity>
          )}
        </View>
      </Animated.View>
    );
  };

  // Animation for toasts entering/leaving
  useEffect(() => {
    // Could add entrance/exit animations here
  }, [toasts]);

  if (toasts.length === 0) return null;

  return (
    <View
      style={[
        styles.container,
        position === 'top' ? styles.top : styles.bottom,
      ]}
      pointerEvents="box-none"
    >
      {toasts.map(renderToast)}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    pointerEvents: 'box-none',
  },
  top: {
    top: 60,
  },
  bottom: {
    bottom: 100,
  },
  toast: {
    marginBottom: 10,
    borderRadius: 12,
    borderLeftWidth: 4,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 6,
  },
  toastContent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 16,
    backgroundColor: '#fff',
    borderRadius: 12,
  },
  iconContainer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  textContainer: {
    flex: 1,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  message: {
    fontSize: 13,
    lineHeight: 20,
    color: '#333',
  },
  retryButton: {
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#ff9500',
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  retryText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
});

export default ToastContainer;