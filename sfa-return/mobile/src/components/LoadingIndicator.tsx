import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Modal,
  ViewStyle,
  TextStyle,
} from 'react-native';

interface LoadingIndicatorProps {
  visible: boolean;
  message?: string;
  type?: 'spinner' | 'dots' | 'pulse' | 'bars';
  size?: 'small' | 'large';
  color?: string;
  backdrop?: boolean;
  backdropOpacity?: number;
  cancelable?: boolean;
  onCancel?: () => void;
}

const LoadingIndicator: React.FC<LoadingIndicatorProps> = ({
  visible,
  message = 'Memuat...',
  type = 'spinner',
  size = 'large',
  color = '#007aff',
  backdrop = true,
  backdropOpacity = 0.5,
  cancelable = false,
  onCancel,
} = {}) => {
  if (!visible) return null;

  const renderSpinner = () => (
    <ActivityIndicator
      size={size === 'large' ? 'large' : 'small'}
      color={color}
      style={styles.spinner}
    />
  );

  const renderDots = () => (
    <View style={styles.dotsContainer}>
      <View style={[styles.dot, { backgroundColor: '#007aff' }]} />
      <View style={[styles.dot, { backgroundColor: '#007aff' }, styles.dotDelay1]} />
      <View style={[styles.dot, { backgroundColor: '#007aff' }, styles.dotDelay2]} />
    </View>
  );

  const renderPulse = () => (
    <View style={styles.pulseContainer}>
      <View style={[styles.pulseRing, { borderColor: '#007aff' }]} />
      <View style={[styles.pulseRing, { borderColor: '#007aff' }, styles.pulseDelay1]} />
      <View style={[styles.pulseRing, { borderColor: '#007aff' }, styles.pulseDelay2]} />
    </View>
  );

  const renderBars = () => (
    <View style={styles.barsContainer}>
      <View style={[styles.bar, { backgroundColor: '#007aff' }]} />
      <View style={[styles.bar, { backgroundColor: '#007aff' }, styles.barDelay1]} />
      <View style={[styles.bar, { backgroundColor: '#007aff' }, styles.barDelay2]} />
      <View style={[styles.bar, { backgroundColor: '#007aff' }, styles.barDelay3]} />
      <View style={[styles.bar, { backgroundColor: '#007aff' }, styles.barDelay4]} />
    </View>
  );

  const renderLoader = () => {
    switch (type) {
      case 'dots':
        return renderDots();
      case 'pulse':
        return renderPulse();
      case 'bars':
        return renderBars();
      default:
        return renderSpinner();
    }
  };

  const content = (
    <View style={[styles.content, { padding: 24 }]}>
      {renderLoader()}
      {message && <Text style={styles.message}>{message}</Text>}
    </View>
  );

  if (backdrop) {
    return (
      <Modal
        visible={visible}
        transparent
        animationType="fade"
        onRequestClose={cancelable ? onCancel : undefined}
      >
        <View
          style={[
            styles.backdrop,
            { backgroundColor: `rgba(0,0,0,${backdropOpacity})` },
          ]}
          onTouchStart={cancelable ? onCancel : undefined}
        >
          <View
            style={[
              styles.modal,
              { justifyContent: 'center', alignItems: 'center' },
            ]}
          >
            {content}
          </View>
        </View>
      </Modal>
    );
  }

  return visible ? content : null;
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modal: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 8,
    minWidth: 160,
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  spinner: {
    marginBottom: 16,
  },
  dotsContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginHorizontal: 4,
  },
  dotDelay1: {
    animationDelay: '200ms',
  },
  dotDelay2: {
    animationDelay: '400ms',
  },
  pulseContainer: {
    marginBottom: 16,
  },
  pulseRing: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 3,
    borderStyle: 'solid',
  },
  pulseDelay1: {
    animationDelay: '300ms',
  },
  pulseDelay2: {
    animationDelay: '600ms',
  },
  barsContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-end',
    marginBottom: 16,
  },
  bar: {
    width: 6,
    height: 30,
    borderRadius: 3,
    marginHorizontal: 2,
  },
  barDelay1: {
    animationDelay: '150ms',
  },
  barDelay2: {
    animationDelay: '300ms',
  },
  barDelay3: {
    animationDelay: '450ms',
  },
  barDelay4: {
    animationDelay: '600ms',
  },
});

export default LoadingIndicator;