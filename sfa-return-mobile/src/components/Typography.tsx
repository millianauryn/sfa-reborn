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

// Font: Inter, loaded in App.tsx. Weight is chosen by family file, not by
// fontWeight, because Android ignores fontWeight for custom fonts.
export const FONT = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};

export const variantStyles: Record<TypographyVariant, TextStyle> = {
  headlineLg: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: FONT.bold,
    letterSpacing: -0.24,
    color: '#111827',
  },
  headlineMd: {
    fontSize: 20,
    lineHeight: 26,
    fontFamily: FONT.bold,
    letterSpacing: -0.2,
    color: '#111827',
  },
  titleMd: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: FONT.semibold,
    letterSpacing: 0,
    color: '#111827',
  },
  bodyMd: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FONT.regular,
    letterSpacing: 0,
    color: '#111827',
  },
  bodySm: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: FONT.medium,
    letterSpacing: 0.13,
    color: '#475569',
  },
  labelLg: {
    fontSize: 15,
    lineHeight: 20,
    fontFamily: FONT.semibold,
    letterSpacing: 0.15,
    color: '#111827',
  },
  labelSm: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: FONT.semibold,
    letterSpacing: 0.24,
    color: '#111827',
  },
  monoXs: {
    fontSize: 11,
    lineHeight: 16,
    fontFamily: FONT.medium,
    letterSpacing: 0.11,
    fontVariant: ['tabular-nums'],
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