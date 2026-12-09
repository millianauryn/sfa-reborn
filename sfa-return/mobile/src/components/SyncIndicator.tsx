import React from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';

interface SyncIndicatorProps {
  pendingOrders: number;
  pendingVisits: number;
  isSyncing: boolean;
}

export const SyncIndicator: React.FC<SyncIndicatorProps> = ({ 
  pendingOrders, 
  pendingVisits, 
  isSyncing 
}) => {
  const [spinAnim] = React.useState(() => new Animated.Value(0));

  React.useEffect(() => {
    if (isSyncing) {
      Animated.loop(
        Animated.timing(spinAnim, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        })
      ).start();
    } else {
      spinAnim.stopAnimation();
      spinAnim.setValue(0);
    }
  }, [isSyncing, spinAnim]);

  const totalPending = pendingOrders + pendingVisits;

  if (totalPending === 0 && !isSyncing) {
    return (
      <View style={styles.syncedContainer}>
        <View style={styles.syncedDot} />
        <Text style={styles.syncedText}>Tersinkronisasi</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Animated.View
        style={[
          styles.syncIcon,
          {
            transform: [{ rotate: spinAnim.interpolate({
              inputRange: [0, 1],
              outputRange: ['0deg', '360deg'],
            })}],
          },
        ]}
      >
        <Text style={styles.syncIconText}>⟳</Text>
      </Animated.View>
      <View style={styles.badgeContainer}>
        <Text style={styles.badgeText}>{totalPending}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  syncedContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  syncedDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#34C759',
  },
  syncedText: {
    fontSize: 11,
    color: '#34C759',
    fontWeight: '600',
  },
  syncIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFF3E0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  syncIconText: {
    fontSize: 14,
    color: '#FF9500',
  },
  badgeContainer: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FF3B30',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
});