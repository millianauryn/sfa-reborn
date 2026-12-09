import React from 'react';
import { View, ViewStyle, TextStyle, StyleSheet } from 'react-native';
import { themeColors } from '../hooks/useTheme';
import { Mono } from './Typography';

export type BadgeVariant =
  | 'numeric'
  | 'dot'
  | 'status'
  | 'priority'
  | 'paused'
  | 'completed'
  | 'pending';

interface BadgeProps {
  variant: BadgeVariant;
  children?: React.ReactNode;
  count?: number;
  color?: string;
  style?: ViewStyle;
  textStyle?: TextStyle;
  testID?: string;
}

const dotColors: Record<string, string> = {
  green: themeColors.signalGreen,
  amber: themeColors.amberSync,
  red: themeColors.crimsonRed,
  charcoal: themeColors.obsidianCharcoal,
  outline: themeColors.outline,
};

export const Badge: React.FC<BadgeProps> = ({
  variant,
  children,
  count,
  color,
  style,
  textStyle,
  testID,
}) => {
  if (variant === 'numeric') {
    const displayCount = count !== undefined ? Math.min(count, 99) : (typeof children === 'number' ? children : 0);
    return (
      <View
        testID={testID}
        style={[
          styles.numeric,
          { backgroundColor: themeColors.obsidianCharcoal },
          style,
        ]}
      >
        <Mono style={[styles.numericText, textStyle ?? {}]}>
          {displayCount > 99 ? '99+' : displayCount}
        </Mono>
      </View>
    );
  }

  if (variant === 'dot') {
    const dotColor = (typeof children === 'string' && dotColors[children]) || color || themeColors.outline;
    return (
      <View
        testID={testID}
        style={[
          styles.dot,
          { backgroundColor: dotColor },
          style,
        ]}
      />
    );
  }

  const containerStyles: Record<string, ViewStyle> = {
    status: styles.status,
    priority: styles.priority,
    paused: styles.paused,
    completed: styles.completed,
    pending: styles.pending,
  };

  return (
    <View
      testID={testID}
      style={[containerStyles[variant] || styles.status, style]}
    >
      {typeof children === 'string' && (
        <Mono style={[styles.statusText, textStyle ?? {}]}>{children}</Mono>
      )}
    </View>
  );
};

// StatusBadge: colored dot + label (success/warning/error/info)
interface StatusBadgeProps {
  status: 'success' | 'warning' | 'error' | 'info';
  label: string;
  style?: ViewStyle;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, label, style }) => {
  const configs: Record<string, { bg: string; border: string; text: string; dot: string }> = {
    success: {
      bg: themeColors.signalGreenBg,
      border: `${themeColors.signalGreen}4D`,
      text: themeColors.signalGreenText,
      dot: themeColors.signalGreen,
    },
    warning: {
      bg: themeColors.amberSyncBg,
      border: `${themeColors.amberSync}4D`,
      text: themeColors.amberSyncText,
      dot: themeColors.amberSync,
    },
    error: {
      bg: themeColors.crimsonRedBg,
      border: `${themeColors.crimsonRed}4D`,
      text: themeColors.crimsonRedText,
      dot: themeColors.crimsonRed,
    },
    info: {
      bg: themeColors.enterpriseBlueBg,
      border: `${themeColors.enterpriseBlue}4D`,
      text: themeColors.enterpriseBlue,
      dot: themeColors.enterpriseBlue,
    },
  };

  const config = configs[status];

  return (
    <View
      style={[
        styles.status,
        { backgroundColor: config.bg, borderColor: config.border },
        style,
      ]}
    >
      <View style={[styles.dot, { backgroundColor: config.dot }]} />
      <Mono style={{ color: config.text }}>{label}</Mono>
    </View>
  );
};

const styles = StyleSheet.create({
  numeric: {
    borderRadius: 9999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    minWidth: 20,
    height: 20,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
  },
  numericText: {
    color: themeColors.onPrimary,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  status: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    borderRadius: 9999,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: themeColors.outlineVariant,
    backgroundColor: themeColors.surfaceContainer,
  },
  statusText: {
    color: themeColors.onSurfaceVariant,
  },
  priority: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    borderRadius: 9999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: themeColors.amberSync,
    backgroundColor: themeColors.amberSyncBg,
  },
  paused: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    borderRadius: 9999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: themeColors.amberSyncBg,
    borderWidth: 1,
    borderColor: themeColors.amberSync,
  },
  completed: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    borderRadius: 9999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: themeColors.signalGreenBg,
    borderWidth: 1,
    borderColor: `${themeColors.signalGreen}4D`,
  },
  pending: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    borderRadius: 9999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: themeColors.amberSyncBg,
    borderWidth: 1,
    borderColor: `${themeColors.amberSync}4D`,
  },
});

export default Badge;