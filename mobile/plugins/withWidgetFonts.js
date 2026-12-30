import fs from 'node:fs';
import path from 'node:path';

// Puts Inverter in the iOS widget extension. A widget is a target of its own, so it can't see the app's fonts, and
// expo-widgets has no font option. The font is copied beside the target's files, added to its resources and named in its
// Info.plist (UIAppFonts). Android has no part here: Glance draws the phone's own font only.
// Expo runs the mods added last first, so call this on the config itself (app.config.ts), not from `plugins`: those are
// applied later, and expo-widgets has then made the target by the time these run.
const TARGET = 'ExpoWidgetsTarget'; // expo-widgets' own name for it
const FONT = 'Inverter-Bold.otf'; // PostScript name Inverter-Bold, which the layouts ask for
const SOURCE = path.join(import.meta.dirname, '../../tokens/fonts', FONT);

/** The Info.plist naming `font` in UIAppFonts. Running it again changes nothing; one with its own UIAppFonts fails loudly. */
export function addAppFont(plist, font) {
  const entry = `\t<key>UIAppFonts</key>\n\t<array>\n\t\t<string>${font}</string>\n\t</array>\n`;
  if (plist.includes(entry)) return plist;
  if (plist.includes('<key>UIAppFonts</key>')) throw new Error('withWidgetFonts: the Info.plist already lists other fonts');
  const end = plist.lastIndexOf('</dict>');
  if (end < 0) throw new Error('withWidgetFonts: no </dict> in the Info.plist');
  return plist.slice(0, end) + entry + plist.slice(end);
}

/** The font in the target's group and its Resources phase, which expo-widgets makes only for translated strings. */
export function addFontResource(project, font, targetName = TARGET) {
  const target = project.findTargetKey(targetName);
  const group = project.findPBXGroupKey({ name: targetName });
  if (!target || !group) throw new Error(`withWidgetFonts: no ${targetName} in the Xcode project`);
  // Read from the target itself: pbxResourcesBuildPhaseObj falls back to the app's phase when a target has none.
  const has = project.pbxNativeTargetSection()[target].buildPhases.some((p) => p.comment === 'Resources');
  if (!has) project.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', target);
  project.addResourceFile(font, { target }, group); // does nothing when it's there already
  return project;
}

// `mods`: withDangerousMod and withXcodeProject from expo/config-plugins, handed in as this package has no expo of its own.
export default function withWidgetFonts(config, { withDangerousMod, withXcodeProject }) {
  const copied = withDangerousMod(config, [
    'ios',
    (cfg) => {
      const dir = path.join(cfg.modRequest.platformProjectRoot, TARGET);
      const plist = path.join(dir, 'Info.plist');
      fs.copyFileSync(SOURCE, path.join(dir, FONT));
      fs.writeFileSync(plist, addAppFont(fs.readFileSync(plist, 'utf8'), FONT));
      return cfg;
    },
  ]);
  return withXcodeProject(copied, (cfg) => {
    addFontResource(cfg.modResults, FONT);
    return cfg;
  });
}
