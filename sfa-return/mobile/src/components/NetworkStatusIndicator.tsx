import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { errorHandler } from '../services/errorHandling';

interface NetworkStatusIndicatorProps {
  style?: any;
  showText?: boolean;
  size?: 'small' | 'medium' | 'large';
}

export const NetworkStatusIndicator: React.FC<NetworkStatusIndicatorProps> = ({
  style,
  showText = false,
  size = 'medium',
}) => {
  const [status, setStatus] = useState<'online' | 'offline' | 'slow'>('online');
  const [pulseAnim] = useState(new Animated.Value(0));

  useEffect(() => {
    const unsubscribe = errorHandler.onError((error) => {
      if (error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT') {
        setStatus('offline');
      } else if (error.status && error.status >= 500) {
        setStatus('slow');
      }
    });

    // Initial check
    checkConnectivity();

    // Periodic connectivity check
    const interval = setInterval(checkConnectivity, 30000);

    return () => {
      clearInterval(interval);
    };
  }, []);

  const checkConnectivity = async () => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      
      await fetch('https://www.google.com', {
        method: 'HEAD',
        signal: controller.signal,
        cache: 'no-cache',
      });
      
      clearTimeout(timeoutId);
      setStatus('online');
    } catch {
      setStatus('offline');
    }
  };

  useEffect(() => {
    if (status === 'slow') {
      Animated.loop(
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        })
      ).start();
    } else {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(0);
    }
  }, [status]);

  const getSizeStyles = () => {
    switch (size) {
      case 'small':
        return { dotSize: 8, fontSize: 10, padding: 4 };
      case 'large':
        return { dotSize: 14, fontSize: 14, padding: 8 };
      default:
        return { dotSize: 10, fontSize: 12, padding: 6 };
    }
  };

  const { dotSize, fontSize, padding } = getSizeStyles();

  const getStatusConfig = () => {
    switch (status) {
      case 'online':
        return {
          color: '#34c759',
          text: 'Online',
          pulse: false,
        };
      case 'offline':
        return {
          color: '#ff3b30',
          text: 'Offline',
          pulse: false,
        };
      case 'slow':
        return {
          color: '#ff9500',
          text: 'Lambat',
          pulse: true,
        };
      default:
        return {
          color: '#999',
          text: 'Unknown',
          pulse: false,
        };
    }
  };

  const { color, text, pulse } = getStatusConfig();

  return (
    <View style={[styles.container, { padding }, style]}>
      <Animated.View
        style={[
          styles.dot,
          { width: dotSize, height: dotSize, backgroundColor: color },
          pulse && styles.pulse,
        ]}
      >
        {pulse && (
          <Animated.View
            style={[
              styles.pulseRing,
              { borderColor: color, width: dotSize * 3, height: dotSize * 3 },
            ]}
          />
        )}
      </Animated.View>
      {showText && (
        <Animated.Text
          style={[
            styles.text,
            { color, fontSize },
            pulse && styles.pulseText,
          ]}
        >
          {text}
        </Animated.Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    borderRadius: 999,
  },
  pulse: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 999,
    opacity: 0.3,
  },
  pulseRing: {
    borderWidth: 2,
    borderRadius: 999,
  },
  text: {
    marginLeft: 6,
    fontWeight: '600',
  },
  pulseText: {
    // Could add text animation here
  },
});

export default NetworkStatusIndicator;