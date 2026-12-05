import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Outlet } from '../db/models';

interface OutletCardProps {
  outlet: Outlet;
  onPress: () => void;
}

export const OutletCard: React.FC<OutletCardProps> = ({ outlet, onPress }) => {
  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.8}>
      <View style={styles.cardHeader}>
        <View style={styles.outletInfo}>
          <View style={styles.nameRow}>
            <Text style={styles.outletName}>{outlet.name}</Text>
            {outlet.isCallPlan && (
              <View style={styles.routeBadge}>
                <Text style={styles.routeBadgeText}>● ROUTE</Text>
              </View>
            )}
          </View>
          <Text style={styles.outletCode}>{outlet.code}</Text>
          {outlet.address && (
            <Text style={styles.outletAddress}>{outlet.address}</Text>
          )}
        </View>
        <View style={styles.chevron} />
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
    overflow: 'hidden',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
  },
  outletInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  outletName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    flex: 1,
  },
  routeBadge: {
    backgroundColor: '#000',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  routeBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
  outletCode: {
    fontSize: 12,
    color: '#007AFF',
    fontWeight: '500',
    marginBottom: 2,
  },
  outletAddress: {
    fontSize: 11,
    color: '#999',
    marginTop: 2,
  },
  chevron: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderColor: '#ddd',
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
});