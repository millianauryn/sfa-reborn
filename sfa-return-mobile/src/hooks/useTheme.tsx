import React from 'react';
import { useColorScheme } from 'react-native';

// Full color set: light theme + brand colors (only theme per design spec — no dark mode)
export const themeColors = {
  primary: '#111827',
  onPrimary: '#FFFFFF',
  primaryContainer: '#293040',
  onPrimaryContainer: '#FFFFFF',
  surface: '#F8FAFC',
  surfaceContainer: '#FFFFFF',
  surfaceContainerLow: '#F1F5F9',
  onSurface: '#111827',
  onSurfaceVariant: '#475569',
  outline: '#94A3B8',
  outlineVariant: '#E2E8F0',
  error: '#BA1A1A',
  onError: '#FFFFFF',
  // Brand colors
  obsidianCharcoal: '#111827',
  signalGreen: '#16A34A',
  signalGreenText: '#006E2D',
  signalGreenBg: '#F6FFF1',
  electricLime: '#84CC16',
  amberSync: '#D97706',
  amberSyncText: '#92400E',
  amberSyncBg: '#FFFBEB',
  crimsonRed: '#DC2626',
  crimsonRedText: '#991B1B',
  crimsonRedBg: '#FEF2F2',
  enterpriseBlue: '#1E40AF',
  enterpriseBlueBg: '#EFF6FF',
  mapBuildingTop: '#E2E8F0',
  mapBuildingSide: '#CBD5E1',
  mapBuildingDark: '#94A3B8',
};

export type ThemeColors = typeof themeColors;

const ThemeContext = React.createContext<{
  colors: ThemeColors;
  isDark: boolean;
}>({
  colors: themeColors,
  isDark: false,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Force light theme per design spec
  return (
    <ThemeContext.Provider value={{ colors: themeColors, isDark: false }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = React.useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}

export default ThemeProvider;