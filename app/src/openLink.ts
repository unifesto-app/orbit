// Every outside link in the app opens through this: the phone's own app or browser first, then Orbit's in-app browser
// (web links only), then a note. A bare Linking.openURL left an unhandled rejection and a dead tap (Sentry ORBIT-APP-2).
import { requireOptionalNativeModule } from 'expo';
import { Alert, Linking } from 'react-native';

import { openFirst, type Opener } from './opener';

// Loaded only when its native half is in this build, as in src/ways.ts.
/* eslint-disable @typescript-eslint/no-require-imports -- optional: a static import throws on a build without it */
const browser = requireOptionalNativeModule('ExpoWebBrowser') ? (require('expo-web-browser') as typeof import('expo-web-browser')) : null;
/* eslint-enable @typescript-eslint/no-require-imports */

const inApp: Opener = (url) => (browser && /^https?:/i.test(url) ? browser.openBrowserAsync(url) : Promise.reject(new Error('no in-app browser')));

export const openLink = (url: string) =>
  void openFirst(url, [(u) => Linking.openURL(u), inApp], () => Alert.alert('Couldn’t open the link', 'Try again in a moment.'));
