// The widgets' colours and font, handed to every layout in its props. The tokens come by their path, not as
// @orbit/tokens: the build that puts the first look in the app (made.ts) follows only paths.
import { alpha, palette } from '../../../tokens/src/index';

export const look = {
  ground: palette.ink as string,
  text: palette.stone as string,
  dim: alpha(palette.stone, 0.78), // small words on Ink
  fill: alpha(palette.stone, 0.2), // a button
  line: alpha(palette.stone, 0.14), // a rule, and the first look's bars
  pill: alpha(palette.lilac, 0.2), // a change
  on: palette.lilac as string, // today's bar
  off: alpha(palette.lilac, 0.34), // the days before
  clear: alpha(palette.shade, 0),
  // Titles and numbers on iPhone, from the theme in widgets.ts (mobile/plugins/withWidgetFonts.js puts it in the widgets);
  // the first look has no words, and Android always has the phone's own.
  face: '',
};
export type Look = typeof look;
