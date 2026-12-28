import { createNavigationContainerRef } from '@react-navigation/native';

// Shared ref so non-component code (push notification taps) can navigate.
export const navigationRef = createNavigationContainerRef<any>();

export function navigateToScreen(screen: string): void {
  if (!screen || !navigationRef.isReady()) return;
  try {
    navigationRef.navigate(screen);
  } catch {
    // Screen not mounted in the current stack (e.g. signed out) — ignore.
  }
}
