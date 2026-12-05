import React from 'react';
import { Stack } from 'expo-router';
import { useStore } from '../store';
import { LoginScreen } from '../screens/LoginScreen';
import { ErrorHandlingDemoScreen } from '../screens/ErrorHandlingDemoScreen';

export const AppNavigator: React.FC = () => {
  const { isAuthenticated } = useStore();

  return (
    <Stack screenOptions={{ headerShown: false }}>
      {isAuthenticated ? (
        <Stack.Screen name="(tabs)" />
      ) : (
        <Stack.Screen name="login" component={LoginScreen} />
      )}
      <Stack.Screen 
        name="input-order" 
        component={require('../screens/InputOrderScreen').default} 
        options={{ title: 'Input Order' }}
      />
      <Stack.Screen 
        name="visit-no-order" 
        component={require('../screens/VisitNoOrderScreen').default} 
        options={{ title: 'Kunjungan Tanpa Order' }}
      />
      <Stack.Screen 
        name="error-demo" 
        component={ErrorHandlingDemoScreen} 
        options={{ title: 'Error Handling Demo' }}
      />
    </Stack>
  );
}