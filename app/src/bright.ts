// Full brightness while a ticket's QR is on screen, so it scans at the gate, and what it was the moment the page is left
// or the app goes to the background. Android turns up this app's window only, which needs no permission (app.json blocks
// the settings one expo-brightness would add); iOS has one brightness, read first and put back.
import { requireOptionalNativeModule } from 'expo';
import { useIsFocused } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

import { dimmer } from './dimmer';

// Loaded only when its native half is in this build, as in src/openLink.ts.
/* eslint-disable @typescript-eslint/no-require-imports -- optional: a static import throws on a build without it */
const screen = requireOptionalNativeModule('ExpoBrightness') ? (require('expo-brightness') as typeof import('expo-brightness')) : null;
/* eslint-enable @typescript-eslint/no-require-imports */

const android = Platform.OS === 'android';
const bright =
  screen &&
  dimmer({
    read: () => (android ? Promise.resolve(0) : screen.getBrightnessAsync()), // Android goes back to the phone's own
    full: () => screen.setBrightnessAsync(1),
    back: (was) => (android ? screen.restoreSystemBrightnessAsync() : screen.setBrightnessAsync(was)),
  });

const onChange = (fn: () => void) => {
  const sub = AppState.addEventListener('change', fn);
  return () => sub.remove();
};
const isActive = () => AppState.currentState === 'active';

export function useBright(on: boolean) {
  const focused = useIsFocused();
  const active = useSyncExternalStore(onChange, isActive);
  const lit = on && focused && active;
  useEffect(() => {
    if (!lit || !bright) return;
    void bright(true);
    return () => void bright(false);
  }, [lit]);
}
