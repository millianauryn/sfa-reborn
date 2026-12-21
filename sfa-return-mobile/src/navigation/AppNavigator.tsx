import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator } from '@react-navigation/stack';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { useAuthStore } from '../stores';

// Screens
import { LoginScreen } from '../screens/auth/LoginScreen';
import { DashboardScreen } from '../screens/dashboard/DashboardScreen';
import { DocumentsScreen } from '../screens/documents/DocumentsScreen';
import { DocumentDetailScreen } from '../screens/documents/DocumentDetailScreen';
import { SpvDocumentScreen } from '../screens/documents/SpvDocumentScreen';
import { MasterDataScreen } from '../screens/master/MasterDataScreen';
import { OrdersScreen } from '../screens/orders/OrdersScreen';
import { OrderEntryScreen } from '../screens/orders/OrderEntryScreen';
import { SyncScreen } from '../screens/sync/SyncScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { CallPlanScreen } from '../screens/callplan/CallPlanScreen';
import { ActivityProgressScreen } from '../screens/activity/ActivityProgressScreen';
import { RegisterOutletScreen } from '../screens/outlets/RegisterOutletScreen';
import { ArCollectionScreen } from '../screens/ar/ArCollectionScreen';
import { ProductCatalogScreen } from '../screens/catalog/ProductCatalogScreen';
import { ApprovalsScreen } from '../screens/approvals/ApprovalsScreen';
import { ReturnsScreen } from '../screens/returns/ReturnsScreen';
import { OutletStockScreen } from '../screens/stock/OutletStockScreen';
import { StockLocationScreen } from '../screens/stock/StockLocationScreen';
import { InboxScreen } from '../screens/inbox/InboxScreen';

// Icons
import { DashboardIcon, OrdersIcon, SyncIcon } from '../components/Icons';

const Tab = createBottomTabNavigator();
const AuthStack = createStackNavigator();
const MainStack = createStackNavigator();

function AuthNavigator() {
  return (
    <AuthStack.Navigator screenOptions={{ headerShown: false }}>
      <AuthStack.Screen name="Login" component={LoginScreen} />
    </AuthStack.Navigator>
  );
}

function DashboardStack() {
  return (
    <MainStack.Navigator screenOptions={{ headerShown: false }}>
      <MainStack.Screen name="Dashboard" component={DashboardScreen} />
      <MainStack.Screen name="Documents" component={DocumentsScreen} />
      <MainStack.Screen name="DocumentDetail" component={DocumentDetailScreen} />
      <MainStack.Screen name="SpvDocument" component={SpvDocumentScreen} />
      <MainStack.Screen name="CallPlan" component={CallPlanScreen} />
      <MainStack.Screen name="ActivityProgress" component={ActivityProgressScreen} />
      <MainStack.Screen name="OrderEntry" component={OrderEntryScreen} />
      <MainStack.Screen name="MasterData" component={MasterDataScreen} />
      <MainStack.Screen name="RegisterOutlet" component={RegisterOutletScreen} />
      <MainStack.Screen name="ArCollection" component={ArCollectionScreen} />
      <MainStack.Screen name="ProductCatalog" component={ProductCatalogScreen} />
      <MainStack.Screen name="Approvals" component={ApprovalsScreen} />
      <MainStack.Screen name="Returns" component={ReturnsScreen} />
      <MainStack.Screen name="OutletStock" component={OutletStockScreen} />
      <MainStack.Screen name="StockLocation" component={StockLocationScreen} />
      <MainStack.Screen name="Inbox" component={InboxScreen} />
      <MainStack.Screen name="Profile" component={ProfileScreen} />
    </MainStack.Navigator>
  );
}

function OrdersStack() {
  return (
    <MainStack.Navigator screenOptions={{ headerShown: false }}>
      <MainStack.Screen name="Orders" component={OrdersScreen} />
      <MainStack.Screen name="OrderDetail" component={DocumentDetailScreen} />
      <MainStack.Screen name="OrderEntry" component={OrderEntryScreen} />
    </MainStack.Navigator>
  );
}

function MainTabNavigator() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarActiveTintColor: '#111827',
        tabBarInactiveTintColor: '#94A3B8',
        headerShown: false,
        tabBarStyle: {
          backgroundColor: 'rgba(248,250,252,0.95)',
          borderTopWidth: 1,
          borderTopColor: '#E2E8F0',
          borderRadius: 9999,
          position: 'absolute',
          left: 16,
          right: 16,
          bottom: 12,
          height: 64,
          paddingTop: 6,
          paddingBottom: 8,
          paddingHorizontal: 6,
          shadowColor: '#111827',
          shadowOffset: { width: 0, height: -8 },
          shadowOpacity: 0.12,
          shadowRadius: 24,
          elevation: 12,
        },
        tabBarItemStyle: { borderRadius: 9999, minHeight: 44 },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
          letterSpacing: 0.24,
        },
      })}
    >
      <Tab.Screen
        name="Dashboard"
        component={DashboardStack}
        options={{
          tabBarLabel: 'Dashboard',
          tabBarIcon: ({ focused, color }) => (
            <DashboardIcon size={20} color={color} filled={focused} />
          ),
        }}
      />

      <Tab.Screen
        name="Orders"
        component={OrdersStack}
        options={{
          tabBarLabel: 'Orders',
          tabBarIcon: ({ focused, color }) => (
            <OrdersIcon size={20} color={color} filled={focused} />
          ),
        }}
      />
      <Tab.Screen
        name="Sync"
        component={SyncScreen}
        options={{
          tabBarLabel: 'Sync',
          tabBarIcon: ({ focused, color }) => (
            <SyncIcon size={20} color={color} filled={focused} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

export function AppNavigator() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <NavigationContainer>
          {isAuthenticated ? <MainTabNavigator /> : <AuthNavigator />}
        </NavigationContainer>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}

export default AppNavigator;