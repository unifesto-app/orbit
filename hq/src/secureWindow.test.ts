import assert from 'node:assert/strict';
import { test } from 'node:test';

import { secureWindow } from '../app.config.ts';

// MainActivity.onCreate as Expo SDK 58's prebuild writes it, expo-splash-screen's block included.
const main = `class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // @generated begin expo-splashscreen - expo prebuild (DO NOT MODIFY) sync-f3ff59a738c56c9a6119210cb55f0b613eb8b6af
    SplashScreenManager.registerOnActivity(this)
    // @generated end expo-splashscreen
    super.onCreate(null)
  }
}
`;

test('secureWindow sets FLAG_SECURE just before super.onCreate, once, and fails loudly without it', () => {
  const out = secureWindow(main);
  assert.ok(out.includes('    window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)\n    super.onCreate(null)'));
  assert.equal(secureWindow(out), out);
  assert.throws(() => secureWindow('class MainActivity : ReactActivity() {}'), /super\.onCreate/);
});
