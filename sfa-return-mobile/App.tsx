import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import {
  Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold,
} from '@expo-google-fonts/inter';
import { AppNavigator } from './src/navigation/AppNavigator';
import { ApiError } from './src/utils/api';
import { AuthProvider } from './src/context/AuthContext';
import { OfflineProvider } from './src/hooks/useOffline';
import { GeofenceGate } from './src/services/GeofenceGate';
import { ThemeProvider } from './src/hooks/useTheme';
import './src/styles/globals.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      // Network/5xx failures retry with backoff (a dropped USB link or a
      // backend restart should heal itself); 4xx are real errors, no retry.
      // Network errors are already retried inside the API layer (GET x3),
      // so React Query must not multiply them further.
      retry: (failureCount, error) => {
        const status = error instanceof ApiError ? error.status : -1;
        if (status === 0) return false;
        if (status >= 500) return failureCount < 2;
        return false;
      },
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
      refetchOnWindowFocus: false,
    },
  },
});

export default function App() {
  // Inter is the single global font: every typography variant and input
  // style references one of these families.
  // Never block render on fonts: a slow or failed font load used to leave the
  // root as `null` (black screen on cold start). The app renders immediately
  // and swaps to Inter the moment it arrives.
  const [fontsLoaded] = useFonts({
    Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold,
  });
  void fontsLoaded;

  return (
    <QueryClientProvider client={queryClient}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <StatusBar style="dark" />
          <ThemeProvider>
            <AuthProvider>
              <GeofenceGate>
                <OfflineProvider>
                  <AppNavigator />
                </OfflineProvider>
              </GeofenceGate>
            </AuthProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </QueryClientProvider>
  );
}