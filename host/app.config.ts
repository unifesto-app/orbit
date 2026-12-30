import type { ExpoConfig } from 'expo/config';
import { withDangerousMod, withXcodeProject } from 'expo/config-plugins';
import fs from 'node:fs';
import path from 'node:path';
import withWidgetFonts from '../mobile/plugins/withWidgetFonts.js';
import { variants } from './variants.ts';

// Without APP_VARIANT (Xcode's fingerprint step, expo-doctor, a bare `expo config`), the variant ios/ was prebuilt for.
const xcodeEnv = path.join(import.meta.dirname, 'ios/.xcode.env');
const key = process.env.APP_VARIANT || (fs.existsSync(xcodeEnv) ? /^export APP_VARIANT=(\w+)$/m.exec(fs.readFileSync(xcodeEnv, 'utf8'))?.[1] : undefined);
if (!key || !Object.hasOwn(variants, key)) {
  throw new Error(`APP_VARIANT must be one of ${Object.keys(variants).join(', ')} (got ${key ? `"${key}"` : 'nothing'})`);
}
const v = variants[key as keyof typeof variants];
// Android's Firebase file (FCM push): host/google-services.json on the owner's Mac, or on EAS's servers, where that
// gitignored file isn't uploaded, the EAS file variable GOOGLE_SERVICES_JSON (its path). One file holds every app,
// matched by package name. Prebuild fails when googleServicesFile names a missing file, so it's set only when the file
// is there. Never committed (.gitignore).
const firebase = process.env.GOOGLE_SERVICES_JSON ?? path.join(import.meta.dirname, 'google-services.json');

// The home and lock screen widgets (src/widgets.ts): Events and Door in Event Partner, Today in Play Partner. The app's id
// and the extension's (`<id>.ExpoWidgetsTarget`) both need the App Group `group.<id>` in Apple's portal.
// - iPhone: one widget, every size. Edit Widget picks the host or venue; its list comes from the app (iOS 17).
// - Android: a widget a size, as its layouts aren't told theirs; no lock screen ones there.
const LOCK = ['accessoryInline', 'accessoryRectangular', 'accessoryCircular'];
const sized = (name: string, displayName: string, description: string, what: string, families: string[], short: boolean): object[] => {
  const cells = (w: number, h: number) => ({ minWidth: w * 70 - 30, minHeight: h * 70 - 30, targetCellWidth: w, targetCellHeight: h, resizeMode: 'none' });
  const parameters = { host: { title: what, type: 'enum', dynamic: true, values: [{ name: 'As in the app', value: 'App' }], default: 'App' } };
  return [
    { name, displayName, description, ios: { supportedFamilies: [...families, ...LOCK], configuration: { title: displayName, parameters } }, android: cells(2, 2) },
    { name: `${name}Wide`, displayName: `${displayName}, wide`, description, ios: null, android: cells(4, 2) },
    ...(short ? [{ name: `${name}Short`, displayName: `${displayName}, short`, description, ios: null, android: cells(2, 1) }] : []),
  ];
};
const widgets: [string, object] = [
  'expo-widgets',
  {
    groupIdentifier: `group.${v.id}`,
    enableAndroid: true,
    enablePushNotifications: true, // a push token for each Live Activity (src/liveActivity.ts)
    widgets:
      key === 'launch'
        ? [
            ...sized('Events', 'Events', 'What’s sold, and who’s in once the door is open.', 'Host', ['systemSmall', 'systemMedium', 'systemLarge'], false),
            ...sized('Door', 'Door', 'How many are in, and a tap to scan.', 'Host', ['systemSmall', 'systemMedium'], true),
          ]
        : sized('Today', 'Today', 'What’s free now, and who’s next.', 'Venue', ['systemSmall', 'systemMedium', 'systemLarge'], true),
  },
];
// The long-press menu's pictures on Android (src/widgets.ts sets its lines); iPhone uses its own symbols.
const MENU = key === 'launch' ? ['scan', 'find', 'plus', 'inbox', 'money', 'day', 'chat'] : ['scan', 'walkin', 'block', 'day'];
const menuIcons = Object.fromEntries(MENU.map((k) => [`menu_${k}`, { foregroundImage: `./assets/menu/${k}.png`, backgroundColor: '#DFDAD7' }]));

