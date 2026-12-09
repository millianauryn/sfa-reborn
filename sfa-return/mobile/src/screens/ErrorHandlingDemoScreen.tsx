import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  Alert,
} from 'react-native';
import {
  FeedbackModal,
  ToastContainer,
  NetworkStatusIndicator,
  LoadingIndicator,
  RetryButton,
} from '../components';
import { errorHandler, useErrorHandler, useApiCall, useNetworkStatus } from '../services/errorHandling';
import { api } from '../services/api';

const ErrorHandlingDemoScreen: React.FC = () => {
  const [feedbackVisible, setFeedbackVisible] = useState(false);
  const [feedbackOptions, setFeedbackOptions] = useState<{
    type: 'error' | 'warning' | 'info' | 'success';
    title?: string;
    message: string;
    showRetry?: boolean;
    onRetry?: () => void;
  }>({
    type: 'error',
    message: 'Terjadi kesalahan',
  });

  const networkStatus = useNetworkStatus();
  const { handleError, showFeedback, withTimeout, retryWithBackoff } = useErrorHandler();

  const showFeedback = (type: 'error' | 'warning' | 'info' | 'success') => {
    const messages = {
      error: 'Gagal menyimpan data. Server tidak merespons.',
      warning: 'Koneksi lambat. Data akan disinkronkan saat koneksi pulih.',
      info: 'Data berhasil disinkronkan.',
      success: 'Order berhasil dikirim!',
    };

    setFeedbackOptions({
      type,
      title: type === 'error' ? 'Kesalahan' : type === 'warning' ? 'Peringatan' : type === 'success' ? 'Berhasil' : 'Informasi',
      message: messages[type],
      showRetry: type === 'error',
      onRetry: () => {
        Alert.alert('Retry', 'Mencoba lagi...');
      },
    });
    setFeedbackVisible(true);
  };

  const handleApiError = useCallback(async () => {
    try {
      // Simulate API error
      throw new Error('Network Error');
    } catch (error) {
      const apiError = handleError(error, 'Demo API call');
      showFeedback({
        type: 'error',
        title: 'Kesalahan',
        message: apiError.message,
        showRetry: apiError.retryable,
        onRetry: () => Alert.alert('Retry', 'Mencoba lagi...'),
      });
    }
  }, [handleError]);

  const handleSlowRequest = useCallback(async () => {
    try {
      // Simulate slow request
      await new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Timeout')), 5000)
      );
    } catch (error) {
      handleError(error, 'Slow request demo');
    }
  }, [handleError]);

  const handleRetryWithBackoff = useCallback(async () => {
    let attempts = 0;
    try {
      await retryWithBackoff(
        async () => {
          attempts++;
          if (attempts < 3) {
            throw new Error(`Attempt ${attempts} failed`);
          }
          return 'Success!';
        },
        3,
        1000,
        (attempt, error) => {
          console.log(`Retry attempt ${attempt}:`, error.message);
        }
      );
      
      showFeedback({
        type: 'success',
        message: 'Berhasil setelah retry!',
      });
    } catch (error) {
      handleError(error, 'Retry demo');
    }
  }, [handleError, retryWithBackoff]);

  const handleNetworkError = useCallback(async () => {
    // Simulate network error by trying to fetch invalid URL
    try {
      await fetch('https://invalid-domain-that-does-not-exist-12345.com');
    } catch (error) {
      handleError(error, 'Network error demo');
    }
  }, [handleError]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Error Handling Demo</Text>
        <NetworkStatusIndicator showText size="medium" />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Feedback Modal</Text>
          <Text style={styles.sectionDesc}>
            Modal feedback dengan berbagai tipe dan aksi
          </Text>
          
          <View style={styles.buttonRow}>
            <TouchableOpacity style={[styles.demoButton, styles.errorButton]} onPress={() => showFeedback('error')}>
              <Text style={styles.buttonText}>Error Modal</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.demoButton, styles.warningButton]} onPress={() => showFeedback('warning')}>
              <Text style={styles.buttonText}>Warning Modal</Text>
            </TouchableOpacity>
          </View>
          
          <View style={styles.buttonRow}>
            <TouchableOpacity style={[styles.demoButton, styles.infoButton]} onPress={() => showFeedback('info')}>
              <Text style={styles.buttonText}>Info Modal</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.demoButton, styles.successButton]} onPress={() => showFeedback('success')}>
              <Text style={styles.buttonText}>Success Modal</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Toast Notifications</Text>
          <Text style={styles.sectionDesc}>
            Notifikasi non-blocking yang muncul di bagian bawah
          </Text>
          
          <View style={styles.buttonRow}>
            <TouchableOpacity style={styles.demoButton} onPress={() => 
              errorHandler.showFeedback({
                type: 'error',
                message: 'Toast error: Gagal menyimpan data',
                duration: 3000,
              })
            }>
              <Text style={styles.buttonText}>Toast Error</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.demoButton, styles.warningButton]} onPress={() => 
              errorHandler.showFeedback({
                type: 'warning',
                message: 'Toast warning: Koneksi lambat',
                duration: 4000,
              })
            }>
              <Text style={styles.buttonText}>Toast Warning</Text>
            </TouchableOpacity>
          </View>
          
          <View style={styles.buttonRow}>
            <TouchableOpacity style={[styles.demoButton, styles.infoButton]} onPress={() => 
              errorHandler.showFeedback({
                type: 'info',
                message: 'Toast info: Data disinkronkan',
                duration: 3000,
              })
            }>
              <Text style={styles.buttonText}>Toast Info</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.demoButton, styles.successButton]} onPress={() => 
              errorHandler.showFeedback({
                type: 'success',
                message: 'Toast success: Berhasil disimpan!',
                duration: 3000,
              })
            }>
              <Text style={styles.buttonText}>Toast Success</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>API Error Handling</Text>
          <Text style={styles.sectionDesc}>
            Penanganan error API dengan retry otomatis
          </Text>
          
          <TouchableOpacity style={styles.demoButton} onPress={handleApiError}>
            <Text style={styles.buttonText}>Simulasi API Error (Network Error)</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={[styles.demoButton, styles.warningButton]} onPress={handleSlowRequest}>
            <Text style={styles.buttonText}>Simulasi Slow Request (Timeout)</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={[styles.demoButton, styles.infoButton]} onPress={handleNetworkError}>
            <Text style={styles.buttonText}>Simulasi Network Error</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={[styles.demoButton, styles.successButton]} onPress={handleRetryWithBackoff}>
            <Text style={styles.buttonText}>Retry dengan Exponential Backoff</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Retry Button Component</Text>
          <Text style={styles.sectionDesc}>
            Tombol retry dengan exponential backoff dan max retries
          </Text>
          
          <RetryButton
            onRetry={async () => {
              await new Promise((_, reject) => 
                setTimeout(() => reject(new Error('Simulated failure')), 1000)
              );
            }}
            error={{ code: 'NETWORK_ERROR', message: 'Koneksi terputus', retryable: true, timestamp: new Date().toISOString() }}
            maxRetries={3}
            showRetryCount
            showErrorDetails
            loadingText="Mencoba lagi..."
            onRetryStart={() => console.log('Retry started')}
            onRetrySuccess={() => console.log('Retry succeeded')}
            onRetryError={(error) => console.log('Retry failed:', error)}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Loading Indicators</Text>
          <Text style={styles.sectionDesc}>
            Berbagai tipe loading indicator
          </Text>
          
          <View style={styles.loadingRow}>
            <View style={styles.loadingItem}>
              <LoadingIndicator
                visible={true}
                message="Memuat data..."
                type="spinner"
              />
              <Text style={styles.loadingLabel}>Spinner</Text>
            </View>
            <View style={styles.loadingItem}>
              <LoadingIndicator
                visible={true}
                message="Menyinkronkan..."
                type="dots"
              />
              <Text style={styles.loadingLabel}>Dots</Text>
            </View>
            <View style={styles.loadingItem}>
              <LoadingIndicator
                visible={true}
                message="Mengunggah..."
                type="bars"
              />
              <Text style={styles.loadingLabel}>Bars</Text>
            </View>
            <View style={styles.loadingItem}>
              <LoadingIndicator
                visible={true}
                message="Memproses..."
                type="pulse"
              />
              <Text style={styles.loadingLabel}>Pulse</Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Network Status</Text>
          <Text style={styles.sectionDesc}>
            Indikator status koneksi real-time
          </Text>
          
          <View style={styles.statusContainer}>
            <NetworkStatusIndicator showText size="large" />
            <Text style={styles.statusText}>
              Status: {networkStatus === 'online' ? '🟢 Online' : 
                networkStatus === 'offline' ? '🔴 Offline' : '🟡 Lambat'}
            </Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Custom Error Feedback</Text>
          <Text style={styles.sectionDesc}>
            Feedback dengan custom actions
          </Text>
          
          <TouchableOpacity 
            style={[styles.demoButton, styles.errorButton]} 
            onPress={() => {
              showFeedback({
                type: 'error',
                title: 'Sinkronisasi Gagal',
                message: 'Gagal menyinkronkan 3 order. Server tidak merespons.',
                showRetry: true,
                onRetry: () => Alert.alert('Retry', 'Menyinkronkan ulang...'),
              });
              setFeedbackVisible(true);
            }}
          >
            <Text style={styles.buttonText}>Error dengan Custom Retry</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <FeedbackModal
        visible={feedbackVisible}
        onClose={() => setFeedbackVisible(false)}
        options={feedbackOptions}
      />

      <ToastContainer />
      <LoadingIndicator visible={false} />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#333',
  },
  scrollContent: {
    padding: 16,
  },
  section: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#333',
    marginBottom: 4,
  },
  sectionDesc: {
    fontSize: 13,
    color: '#666',
    marginBottom: 12,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 8,
  },
  demoButton: {
    flex: 1,
    minWidth: '45%',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
    backgroundColor: '#007aff',
  },
  errorButton: {
    backgroundColor: '#ff3b30',
  },
  warningButton: {
    backgroundColor: '#ff9500',
  },
  infoButton: {
    backgroundColor: '#007aff',
  },
  successButton: {
    backgroundColor: '#34c759',
  },
  buttonText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 13,
  },
  loadingRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
    gap: 16,
  },
  loadingItem: {
    alignItems: 'center',
    flex: 1,
    minWidth: 80,
  },
  loadingLabel: {
    marginTop: 8,
    fontSize: 11,
    color: '#666',
    textAlign: 'center',
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
  },
  statusText: {
    fontSize: 14,
    fontWeight: '600',
  },
});

export default ErrorHandlingDemoScreen;