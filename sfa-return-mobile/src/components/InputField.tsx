import React, { forwardRef } from 'react';
import {
  TextInput,
  TextInputProps,
  View,
  Text,
  ViewStyle,
  TextStyle,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { themeColors } from '../hooks/useTheme';
import { FONT } from './Typography';

export type InputVariant = 'default' | 'with-icon' | 'error' | 'disabled';

interface InputFieldProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  variant?: InputVariant;
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
  errorMessage?: string;
  helperText?: string;
  onIconPress?: () => void;
  containerStyle?: ViewStyle;
  inputStyle?: TextStyle;
  labelStyle?: TextStyle;
  testID?: string;
}

export const InputField = forwardRef<any, InputFieldProps>(
  (
    {
      label,
      variant = 'default',
      icon,
      iconPosition = 'right',
      errorMessage,
      helperText,
      onIconPress,
      containerStyle,
      inputStyle,
      labelStyle,
      testID,
      editable = true,
      ...props
    },
    ref
  ) => {
    const isError = variant === 'error' || !!errorMessage;
    const isDisabled = variant === 'disabled' || !editable;

    const borderColor = isError
      ? themeColors.error
      : themeColors.outlineVariant;

    return (
      <View style={[styles.container, containerStyle]} testID={testID}>
        {label ? (
          <Text style={[styles.label, isError && { color: themeColors.error }, labelStyle]}>
            {label}
          </Text>
        ) : null}
        <View
          style={[
            styles.inputContainer,
            { borderColor },
            iconPosition === 'left' && icon ? { paddingLeft: 44 } : {},
            iconPosition === 'right' && icon ? { paddingRight: 44 } : {},
          ]}
        >
          {iconPosition === 'left' && icon && (
            <View style={styles.iconLeft} pointerEvents="none">
              {icon}
            </View>
          )}
          <TextInput
            ref={ref}
            editable={!isDisabled}
            placeholderTextColor={themeColors.outline}
            style={[styles.input, inputStyle]}
            {...props}
          />
          {iconPosition === 'right' && icon && (
            <TouchableOpacity
              style={styles.iconRight}
              onPress={onIconPress}
              disabled={!onIconPress}
            >
              {icon}
            </TouchableOpacity>
          )}
        </View>
        {errorMessage ? (
          <Text style={styles.error}>{errorMessage}</Text>
        ) : helperText ? (
          <Text style={styles.helper}>{helperText}</Text>
        ) : null}
      </View>
    );
  }
);

InputField.displayName = 'InputField';

const styles = StyleSheet.create({
  container: {
    width: '100%' as const,
    gap: 4,
  },
  label: {
    fontFamily: FONT.semibold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.24,
    color: themeColors.onSurface,
  },
  inputContainer: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: themeColors.surface,
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 48,
  },
  input: {
    flex: 1,
    fontFamily: FONT.regular,
    fontSize: 14,
    lineHeight: 20,
    color: themeColors.onSurface,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  iconLeft: {
    position: 'absolute' as const,
    left: 0,
    top: 0,
    bottom: 0,
    width: 44,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
  },
  iconRight: {
    position: 'absolute' as const,
    right: 8,
    top: 0,
    bottom: 0,
    width: 36,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
  },
  error: {
    fontFamily: FONT.medium,
    fontSize: 11,
    lineHeight: 16,
    color: themeColors.error,
    marginTop: 2,
  },
  helper: {
    fontFamily: FONT.regular,
    fontSize: 11,
    lineHeight: 16,
    color: themeColors.onSurfaceVariant,
    marginTop: 2,
  },
});

export default InputField;