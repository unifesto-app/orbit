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
  face: 'Inverter-Bold', // titles and numbers on iPhone (mobile/plugins/withWidgetFonts.js); Android draws its own font
};
export type Look = typeof look;
