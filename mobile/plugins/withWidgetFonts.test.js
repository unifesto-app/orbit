// Run with `pnpm --filter @orbit/mobile test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addAppFont, addFontResource } from './withWidgetFonts.js';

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

// The few calls of the `xcode` package's project it uses; a target with no Resources phase, as expo-widgets leaves it.
const project = (phases) => {
  const target = { buildPhases: phases.map((comment) => ({ comment })) };
  const added = [];
  return {
    added,
    findTargetKey: (name) => (name === 'ExpoWidgetsTarget' ? 'T' : undefined),
    findPBXGroupKey: ({ name }) => (name === 'ExpoWidgetsTarget' ? 'G' : undefined),
    pbxNativeTargetSection: () => ({ T: target }),
    pbxResourcesBuildPhaseObj: () => ({}), // the app's own phase, when the target has none: not to be trusted
    addBuildPhase: (files, type, comment, to) => (added.push([type, to]), target.buildPhases.push({ comment })),
    addResourceFile: (file, { target: to }, group) => added.push([file, to, group]),
  };
};

test('the font goes in the extension’s own Resources phase, made once', () => {
  const p = project(['Sources', 'Frameworks']);
  addFontResource(p, 'Inverter-Bold.otf');
  assert.deepEqual(p.added, [['PBXResourcesBuildPhase', 'T'], ['Inverter-Bold.otf', 'T', 'G']]);
  addFontResource(p, 'Inverter-Bold.otf');
  assert.equal(p.added.filter(([type]) => type === 'PBXResourcesBuildPhase').length, 1);
});

test('no extension in the project fails loudly', () => {
  assert.throws(() => addFontResource(project([]), 'Inverter-Bold.otf', 'Other'), /no Other/);
});
