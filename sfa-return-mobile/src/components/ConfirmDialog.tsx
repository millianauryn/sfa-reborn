import React from 'react';
import { View, StyleSheet, TouchableOpacity, Modal } from 'react-native';
import { Title, BodySm, Label } from './Typography';

interface Props {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** Omit onCancel for a single-button info dialog. */
  onConfirm: () => void;
  onCancel?: () => void;
}

/** Global in-app confirmation dialog (same language as the day-flow dialogs). */
export function ConfirmDialog({
  visible, title, message, confirmLabel = 'Ya', cancelLabel = 'Batal',
  destructive = false, onConfirm, onCancel,
}: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel ?? onConfirm}>
      <View style={styles.overlay}>
        <View style={styles.card} accessibilityViewIsModal>
          <Title>{title}</Title>
          {message ? <BodySm style={styles.message}>{message}</BodySm> : null}
          <View style={styles.actions}>
            {onCancel && (
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={onCancel}
                accessibilityRole="button"
                accessibilityLabel={cancelLabel}
              >
                <Label>{cancelLabel}</Label>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.confirmBtn, destructive && styles.destructiveBtn]}
              onPress={onConfirm}
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
            >
              <Label style={{ color: '#FFFFFF' }}>{confirmLabel}</Label>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1, backgroundColor: 'rgba(15,23,42,0.32)',
    justifyContent: 'center', padding: 24,
  },
  card: {
    backgroundColor: '#FFFFFF', borderRadius: 20, padding: 20, gap: 10,
  },
  message: { color: '#475569' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  cancelBtn: {
    flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    borderRadius: 9999, borderWidth: 1, borderColor: '#E2E8F0',
  },
  confirmBtn: {
    flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    borderRadius: 9999, backgroundColor: '#111827',
  },
  destructiveBtn: { backgroundColor: '#DC2626' },
});
