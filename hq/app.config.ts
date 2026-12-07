import type { ConfigContext, ExpoConfig } from 'expo/config';
import fs from 'node:fs';
import path from 'node:path';

// app.json holds the config; this only adds Android's Firebase file (FCM push, src/push.tsx): hq/google-services.json on
// the owner's Mac, or on EAS's servers, where that gitignored file isn't uploaded, the EAS file variable
// GOOGLE_SERVICES_JSON (its path). Expo's prebuild fails when android.googleServicesFile names a missing file, so it's
// set only when the file is there. The file is never committed (.gitignore).
const firebase = process.env.GOOGLE_SERVICES_JSON ?? path.join(import.meta.dirname, 'google-services.json');

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  android: { ...config.android, ...(fs.existsSync(firebase) && { googleServicesFile: firebase }) },
});
