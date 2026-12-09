import React from 'react';
import { Text, TextStyle } from 'react-native';

export type TypographyVariant =
  | 'headlineLg'
  | 'headlineMd'
  | 'titleMd'
  | 'bodyMd'
  | 'bodySm'
  | 'labelLg'
  | 'labelSm'
  | 'monoXs';

interface TypographyProps {
  variant?: TypographyVariant;
  children: React.ReactNode;
  style?: TextStyle | TextStyle[];
  testID?: string;
  numberOfLines?: number;
  ellipsizeMode?: 'head' | 'middle' | 'tail' | 'clip';
}

// Font: Source Sans 3 (fallback to system while font loads)
const FONT = undefined; // expo-font loads SourceSans3 — set when available

export const variantStyles: Record<TypographyVariant, TextStyle> = {
  headlineLg: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.28,
    color: '#111827',
  },
  headlineMd: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.22,
    color: '#111827',
  },
  titleMd: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: 0,
    color: '#111827',
  },
  bodyMd: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    letterSpacing: 0,
    color: '#111827',
  },
  bodySm: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    letterSpacing: 0.13,
    color: '#475569',
  },
  labelLg: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: 0.15,
    color: '#111827',
  },
  labelSm: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    letterSpacing: 0.24,
    color: '#111827',
  },
  monoXs: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '500',
    letterSpacing: 0.11,
    color: '#475569',
  },
};

export const Typography: React.FC<TypographyProps> = ({
  variant = 'bodyMd',
  children,
  style,
  testID,
  numberOfLines,
  ellipsizeMode,
}) => {
  const vs = variantStyles[variant] || variantStyles.bodyMd;
  return (
    <Text
      testID={testID}
      style={[vs, style]}
      numberOfLines={numberOfLines}
      ellipsizeMode={ellipsizeMode}
    >
      {children}
    </Text>
  );
};

// Convenience wrappers
export const Headline = (p: Omit<TypographyProps, 'variant'>) => (
  <Typography variant="headlineLg" {...p} />
);
export const HeadlineMd = (p: Omit<TypographyProps, 'variant'>) => (
  <Typography variant="headlineMd" {...p} />
);
export const Title = (p: Omit<TypographyProps, 'variant'>) => (
  <Typography variant="titleMd" {...p} />
);
export const Body = (p: Omit<TypographyProps, 'variant'>) => (
  <Typography variant="bodyMd" {...p} />
);
export const BodySm = (p: Omit<TypographyProps, 'variant'>) => (
  <Typography variant="bodySm" {...p} />
);
export const Label = (p: Omit<TypographyProps, 'variant'>) => (
  <Typography variant="labelLg" {...p} />
);
export const LabelSm = (p: Omit<TypographyProps, 'variant'>) => (
  <Typography variant="labelSm" {...p} />
);
export const Mono = (p: Omit<TypographyProps, 'variant'>) => (
  <Typography variant="monoXs" {...p} />
);

export default Typography;