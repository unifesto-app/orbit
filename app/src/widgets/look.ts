// The widgets' colours and font, handed to every layout in its props. The tokens come by their path, not as
// @orbit/tokens: the build that puts the first look in the app (made.ts) follows only paths.
import { alpha, palette, role } from '../../../tokens/src/index';

export const look = {
  ground: palette.charcoal as string,
  text: palette.stone as string,
  dim: role.text2 as string, // small words on Charcoal
  fill: role.line as string, // a button on Charcoal
  paper: palette.pearl as string, // a ticket's
  ink: palette.charcoal as string,
  inkDim: role.paper2 as string,
  inkFill: alpha(palette.charcoal, 0.88), // a button on Pearl
  tear: alpha(palette.charcoal, 0.28),
  shade: alpha(palette.shade, 0.82), // under the words on a picture
  clear: alpha(palette.shade, 0),
  bar: alpha(palette.stone, 0.14), // the first look's
  // Titles and numbers on iPhone, from the theme in widgets.ts (mobile/plugins/withWidgetFonts.js puts it in the widgets);
  // the first look has the phone's own, as Android always does.
  face: '',
};
export type Look = typeof look;

/** The Live Activity's, spread flat into its props beside the card's. On iPhone only. */
export const liveLook = {
  ground: alpha(palette.charcoal, 0.94),
  text: palette.stone as string,
  dim: role.text2 as string,
  fill: role.line as string,
  accent: role.accent as string, // the bar
  face: '',
};
export type LiveLook = typeof liveLook;
