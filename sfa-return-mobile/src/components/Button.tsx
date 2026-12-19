import React from 'react';
import {
  TouchableOpacity,
  View,
  ActivityIndicator,
  StyleSheet,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { themeColors } from '../hooks/useTheme';
import { Label } from './Typography';

export type ButtonVariant = 'primary' | 'secondary' | 'outlined' | 'with-icon';
export type ButtonSize = 'default' | 'sm' | 'lg';

interface ButtonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: React.ReactNode;
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
  fullWidth?: boolean;
  loading?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  style?: ViewStyle | ViewStyle[];
  textStyle?: TextStyle | TextStyle[];
  testID?: string;
}

const variantStyles: Record<ButtonVariant, ViewStyle> = {
  primary: { backgroundColor: themeColors.obsidianCharcoal },
  secondary: { backgroundColor: themeColors.obsidianCharcoal },
  outlined: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: themeColors.outlineVariant,
  },
  'with-icon': { backgroundColor: themeColors.obsidianCharcoal },
};

const sizeStyles: Record<ButtonSize, ViewStyle> = {
  // 44 is the minimum comfortable tap target; density comes from padding.
  default: {
    minHeight: 44,
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 9999,
  },
  sm: {
    minHeight: 44,
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 9999,
  },
  lg: {
    minHeight: 48,
    paddingVertical: 10,
    paddingHorizontal: 24,
    borderRadius: 9999,
  },
};

const textColorStyles: Record<ButtonVariant, TextStyle> = {
  primary: { color: themeColors.onPrimary },
  secondary: { color: themeColors.onPrimary },
  outlined: { color: themeColors.obsidianCharcoal },
  'with-icon': { color: themeColors.onPrimary },
};

const iconContainerStyles: Record<ButtonVariant, ViewStyle> = {
  primary: { backgroundColor: themeColors.surfaceContainer },
  secondary: { backgroundColor: themeColors.surfaceContainer },
  outlined: { backgroundColor: themeColors.surfaceContainerLow },
  'with-icon': { backgroundColor: themeColors.surfaceContainer },
};

const buttonShadows: Record<ButtonVariant, ViewStyle> = {
  primary: {
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 14,
    elevation: 6,
  },
  secondary: {
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 14,
    elevation: 6,
  },
  outlined: {},
  'with-icon': {
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 14,
    elevation: 6,
  },
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'default',
  children,
  icon,
  iconPosition = 'right',
  fullWidth = false,
  loading = false,
  disabled = false,
  onPress,
  style,
  textStyle,
  testID,
  ...props
}) => {
  const isDisabled = disabled || loading;

  const iconContainerStyle = StyleSheet.create({
    icon: {
      ...iconContainerStyles[variant],
      borderRadius: 9999,
      padding: 4,
      marginLeft: iconPosition === 'right' ? 12 : 0,
      marginRight: iconPosition === 'left' ? 12 : 0,
    },
  }).icon;

  return (
    <TouchableOpacity
      testID={testID}
      onPress={onPress}
      disabled={isDisabled}
      activeOpacity={0.85}
      style={[
        sizeStyles[size],
        variantStyles[variant],
        buttonShadows[variant],
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: isDisabled ? 0.5 : 1,
        },
        fullWidth && { width: '100%' },
        style,
      ]}
      {...props}
    >
      {iconPosition === 'left' && icon && !loading && (
        <View style={iconContainerStyle}>{icon}</View>
      )}
      {loading ? (
        <ActivityIndicator size="small" color={textColorStyles[variant].color} />
      ) : (
        <Label style={[textColorStyles[variant], ...(Array.isArray(textStyle) ? textStyle : textStyle ? [textStyle] : [])]}>{children}</Label>
      )}
      {iconPosition === 'right' && icon && !loading && (
        <View style={iconContainerStyle}>{icon}</View>
      )}
    </TouchableOpacity>
  );
};

export default Button;