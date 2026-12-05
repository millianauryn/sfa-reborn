import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Platform,
  Dimensions,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { useLocation } from '../services/location';
import { useStore } from '../store';

const { width, height } = Dimensions.get('window');

interface RouteCoordinate {
  latitude: number;
  longitude: number;
}

interface RouteInfo {
  distance: number;
  duration: number;
}

interface MapViewProps {
  outletLocation: {
    latitude: number;
    longitude: number;
    name: string;
    code: string;
    address?: string;
  };
  salesLocation?: {
    latitude: number;
    longitude: number;
  };
  visitRadius?: number;
  onRouteCalculated?: (distance: number, duration: number) => void;
  onError?: (error: Error) => void;
  style?: any;
}

const GOOGLE_MAPS_API_KEY = __DEV__ 
  ? 'YOUR_GOOGLE_MAPS_API_KEY' 
  : 'YOUR_PRODUCTION_GOOGLE_MAPS_API_KEY';

export const MapView: React.FC<MapViewProps> = ({
  outletLocation,
  salesLocation,
  visitRadius = 50,
  onRouteCalculated,
  onError,
  style,
}) => {
  const [routeCoordinates, setRouteCoordinates] = useState<RouteCoordinate[]>([]);
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<{ latitude: number; longitude: number } | null>(salesLocation || null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const webViewRef = useRef<WebView>(null);
  const htmlLoaded = useRef(false);

  const { user } = useStore();
  const { getCurrentLocation } = useLocation();

  // Send message to WebView
  const sendToWebView = useCallback((message: object) => {
    webViewRef.current?.postMessage(JSON.stringify(message));
  }, []);

  // Handle messages from WebView
  const onMessage = useCallback((event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      
      switch (data.type) {
        case 'ROUTE_CALCULATED':
          setRouteInfo({ distance: data.distance, duration: data.duration });
          setRouteError(null);
          onRouteCalculated?.(data.distance, data.duration);
          break;
          
        case 'ROUTE_ERROR':
          setRouteError(data.error);
          onError?.(new Error(data.error));
          break;
          
        case 'MAP_READY':
          setMapReady(true);
          break;
      }
    } catch (e) {
      console.warn('WebView message parse error:', e);
    }
  }, [onRouteCalculated, onError]);

  // Initialize WebView with config
  const initializeWebView = useCallback(() => {
    if (htmlLoaded.current || !outletLocation) return;
    
    sendToWebView({
      type: 'SET_CONFIG',
      config: {
        outletLocation,
        salesLocation: currentLocation,
        visitRadius,
        googleMapsApiKey: GOOGLE_MAPS_API_KEY,
      }
    });
    htmlLoaded.current = true;
  }, [outletLocation, currentLocation, visitRadius, sendToWebView]);

  // Update sales location in WebView
  const updateSalesLocationInWebView = useCallback((location: { latitude: number; longitude: number }) => {
    sendToWebView({
      type: 'UPDATE_SALES_LOCATION',
      location
    });
  }, [sendToWebView]);

  // Recalculate route
  const recalculateRoute = useCallback(() => {
    setLoading(true);
    sendToWebView({ type: 'RECALCULATE_ROUTE' });
  }, [sendToWebView]);

  // Center map
  const centerMap = useCallback(() => {
    sendToWebView({ type: 'CENTER_MAP' });
  }, [sendToWebView]);

  // Update current location periodically
  useEffect(() => {
    const updateLocation = async () => {
      try {
        const location = await getCurrentLocation({ enableHighAccuracy: true, timeout: 10000 });
        const newLocation = {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        };
        setCurrentLocation(newLocation);
        if (mapReady) {
          updateSalesLocationInWebView(newLocation);
        }
      } catch (error) {
        console.warn('Failed to get current location:', error);
      }
    };

    updateLocation();
    const interval = setInterval(updateLocation, 30000);
    return () => clearInterval(interval);
  }, [getCurrentLocation, mapReady, updateSalesLocationInWebView]);

  // Initialize WebView when map is ready
  useEffect(() => {
    if (mapReady && outletLocation) {
      initializeWebView();
    }
  }, [mapReady, outletLocation, initializeWebView]);

  // Recalculate route when locations change
  useEffect(() => {
    if (mapReady && currentLocation && outletLocation) {
      recalculateRoute();
    }
  }, [mapReady, currentLocation, outletLocation, recalculateRoute]);

  // Format duration
  const formatDuration = (seconds: number): string => {
    if (seconds < 60) return `${seconds} detik`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} menit`;
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return mins > 0 ? `${hours} jam ${mins} menit` : `${hours} jam`;
  };

  // Format distance
  const formatDistance = (meters: number): string => {
    if (meters < 1000) return `${meters} m`;
    return `${(meters / 1000).toFixed(1)} km`;
  };

  if (!outletLocation) {
    return (
      <View style={[styles.container, style]}>
        <Text style={styles.errorText}>Lokasi outlet tidak tersedia</Text>
      </View>
    );
  }

  // WebView source - load local HTML file
  const webViewSource = Platform.OS === 'android'
    ? { uri: 'file:///android_asset/MapView.html' }
    : require('./MapView.html');

  return (
    <View style={[styles.container, style]}>
      <WebView
        ref={webViewRef}
        source={webViewSource}
        onMessage={onMessage}
        onLoad={() => {
          setMapReady(true);
        }}
        onError={(err) => {
          console.error('WebView error:', err);
          setRouteError('Gagal memuat peta');
          onError?.(new Error('WebView failed to load'));
        }}
        style={styles.webView}
        originWhitelist={['*']}
        mixedContentMode="always"
        javaScriptEnabled={true}
        domStorageEnabled={true}
        allowUniversalAccessFromFileURLs={true}
        allowFileAccessFromFileURLs={true}
        scalesPageToFit={false}
        scrollEnabled={false}
        bounces={false}
      />

      {/* Route Info Panel */}
      {routeInfo && (
        <View style={styles.routeInfoPanel}>
          <View style={styles.routeInfoRow}>
            <View style={styles.routeInfoItem}>
              <Text style={styles.routeInfoLabel}>Jarak</Text>
              <Text style={styles.routeInfoValue}>
                {routeInfo.distance >= 1000 
                  ? `${(routeInfo.distance / 1000).toFixed(1)} km`
                  : `${routeInfo.distance} m`}
              </Text>
            </View>
            <View style={styles.routeInfoDivider} />
            <View style={styles.routeInfoItem}>
              <Text style={styles.routeInfoLabel}>Estimasi</Text>
              <Text style={styles.routeInfoValue}>
                {formatDuration(routeInfo.duration)}
              </Text>
            </View>
          </View>
          {routeError && (
            <Text style={styles.routeError}>
              ⚠ {routeError}
            </Text>
          )}
        </View>
      )}

      {/* Action Buttons */}
      <View style={styles.actionButtons}>
        <TouchableOpacity
          style={styles.actionButton}
          onPress={centerMap}
          disabled={!mapReady}
        >
          <Text style={styles.actionButtonText}>🔍 Pusatkan Peta</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionButton, styles.actionButtonPrimary]}
          onPress={recalculateRoute}
          disabled={loading}
        >
          <Text style={styles.actionButtonText}>
            {loading ? '🔄 Menghitung...' : '🔄 Hitung Ulang Rute'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Error Banner */}
      {routeError && !loading && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>
            ⚠ {routeError}
          </Text>
        </View>
      )}
    </View>
  );
};

// Need to import TouchableOpacity
import { TouchableOpacity } from 'react-native';

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  webView: {
    flex: 1,
  },
  routeInfoPanel: {
    position: 'absolute',
    bottom: 100,
    left: 16,
    right: 16,
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  routeInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  routeInfoItem: {
    flex: 1,
    alignItems: 'center',
  },
  routeInfoLabel: {
    fontSize: 11,
    color: '#999',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  routeInfoValue: {
    fontSize: 18,
    fontWeight: '700',
    color: '#007AFF',
    marginTop: 2,
  },
  routeInfoDivider: {
    width: 1,
    height: 40,
    backgroundColor: '#eee',
    marginHorizontal: 16,
  },
  routeError: {
    marginTop: 8,
    fontSize: 11,
    color: '#FF9500',
    textAlign: 'center',
  },
  actionButtons: {
    position: 'absolute',
    bottom: 180,
    left: 16,
    right: 16,
    flexDirection: 'row',
    gap: 12,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: '#f0f0f0',
    borderWidth: 1,
    borderColor: '#ddd',
  },
  actionButtonPrimary: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  actionButtonText: {
    color: '#333',
    fontWeight: '600',
    fontSize: 14,
  },
  errorBanner: {
    position: 'absolute',
    top: 80,
    left: 16,
    right: 16,
    backgroundColor: '#fff3cd',
    borderColor: '#ffc107',
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
  },
  errorText: {
    color: '#856404',
    fontSize: 13,
    textAlign: 'center',
  },
});

export default MapView;