const config: ExpoConfig = {
  name: v.label, // the home-screen name; the stores' full name is set in App Store Connect and Play Console
  slug: 'orbit-host',
  version: '1.0.0',
  platforms: ['ios', 'android'],
  orientation: 'portrait',
  icon: `./assets/icons/${key}.png`, // the or/bit brand set (30 Dec 2026), docs/context/artifacts/orbit-brand-set/export.py
  userInterfaceStyle: 'dark',
  backgroundColor: '#121215', // the window behind React Native, so launch never flashes white or black
  scheme: v.scheme,
  ios: {
    supportsTablet: false,
    bundleIdentifier: v.id,
    appleTeamId: '9AH3Z5C5DH',
    infoPlist: { ITSAppUsesNonExemptEncryption: false },
    // App Attest, so a code send proves it comes from one of Orbit's host apps (api/src/auth/proof.ts); every one signs
    // in. Each App ID needs App Attest turned on in Apple's portal, or the build won't sign.
    // Push (src/push.tsx): production APNs, as every build ships from TestFlight or the App Store and the APNs key is
    // Production-only. Each App ID needs the Push Notifications capability too.
    entitlements: { 'com.apple.developer.devicecheck.appattest-environment': 'production', 'aps-environment': 'production' },
  },
  android: {
    package: v.id,
    ...(fs.existsSync(firebase) && { googleServicesFile: firebase }),
    adaptiveIcon: {
      foregroundImage: `./assets/icons/${key}-android.png`,
      monochromeImage: `./assets/icons/${key}-android-mono.png`,
      // the iOS icon's ground, Iris for Event Partner and Pearl for Play Partner; the flat colour is only the fallback
      backgroundImage: `./assets/icons/${key}-android-ground.png`,
      backgroundColor: key === 'launch' ? '#8E7ECF' : '#F5EEE0',
    },
  },
  plugins: [
    'expo-router',
    'expo-font',
    ['expo-splash-screen', { backgroundColor: '#121215' }], // plain Charcoal, which src/splash.ts's splash starts on
    'expo-secure-store', // the sign-in's Keychain (src/session.ts); on Android, kept out of backups
    ['expo-notifications', { color: '#8e7ecf', defaultChannel: 'default' }], // push (src/push.tsx); Iris, as the Orbit app's
    // The ticket scanner (host apps plan, decision 16). Camera only: no microphone on either platform. The full name, not
    // $(PRODUCT_NAME): that's the Xcode target's, squashed from the label ("PlayPartner").
    ['expo-camera', { cameraPermission: `${v.name} uses the camera to scan tickets.`, microphonePermission: false, recordAudioAndroid: false }],
    // Event posters and 4:3s in Event Partner's editor (src/app/edit.tsx), a venue's logo in Play Partner (src/app/host.tsx):
    // the photo library only, no camera or microphone.
    ['expo-image-picker', { photosPermission: `${v.name} uses your photos for ${key === 'station' ? 'your venue’s logo' : 'event posters'}.`, microphonePermission: false }],
    widgets,
    ['expo-quick-actions', { androidIcons: menuIcons }],
  ],
  owner: 'unifesto-app',
  // One EAS project for every variant; its remote build numbers are kept per bundle id (eas.json autoIncrement).
  extra: { eas: { projectId: '172dbc1f-e98f-40fa-96cc-7380626c25e2' } },
};

// Xcode's build phases re-read this config (expo-constants, the Release bundle) and source ios/.xcode.env first, so
// the prebuilt variant goes there: a Run or Archive from Xcode then builds that app without APP_VARIANT in its env.
// ponytail: iOS only; Gradle needs the same when Android builds start.
export default withDangerousMod(withWidgetFonts(config, { withDangerousMod, withXcodeProject }), [
  'ios',
  (cfg) => {
    const file = path.join(cfg.modRequest.platformProjectRoot, '.xcode.env');
    const line = `export APP_VARIANT=${key}`;
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter((l) => !l.startsWith('export APP_VARIANT='));
    fs.writeFileSync(file, `${lines.join('\n').trimEnd()}\n${line}\n`);
    return cfg;
  },
]);
