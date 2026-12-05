import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { errorHandler, ApiError } from '../services/errorHandling';

interface RetryButtonProps {
  onRetry: () => Promise<void> | void;
  error?: ApiError | null;
  disabled?: boolean;
  style?: any;
  textStyle?: any;
  loadingText?: string;
  retryText?: string;
  showErrorDetails?: boolean;
  variant?: 'primary' | 'secondary' | 'outline' | 'destructive';
  size?: 'small' | 'medium' | 'large';
  fullWidth?: boolean;
  showRetryCount?: boolean;
  maxRetries?: number;
  onRetryStart?: () => void;
  onRetrySuccess?: () => void;
  onRetryError?: (error: Error) => void;
}

const RetryButton: React.FC<RetryButtonProps> = ({
  onRetry,
  error,
  disabled = false,
  style,
  textStyle,
  loadingText = 'Mencoba lagi...',
  retryText = 'Coba Lagi',
  showErrorDetails = false,
  variant = 'primary',
  size = 'medium',
  fullWidth = false,
  showRetryCount = false,
  maxRetries = 3,
  onRetryStart,
  onRetrySuccess,
  onRetryError,
} = {}) => {
  const [loading, setLoading] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [lastError, setLastError] = useState<Error | null>(null);

  const handlePress = async () => {
    if (disabled || loading) return;

    if (retryCount >= maxRetries) {
      return;
    }

    setLoading(true);
    setRetryCount(prev => prev + 1);
    setLastError(null);
    onRetryStart?.();

    try {
      await onRetry();
      setRetryCount(0);
      onRetrySuccess?.();
    } catch (error: any) {
      setLastError(error);
      onRetryError?.(error);
    } finally {
      setLoading(false);
    }
  };

  const isDisabled = disabled || loading || retryCount >= maxRetries;

  const getVariantStyles = () => {
    switch (variant) {
      case 'secondary':
        return {
          backgroundColor: '#f0f0f0',
          borderColor: '#ddd',
          textColor: '#333',
          loadingColor: '#999',
        };
      case 'outline':
        return {
          backgroundColor: 'transparent',
          borderColor: '#007aff',
          textColor: '#007aff',
          loadingColor: '#007aff',
        };
      case 'destructive':
        return {
          backgroundColor: '#ff3b30',
          borderColor: '#ff3b30',
          textColor: '#fff',
          loadingColor: '#fff',
        };
      default:
        return {
          backgroundColor: '#007aff',
          borderColor: '#007aff',
          textColor: '#fff',
          loadingColor: '#fff',
        };
    }
  };

  const { backgroundColor, borderColor, textColor, loadingColor } = getVariantStyles();

  const getSizeStyles = () => {
    switch (size) {
      case 'small':
        return {
          paddingHorizontal: 12,
          paddingVertical: 6,
          fontSize: 12,
          borderRadius: 6,
          borderWidth: 1,
        };
      case 'large':
        return {
          paddingHorizontal: 24,
          paddingVertical: 14,
          fontSize: 16,
          borderRadius: 10,
          borderWidth: 1.5,
        };
      default:
        return {
          paddingHorizontal: 16,
          paddingVertical: 10,
          fontSize: 14,
          borderRadius: 8,
          borderWidth: 1,
        };
    }
  };

  const sizeStyles = getSizeStyles();

  if (isDisabled && !loading) {
    return null; // Or render disabled state
  }

  return (
    <TouchableOpacity
      style={[
        styles.button,
        {
          backgroundColor: loading ? loadingColor : backgroundColor,
          borderColor: loading ? loadingColor : borderColor,
          ...sizeStyles,
          ...style,
          opacity: isDisabled ? 0.6 : 1,
        },
      ]}
      onPress={handlePress}
      disabled={isDisabled}
      activeOpacity={0.8}
    >
      {loading ? (
        <>
          <ActivityIndicator
            size="small"
            color={loadingColor}
            style={styles.spinner}
          />
          <Text style={[styles.text, { color: loadingColor }, textStyle]}>
            {loadingText}
          </Text>
        </>
      ) : (
        <>
          <Text style={[styles.text, { color: textColor }, textStyle]}>
            {retryText}
          </Text>
          {showRetryCount && retryCount > 0 && (
            <Text style={styles.retryCount}>
              ({retryCount}/{maxRetries})
            </Text>
          )}
        </>
      )}
      {showErrorDetails && lastError && (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>
            {lastError.message || 'Unknown error'}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    borderWidth: 1,
  },
  text: {
    fontWeight: '600',
  },
  spinner: {
    marginRight: 8,
  },
  retryCount: {
    marginLeft: 6,
    fontSize: 11,
    fontWeight: '500',
    opacity: 0.8,
  },
  errorContainer: {
    marginTop: 8,
    padding: 8,
    backgroundColor: '#fff0f0',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#ff3b30',
  },
  errorText: {
    fontSize: 11,
    color: '#c00',
    fontFamily: 'monospace',
  },
});

export default RetryButton;