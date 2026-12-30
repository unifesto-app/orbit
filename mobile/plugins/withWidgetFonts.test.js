// Run with `pnpm --filter @orbit/mobile test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addAppFont } from './withWidgetFonts.js';

// The shape of the Info.plist expo-widgets 58 writes for its target.
const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
	<key>NSExtension</key>
	<dict>
		<key>NSExtensionPointIdentifier</key>
		<string>com.apple.widgetkit-extension</string>
	</dict>
	<key>CFBundleVersion</key>
	<string>1</string>
</dict>
</plist>
`;

test('names the font once, in the outer dict', () => {
  const out = addAppFont(PLIST, 'Inverter-Bold.otf');
  assert.ok(out.endsWith('\t<key>UIAppFonts</key>\n\t<array>\n\t\t<string>Inverter-Bold.otf</string>\n\t</array>\n</dict>\n</plist>\n'));
  assert.equal(out.split('Inverter-Bold.otf').length, 2);
  assert.ok(out.startsWith(PLIST.slice(0, PLIST.lastIndexOf('</dict>'))), 'the rest is untouched');
});

test('running it again changes nothing', () => {
  const once = addAppFont(PLIST, 'Inverter-Bold.otf');
  assert.equal(addAppFont(once, 'Inverter-Bold.otf'), once);
});

test('fails loudly on a plist with other fonts, or none at all', () => {
  assert.throws(() => addAppFont(PLIST.replace('<key>CFBundleVersion</key>', '<key>UIAppFonts</key>'), 'Inverter-Bold.otf'), /other fonts/);
  assert.throws(() => addAppFont('', 'Inverter-Bold.otf'), /no <\/dict>/);
});
