import { Stack } from 'expo-router';
import { NavigationContainer } from '@react-navigation/native';
import { useStore } from '../store';
import { LoginScreen } from '../screens/LoginScreen';
import { DashboardScreen } from '../screens/DashboardScreen';
import { InputOrderScreen } from '../screens/InputOrderScreen';
import { VisitNoOrderScreen } from '../screens/VisitNoOrderScreen';
import { ErrorHandlingDemoScreen } from '../screens/ErrorHandlingDemoScreen';

export default function Layout() {
  const { isAuthenticated } = useStore();

  return (
    <NavigationContainer>
      <Stack screenOptions={{ headerShown: false }}>
        {isAuthenticated ? (
          <>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="input-order" component={InputOrderScreen} options={{ title: 'Input Order' }} />
            <Stack.Screen name="visit-no-order" component={VisitNoOrderScreen} options={{ title: 'Kunjungan Tanpa Order' }} />
            <Stack.Screen name="error-demo" component={ErrorHandlingDemoScreen} options={{ title: 'Error Handling Demo' }} />
          </>
        ) : (
          <Stack.Screen name="login" component={LoginScreen} />
        )}
      </Stack>
    </NavigationContainer>
  );
}