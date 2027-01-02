import type { ConfigContext, ExpoConfig } from 'expo/config';
import { withAndroidManifest, withDangerousMod, withXcodeProject } from 'expo/config-plugins';
import fs from 'node:fs';
import path from 'node:path';
import withWidgetFonts from '../mobile/plugins/withWidgetFonts.js';

// app.json holds the config, the widgets' too (src/widgets); this adds their font on iPhone, and Android's Firebase file (FCM push): app/google-services.json on the owner's
// Mac, or on EAS's servers, where that gitignored file isn't uploaded, the EAS file variable GOOGLE_SERVICES_JSON (its
// path). Expo's prebuild fails when android.googleServicesFile names a missing file, so it's set only when the file is
// there. The file is never committed (.gitignore).
const firebase = process.env.GOOGLE_SERVICES_JSON ?? path.join(import.meta.dirname, 'google-services.json');

// The apps Orbit may ask the phone about: WhatsApp, to share a seat there, and Event Partner, to open it. iPhone has them in
// app.json (LSApplicationQueriesSchemes, which its payment apps share); app.json has no key for Android's list, so it's
// written into the manifest here. Without it Android answers that neither is installed.
const ASKS = ['whatsapp', 'orbitlaunch'];
const withAsks = (config: ExpoConfig): ExpoConfig =>
  withAndroidManifest(config, (c) => {
    const { manifest } = c.modResults;
    manifest.queries = [
      ...(manifest.queries ?? []),
      { intent: ASKS.map((scheme) => ({ action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }], data: [{ $: { 'android:scheme': scheme } }] })) },
    ];
    return c;
  });

// The launch picture (app.json, expo-splash-screen) is the unlit wordmark, 240 wide as drawn. Android shows it through a
// circle 192 across, so there it's 144, which keeps its corners inside.
export default ({ config }: ConfigContext): ExpoConfig =>
  withWidgetFonts(
    withAsks({ ...(config as ExpoConfig), android: { ...config.android, ...(fs.existsSync(firebase) && { googleServicesFile: firebase }) } }),
    { withDangerousMod, withXcodeProject },
  );
