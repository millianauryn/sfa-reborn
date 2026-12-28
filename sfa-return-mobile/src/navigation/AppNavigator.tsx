import React, { useEffect } from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator } from '@react-navigation/stack';
import { NavigationContainer, DefaultTheme as NavLightTheme } from '@react-navigation/native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { useAuthStore } from '../stores';
import { navigationRef } from '../services/navigationRef';
import { initPushNotificationListeners } from '../services/pushNotifications';

// Screens
import { LoginScreen } from '../screens/auth/LoginScreen';
import { DashboardScreen } from '../screens/dashboard/DashboardScreen';
import { DocumentDetailScreen } from '../screens/documents/DocumentDetailScreen';
import { SpvDocumentScreen } from '../screens/documents/SpvDocumentScreen';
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
import { MerchandisingScreen } from '../screens/merch/MerchandisingScreen';
import { OutletProfileScreen } from '../screens/outlets/OutletProfileScreen';
import { AssetsScreen } from '../screens/assets/AssetsScreen';

// Icons
import { DashboardIcon, OrdersIcon, SyncIcon, ActivityIcon, MapPinIcon } from '../components/Icons';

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
      <MainStack.Screen name="DocumentDetail" component={DocumentDetailScreen} />
      <MainStack.Screen name="SpvDocument" component={SpvDocumentScreen} />
      <MainStack.Screen name="CallPlan" component={CallPlanScreen} />
      <MainStack.Screen name="ActivityProgress" component={ActivityProgressScreen} />
      <MainStack.Screen name="OrderEntry" component={OrderEntryScreen} />
      <MainStack.Screen name="RegisterOutlet" component={RegisterOutletScreen} />
      <MainStack.Screen name="ArCollection" component={ArCollectionScreen} />
      <MainStack.Screen name="ProductCatalog" component={ProductCatalogScreen} />
      <MainStack.Screen name="Approvals" component={ApprovalsScreen} />
      <MainStack.Screen name="Returns" component={ReturnsScreen} />
      <MainStack.Screen name="OutletStock" component={OutletStockScreen} />
      <MainStack.Screen name="StockLocation" component={StockLocationScreen} />
      <MainStack.Screen name="Inbox" component={InboxScreen} />
      <MainStack.Screen name="Profile" component={ProfileScreen} />
      <MainStack.Screen name="Merchandising" component={MerchandisingScreen} />
      <MainStack.Screen name="OutletProfile" component={OutletProfileScreen} />
      <MainStack.Screen name="Assets" component={AssetsScreen} />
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
        tabBarActiveTintColor: '#4D7C0F',
        tabBarInactiveTintColor: '#64748B',
        headerShown: false,
        tabBarStyle: {
          backgroundColor: 'transparent',
          borderTopWidth: 0,
          height: 64,
          paddingTop: 6,
          paddingBottom: 8,
          paddingHorizontal: 6,
          shadowOpacity: 0,
          elevation: 0,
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
          tabBarIcon: ({ color }) => (
            <DashboardIcon size={22} color={color} />
          ),
        }}
      />

      <Tab.Screen
        name="Visit"
        component={CallPlanScreen}
        options={{
          tabBarLabel: 'Visit',
          tabBarIcon: ({ color }) => (
            <MapPinIcon size={22} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Activity"
        component={ActivityProgressScreen}
        options={{
          tabBarLabel: 'Activity',
          tabBarIcon: ({ color }) => (
            <ActivityIcon size={22} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Orders"
        component={OrdersStack}
        options={{
          tabBarLabel: 'Orders',
          tabBarIcon: ({ color }) => (
            <OrdersIcon size={22} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Sync"
        component={SyncScreen}
        options={{
          tabBarLabel: 'Sync',
          tabBarIcon: ({ color }) => (
            <SyncIcon size={22} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

export function AppNavigator() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  useEffect(() => {
    initPushNotificationListeners();
  }, []);

  return (
    <SafeAreaProvider>
      {/* The app draws edge-to-edge on newer devices: keep every screen clear
          of the status bar (top) and the system navigation bar (bottom). */}
      <SafeAreaView style={{ flex: 1, backgroundColor: '#F8FAFC' }} edges={['top', 'bottom']}>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <NavigationContainer ref={navigationRef} theme={{ ...NavLightTheme, colors: { ...NavLightTheme.colors, background: '#F8FAFC' } }}>
            {isAuthenticated ? <MainTabNavigator /> : <AuthNavigator />}
          </NavigationContainer>
        </GestureHandlerRootView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

export default AppNavigator;