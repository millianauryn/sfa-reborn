import React from 'react';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

export interface LocationCoords {
  latitude: number;
  longitude: number;
  accuracy?: number;
  altitude?: number;
  speed?: number;
  heading?: number;
  timestamp: number;
}

export interface DualLocation {
  sales: LocationCoords;
  customer: LocationCoords;
}

class LocationService {
  private watchId: Location.LocationSubscription | null = null;

  async requestPermission(): Promise<boolean> {
    const { status } = await Location.requestForegroundPermissionsAsync();
    return status === 'granted';
  }

  async getCurrentLocation(options?: {
    enableHighAccuracy?: boolean;
    timeout?: number;
    maximumAge?: number;
  }): Promise<LocationCoords> {
    const hasPermission = await this.requestPermission();
    if (!hasPermission) {
      throw new Error('Izin lokasi ditolak');
    }

    try {
      const location = await Location.getCurrentPositionAsync({
        accuracy: options?.enableHighAccuracy ? Location.Accuracy.High : Location.Accuracy.Balanced,
        timeout: options?.timeout ?? 15000,
        maximumAge: options?.maximumAge ?? 10000,
        distanceFilter: 0,
      });

      return {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        accuracy: location.coords.accuracy ?? undefined,
        altitude: location.coords.altitude ?? undefined,
        speed: location.coords.speed ?? undefined,
        heading: location.coords.heading ?? undefined,
        timestamp: location.timestamp,
      };
    } catch (error) {
      throw new Error(`GPS Error: ${error}`);
    }
  }

  async getDualLocation(customerLat?: number, customerLng?: number): Promise<DualLocation> {
    const salesLocation = await this.getCurrentLocation({ enableHighAccuracy: true });
    
    return {
      sales: salesLocation,
      customer: {
        latitude: customerLat || salesLocation.latitude,
        longitude: customerLng || salesLocation.longitude,
        accuracy: customerLat ? 0 : salesLocation.accuracy,
        timestamp: salesLocation.timestamp,
      },
    };
  }

  watchLocation(
    onLocation: (location: LocationCoords) => void,
    onError: (error: Error) => void,
    options?: { interval?: number; distanceFilter?: number }
  ): Promise<number> {
    return Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: options?.interval ?? 5000,
        distanceInterval: options?.distanceFilter ?? 10,
      },
      (location) => {
        onLocation({
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          accuracy: location.coords.accuracy ?? undefined,
          altitude: location.coords.altitude ?? undefined,
          speed: location.coords.speed ?? undefined,
          heading: location.coords.heading ?? undefined,
          timestamp: location.timestamp,
        });
      }
    ).then((subscription) => {
      this.watchId = subscription;
      return subscription.hashCode(); // Return a number ID for compatibility
    }).catch((error) => {
      onError(new Error(`GPS Watch Error: ${error}`));
      return -1;
    });
  }

  clearWatch() {
    if (this.watchId !== null) {
      this.watchId.remove();
      this.watchId = null;
    }
  }

  calculateDistance(
    lat1: number, lng1: number,
    lat2: number, lng2: number
  ): number {
    const R = 6371000; // Earth radius in meters
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  }

  formatCoords(coords: LocationCoords): string {
    return `${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)}`;
  }

  openInMaps(latitude: number, longitude: number, label?: string) {
    const url = Platform.OS === 'ios'
      ? `maps://?q=${latitude},${longitude}${label ? `(${label})` : ''}`
      : `geo:${latitude},${longitude}${label ? `?q=${latitude},${longitude}(${label})` : ''}`;
    
    // This would need Linking.openURL(url) in actual implementation
    return url;
  }
}

export const locationService = new LocationService();

// React hook for location
export function useLocation() {
  const [location, setLocation] = React.useState<LocationCoords | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const getCurrentLocation = React.useCallback(async (options?: {
    enableHighAccuracy?: boolean;
    timeout?: number;
    maximumAge?: number;
  }) => {
    setLoading(true);
    setError(null);
    try {
      const loc = await locationService.getCurrentLocation(options);
      setLocation(loc);
      return loc;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const getDualLocation = React.useCallback(async (customerLat?: number, customerLng?: number) => {
    setLoading(true);
    setError(null);
    try {
      const dual = await locationService.getDualLocation(customerLat, customerLng);
      setLocation(dual.sales);
      return dual;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    return () => {
      locationService.clearWatch();
    };
  }, []);

  return {
    location,
    error,
    loading,
    getCurrentLocation,
    getDualLocation,
    calculateDistance: locationService.calculateDistance,
    formatCoords: locationService.formatCoords,
    openInMaps: locationService.openInMaps,
  };
}