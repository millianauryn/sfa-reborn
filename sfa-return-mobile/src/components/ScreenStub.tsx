import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export function ScreenStub({ name }: { name: string }) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{name}</Text>
      <Text style={styles.hint}>Layar ini sedang dibangun.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  } as const,
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#111827',
  } as const,
  hint: {
    fontSize: 14,
    color: '#475569',
  } as const,
});

export default ScreenStub;