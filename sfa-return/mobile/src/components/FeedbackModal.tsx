import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  Animated,
  Alert,
  Platform,
  BackHandler,
} from 'react-native';
import { errorHandler, ErrorFeedbackOptions } from '../services/errorHandling';

interface FeedbackModalProps {
  visible: boolean;
  onClose: () => void;
  options: ErrorFeedbackOptions;
  onAction?: (actionLabel: string) => void;
}

const FeedbackModal: React.FC<FeedbackModalProps> = ({
  visible,
  onClose,
  options,
  onAction,
}) => {
  const [animValue] = useState(new Animated.Value(0));
  const [fadeAnim] = useState(new Animated.Value(0));
  const [slideAnim] = useState(new Animated.Value(50));

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
        Animated.timing(slideAnim, {
          toValue: 50,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start(() => onClose());
    }
  }, [visible]);

  // Handle back button on Android
  useEffect(() => {
    if (Platform.OS === 'android' && visible) {
      const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
        onClose();
        return true; // Prevent default back behavior
      });
      return () => backHandler.remove();
    }
  }, [visible]);

  const handleActionPress = (action: ErrorFeedbackOptions['actions'][0]) => {
    if (action.onPress) {
      action.onPress();
    }
    if (onAction) {
      onAction(action.label);
    }
    if (!action.style || action.style !== 'cancel') {
      onClose();
    }
  };

  const defaultActions = [
    { label: 'OK', onPress: () => {}, style: 'default' as const },
  ];

  const actions = options.actions?.length ? options.actions : defaultActions;

  const getTypeStyles = (type: string) => {
    switch (type) {
      case 'error':
        return {
          backgroundColor: '#fff0f0',
          borderColor: '#ff3b30',
          iconColor: '#ff3b30',
          titleColor: '#c00',
        };
      case 'warning':
        return {
          backgroundColor: '#fff8e1',
          borderColor: '#ff9500',
          iconColor: '#ff9500',
          titleColor: '#cc7700',
        };
      case 'info':
        return {
          backgroundColor: '#e8f0fe',
          borderColor: '#007aff',
          iconColor: '#007aff',
          titleColor: '#0056cc',
        };
      case 'success':
        return {
          backgroundColor: '#f0fff4',
          borderColor: '#34c759',
          iconColor: '#34c759',
          titleColor: '#1a8000',
        };
      default:
        return {
          backgroundColor: '#f5f5f5',
          borderColor: '#ddd',
          iconColor: '#666',
          titleColor: '#333',
        };
    }
  };

  if (!visible) return null;

  const styles = getTypeStyles(options.type);
  const title = options.title || getDefaultTitle(options.type);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <Animated.View
        style={[
          styles.overlay,
          { opacity: fadeAnim },
        ]}
        onTouchStart={onClose}
      >
        <Animated.View
          style={[
            styles.modal,
            {
              backgroundColor: styles.backgroundColor,
              borderColor: styles.borderColor,
              transform: [{ translateY: slideAnim }],
            },
          ]}
        >
          <View style={styles.header}>
            <View style={styles.iconContainer}>
              <Text style={{ fontSize: 24, color: styles.iconColor }}>
                {getIcon(options.type)}
              </Text>
            </View>
            <View style={styles.titleContainer}>
              <Text style={[styles.title, { color: styles.titleColor }]}>
                {options.title || getDefaultTitle(options.type)}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeButton}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.content}>
            <Text style={[styles.message, { color: '#333' }]}>
              {options.message}
            </Text>
          </View>

          <View style={styles.actions}>
            {options.actions?.map((action, index) => (
              <TouchableOpacity
                key={index}
                onPress={() => handleActionPress(action)}
                style={[
                  styles.actionButton,
                  action.style === 'destructive' && styles.actionButtonDestructive,
                  action.style === 'cancel' && styles.actionButtonCancel,
                ]}
              >
                <Text
                  style={[
                    styles.actionText,
                    action.style === 'destructive' && styles.actionTextDestructive,
                    action.style === 'cancel' && styles.actionTextCancel,
                  ]}
                >
                  {action.label}
                </Text>
              </TouchableOpacity>
            ))}

            {options.showRetry && options.onRetry && (
              <TouchableOpacity
                onPress={() => {
                  options.onRetry?.();
                  onClose();
                }}
                style={styles.retryButton}
              >
                <Text style={styles.retryText}>Coba Lagi</Text>
              </TouchableOpacity>
            )}
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
};

const getDefaultTitle = (type: string): string => {
  switch (type) {
    case 'error': return 'Kesalahan';
    case 'warning': return 'Peringatan';
    case 'info': return 'Informasi';
    case 'success': return 'Berhasil';
    default: return 'Pemberitahuan';
  }
};

const getIcon = (type: string): string => {
  switch (type) {
    case 'error': return '✕';
    case 'warning': return '⚠';
    case 'info': return 'ℹ';
    case 'success': return '✓';
    default: return 'ℹ';
  }
};

const handleActionPress = (action: any) => {
  if (action.onPress) {
    action.onPress();
  }
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modal: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  titleContainer: {
    flex: 1,
    marginLeft: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  closeButton: {
    padding: 8,
  },
  closeText: {
    fontSize: 20,
    fontWeight: '600',
    color: '#999',
  },
  content: {
    marginBottom: 20,
  },
  message: {
    fontSize: 15,
    lineHeight: 22,
    color: '#333',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'flex-end',
  },
  actionButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#007aff',
    minWidth: 80,
    alignItems: 'center',
  },
  actionButtonDestructive: {
    backgroundColor: '#ff3b30',
  },
  actionButtonCancel: {
    backgroundColor: '#f0f0f0',
  },
  actionText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  actionTextDestructive: {
    color: '#fff',
  },
  actionTextCancel: {
    color: '#007aff',
  },
  retryButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#ff9500',
    minWidth: 100,
    alignItems: 'center',
  },
  retryText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
});

export default FeedbackModal;