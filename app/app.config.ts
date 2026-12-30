import type { ConfigContext, ExpoConfig } from 'expo/config';
import { withDangerousMod, withXcodeProject } from 'expo/config-plugins';
import fs from 'node:fs';
import path from 'node:path';
import withWidgetFonts from '../mobile/plugins/withWidgetFonts.js';

// app.json holds the config, the widgets' too (src/widgets); this adds their font on iPhone, and Android's Firebase file (FCM push): app/google-services.json on the owner's
// Mac, or on EAS's servers, where that gitignored file isn't uploaded, the EAS file variable GOOGLE_SERVICES_JSON (its
// path). Expo's prebuild fails when android.googleServicesFile names a missing file, so it's set only when the file is
// there. The file is never committed (.gitignore).
const firebase = process.env.GOOGLE_SERVICES_JSON ?? path.join(import.meta.dirname, 'google-services.json');

export default ({ config }: ConfigContext): ExpoConfig =>
  withWidgetFonts(
    { ...(config as ExpoConfig), android: { ...config.android, ...(fs.existsSync(firebase) && { googleServicesFile: firebase }) } },
    { withDangerousMod, withXcodeProject },
  );
