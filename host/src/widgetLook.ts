// The colours and the font both apps' widgets and Live Activities are drawn in: Iris for Event Partner, Indigo for Play
// Partner.
import { font } from '@orbit/mobile/theme';
import { alpha, palette } from '@orbit/tokens';

import { isStation } from './variant';
import type { Look } from './widgetCard';

export const look: Look = isStation
  ? {
      ground: palette.indigo, ink: palette.stone, dim: alpha(palette.stone, 0.8), fill: palette.lilac, track: alpha(palette.stone, 0.18), button: alpha(palette.charcoal, 0.62), label: palette.stone,
      walkin: palette.iris, free: alpha(palette.stone, 0.1), blocked: alpha(palette.stone, 0.26), face: font.num,
    }
  : {
      ground: palette.iris, ink: palette.charcoal, dim: alpha(palette.charcoal, 0.88), fill: palette.charcoal, track: alpha(palette.charcoal, 0.2), button: alpha(palette.charcoal, 0.84), label: palette.stone,
      walkin: alpha(palette.charcoal, 0.42), free: '', blocked: '', face: font.num,
    };
