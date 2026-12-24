// What the event and host pages share (owner, 24 Dec 2026): the poster or banner whole and sharp, the open poster's colour
// behind the top of a tablet's page, and where a tablet's page starts.
import { alpha } from '@orbit/tokens';
import { Image, type ImageSourcePropType, StyleSheet, View } from 'react-native';

import { TOP } from './rows';
import { darkInkOn, space } from './theme';

export const PAGE_TOP = TOP + space.big; // a tablet page's start, under the back bar, after the top safe area
export const GUTTER = 48; // between landscape's fixed column and what scrolls beside it
const BAND = 420;
const CORNER = 16;

/** A poster (4:3, or 3:4 with `tall`) `width` wide, never cropped: from the very top edge to edge on the phone, `rounded`
 * on a tablet. `edge`, its colour, fills in while it loads. */
export function PagePoster({ source, edge, label, width, tall = false, rounded }: { source: ImageSourcePropType; edge: string; label: string; width: number; tall?: boolean; rounded: boolean }) {
  return (
    <Image
      source={source}
      resizeMode="cover"
      style={[{ width, height: tall ? (width * 4) / 3 : (width * 3) / 4, backgroundColor: edge }, rounded && styles.rounded]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
    />
  );
}

/** A tablet's: the poster's colour (#rrggbb) from the top of the page, gone by 420, as behind Home's carousel. The title
 * is over it, so a colour too bright for Stone text is only a hint. */
export function Band({ edge }: { edge: string }) {
  const full = darkInkOn(edge) ? 0.25 : 1;
  return <View style={[styles.band, { backgroundImage: `linear-gradient(180deg, ${alpha(edge, full)} 0%, ${alpha(edge, 0.7 * full)} 55%, ${alpha(edge, 0)} 100%)` }]} />;
}

const styles = StyleSheet.create({
  rounded: { borderCurve: 'continuous', borderRadius: CORNER },
  band: { position: 'absolute', top: 0, left: 0, right: 0, height: BAND, pointerEvents: 'none' },
});
