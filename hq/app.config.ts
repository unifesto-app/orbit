import type { ConfigContext, ExpoConfig } from 'expo/config';
import { withDangerousMod, withMainActivity, withXcodeProject } from 'expo/config-plugins';
import fs from 'node:fs';
import path from 'node:path';
import withWidgetFonts from '../mobile/plugins/withWidgetFonts.js';

// app.json holds the config, the widgets' too (src/widgets); this adds their font on iPhone, and Android's Firebase file
// (FCM push, src/push.tsx): hq/google-services.json on the owner's Mac, or on EAS's servers, where that gitignored file
// isn't uploaded, the EAS file variable GOOGLE_SERVICES_JSON (its path). Expo's prebuild fails when android.googleServicesFile names a missing file, so it's
// set only when the file is there. The file is never committed (.gitignore).
const firebase = process.env.GOOGLE_SERVICES_JSON ?? path.join(import.meta.dirname, 'google-services.json');

// Android's recents picture of HQ shows no staff data: FLAG_SECURE on the window, set in MainActivity.onCreate before
// anything draws and again whenever Android makes the screen anew. JS can be too late for that picture, which is why
// the JS cover is for iOS. It also blocks screenshots and screen recording of HQ on Android (owner's call, 7 Dec 2026).
// A native change: it reaches phones only in a new build. An unexpected MainActivity fails the prebuild loudly.
export function secureWindow(src: string): string {
  if (src.includes('FLAG_SECURE')) return src; // prebuild without --clean runs on its own output
  const at = /^([ \t]*)super\.onCreate\(/m.exec(src);
  if (!at) throw new Error('hq/app.config.ts: no super.onCreate( in MainActivity.kt to set FLAG_SECURE before');
  return `${src.slice(0, at.index)}${at[1]}window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)\n${src.slice(at.index)}`;
}

// Posters and App content images come from the system photo picker, which needs no permission on Android. The image
// picker's and file system's own manifests still ask for the camera and the old storage permissions, and Play's photo
// and video policy flags storage and media access, so they're blocked here; the plugin blocks the camera and microphone.
const BLOCKED = [
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
  'android.permission.READ_MEDIA_IMAGES',
  'android.permission.READ_MEDIA_VIDEO',
];

export default ({ config }: ConfigContext): ExpoConfig =>
  withMainActivity(
    withWidgetFonts(
      {
        ...(config as ExpoConfig),
        android: {
          ...config.android,
          ...(fs.existsSync(firebase) && { googleServicesFile: firebase }),
          blockedPermissions: [...(config.android?.blockedPermissions ?? []), ...BLOCKED],
        },
        plugins: [
          ...(config.plugins ?? []),
          // The photo library only: no camera or microphone on either platform.
          [
            'expo-image-picker',
            { photosPermission: 'Orbit HQ uses your photos for posters and App content images.', cameraPermission: false, microphonePermission: false },
          ],
        ],
      },
      { withDangerousMod, withXcodeProject },
    ),
    (c) => {
      if (c.modResults.language !== 'kt') throw new Error('hq/app.config.ts: MainActivity is not Kotlin; FLAG_SECURE line not added');
      c.modResults.contents = secureWindow(c.modResults.contents);
      return c;
    },
  );
