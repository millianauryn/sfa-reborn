import React from 'react';
import { View, TouchableOpacity, StyleSheet, ViewStyle } from 'react-native';
import { themeColors } from '../hooks/useTheme';

export type CardVariant = 'outlined' | 'elevated' | 'action' | 'interactive' | 'interactive2';
export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

interface CardProps {
  variant?: CardVariant;
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  testID?: string;
  onPress?: () => void;
  padding?: CardPadding;
}

const variantStyles: Record<CardVariant, ViewStyle> = {
  outlined: {
    backgroundColor: themeColors.surfaceContainer,
    borderWidth: 1,
    borderColor: themeColors.outlineVariant,
    borderRadius: 16,
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  elevated: {
    backgroundColor: themeColors.surfaceContainer,
    borderRadius: 16,
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 20,
    elevation: 4,
  },
  action: {
    backgroundColor: themeColors.surfaceContainer,
    borderWidth: 1,
    borderColor: themeColors.outlineVariant,
    borderRadius: 14,
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  interactive: {
    backgroundColor: themeColors.surfaceContainer,
    borderWidth: 1,
    borderColor: themeColors.outlineVariant,
    borderRadius: 16,
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  interactive2: {
    backgroundColor: themeColors.surfaceContainer,
    borderWidth: 1,
    borderColor: themeColors.outlineVariant,
    borderRadius: 14,
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
};

const paddingValues: Record<CardPadding, number> = {
  none: 0,
  sm: 6,
  md: 12,
  lg: 16,
};

export const Card: React.FC<CardProps> = ({
  variant = 'outlined',
  children,
  style,
  testID,
  onPress,
  padding = 'md',
}) => {
  const cardStyle: ViewStyle[] = [
    variantStyles[variant],
    { padding: paddingValues[padding] },
    ...(Array.isArray(style) ? style : style ? [style] : []),
  ];

  if (onPress) {
    return (
      <TouchableOpacity
        testID={testID}
        onPress={onPress}
        activeOpacity={0.95}
        style={cardStyle}
      >
        {children}
      </TouchableOpacity>
    );
  }

  return (
    <View testID={testID} style={cardStyle}>
      {children}
    </View>
  );
};

export default Card;