// The one Photo part (APP53 S01). A photo is 4:3, a 3:4 poster whole, or square, and nothing is written on it. With none,
// the host's initials stand in its place. Two looks stand on it: the Event page's, whose edge colours run on and fade
// (EventPhoto), and a pass's or ticket's, which fades into its colour (FadedPhoto). `over` takes the colour out. Screens
// never draw these effects themselves, so a phone that can't do one changes this file alone: `npx expo start`, then /look.
import { alpha, palette } from '@orbit/tokens';
import { Fragment, type ReactNode } from 'react';
import { Image, type ImageSourcePropType, Platform, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { RESOLUTION } from '../theme';
import { corner, fade, fill, type Tone, tone } from './sizes';

const RATIO = { wide: 4 / 3, tall: 3 / 4, square: 1 } as const;
export type Shape = keyof typeof RATIO;
/** An event's picture: `shape` is the picture's own. Null, and the host's `initials` stand there. */
export type Picture = { source: ImageSourcePropType | null; shape?: Shape; initials: string };

// Android blends from version 10 (API 29). Before it a blended layer is drawn as it is, over the photo, so it's left out: a
// finished ticket's photo is then only darker, and a live one's fades without taking the colour first.
const BLENDS = Platform.OS !== 'android' || Platform.Version >= 29;

// Without colour: a grey layer whose blend takes the colour out, as iPhone's React Native has no greyscale filter, then
// black at 30% to darken it as drawn. Its parent is isolated, so nothing behind the photo is touched.
function NoColour() {
  return (
    <>
      {BLENDS && <View style={[StyleSheet.absoluteFill, styles.grey]} />}
      <View style={[StyleSheet.absoluteFill, styles.dim]} />
    </>
  );
}

function Initials({ text, size, on = 'iris', over = false, style }: { text: string; size: number; on?: Tone; over?: boolean; style?: StyleProp<ViewStyle> }) {
  const paint = over ? { fill: NO_PHOTO_OVER, text: palette.charcoal } : tone[on];
  return (
    <View style={[StyleSheet.absoluteFill, styles.centre, { backgroundColor: paint.fill }, style]}>
      <Text allowFontScaling={false} accessible={false} importantForAccessibility="no" style={[styles.initials, { color: paint.text, fontSize: size, lineHeight: size * 1.1 }]}>
        {text.toLowerCase()}
      </Text>
    </View>
  );
}

/** A photo in its own shape, as wide as what it's in. `label` is for a screen reader; without one it's passed over. */
export function Photo({ picture: p, shape = p.shape ?? 'wide', label, over = false, round = corner.photo, on, mark = 64, style }: {
  picture: Picture;
  shape?: Shape;
  label?: string;
  over?: boolean;
  round?: number;
  on?: Tone; // the initials' colour
  mark?: number; // and their size
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[styles.photo, { aspectRatio: RATIO[shape], borderRadius: round }, style]}
      accessible={!!label}
      accessibilityRole={label ? 'image' : undefined}
      accessibilityLabel={label}>
      {p.source ? <Image source={p.source} resizeMode="cover" style={styles.whole} /> : <Initials text={p.initials} size={mark} on={on} over={over} />}
      {over && p.source && <NoColour />}
    </View>
  );
}

/** A pass's or a ticket's photo: it fades into `on` from 40% down, and is gone at the foot. `focus` is how far down the
 * photo to look when it's taller than its room (0 to 1). */
export function FadedPhoto({ picture: p, on, width, height, focus = 0.3 }: { picture: Picture; on: Tone; width: number; height: number; focus?: number }) {
  const over = on === 'over';
  const colour = tone[on].fill;
  return (
    <View style={[styles.photo, { width, height }]}>
      {p.source ? (
        <Image source={p.source} resizeMode="cover" style={[styles.free, fill(width, height, RATIO[p.shape ?? 'wide'], focus)]} />
      ) : (
        <Initials text={p.initials} size={84} over={over} style={styles.raised} />
      )}
      {over && p.source && <NoColour />}
      {/* The photo takes the ticket's colour before it goes, so a bright one never leaves a dirty band. */}
      {BLENDS && <View style={[StyleSheet.absoluteFill, styles.tint, { backgroundImage: `linear-gradient(180deg, ${fade(colour, 0, 1, (t) => `${44 + t * 38}%`)})` }]} />}
      <View style={[StyleSheet.absoluteFill, { backgroundImage: `linear-gradient(180deg, ${fade(colour, 0, 1, (t) => `${40 + t * 60}%`, 12)})` }]} />
    </View>
  );
}

/** A pass with no picture: the host's initials, big, in the pass's own colours, a little darker at its top. */
export function BigInitials({ text, on, width, height }: { text: string; on: Tone; width: number; height: number }) {
  return (
    <View style={{ width, height }}>
      <Initials text={text} size={150} on={on} />
      <View style={[StyleSheet.absoluteFill, { backgroundImage: `linear-gradient(180deg, ${alpha(palette.charcoal, 0.2)}, ${alpha(palette.charcoal, 0)})` }]} />
    </View>
  );
}

const RUN = 64; // how far the colours run on under the Event photo
const UNDER = 36; // how far the page's words come up over them
const STRETCH = 40; // an edge row, made this many times as tall
// The edge row is hardly blurred where it leaves the photo, so no line shows, and more the further it runs: `at` points
// away from the photo, `blur` along the row.
const SOFTER = [[0, 1], [2, 2], [4, 3], [7, 5], [11, 7], [16, 10], [22, 14], [30, 20]] as const;
const SOFTEST = [[0, 20]] as const;
// Each blurred copy is drawn this much smaller and scaled back up, so all of them take less memory than the photo does.
const TINY = 4;

/** The Event page's photo: whole, `width` wide, `top` down from the top of the page. Only the colours along its top and
 * bottom edge run on, behind the clock and down into the ground, and at its sides where the `page` is wider. The page's
 * words start `UNDER` up from the foot of this. */
export function EventPhoto({ picture: p, width, page = width, left = (page - width) / 2, top, label, over = false }: {
  picture: Picture;
  width: number;
  page?: number;
  left?: number;
  top: number;
  label: string;
  over?: boolean;
}) {
  const shape = p.shape ?? 'wide';
  const height = Math.round(width / RATIO[shape]);
  const whole = top + height + RUN;
  const right = page - left - width;
  const column = { picture: p, width, height, top, over };
  const down = [fade(palette.charcoal, 1, 0, (t) => `${t * (top + 6)}px`, 12), fade(palette.charcoal, 0, 1, (t) => `${top + height - 28 + t * (RUN + 28)}px`, 12)].join(', ');
  return (
    <View style={[styles.event, { width: page, height: whole }]} accessible accessibilityRole="image" accessibilityLabel={label}>
      {left > 0 && <Side side="left" room={left} width={width} height={whole}><Column {...column} soft /></Side>}
      {right > 0 && <Side side="right" room={right} width={width} height={whole}><Column {...column} soft /></Side>}
      <View style={[styles.free, { left, top: 0, width, height: whole }]}><Column {...column} /></View>
      <View style={[StyleSheet.absoluteFill, { backgroundImage: `linear-gradient(180deg, ${down})` }]} />
    </View>
  );
}

// The photo with its two runs of colour, as tall as the whole part. `soft` is the one that's stretched sideways: colours
// are all that's left of it, so it's blurred and takes fewer pictures.
function Column({ picture: p, width, height, top, over, soft = false }: { picture: Picture; width: number; height: number; top: number; over: boolean; soft?: boolean }) {
  const foot = top + height;
  return (
    <>
      {(soft ? SOFTEST : SOFTER).map(([at, blur]) => (
        <Fragment key={blur}>
          <Run picture={p} from="top" blur={blur} width={width} height={height} style={{ top: 0, height: top - at }} />
          <Run picture={p} from="bottom" blur={blur} width={width} height={height} style={{ top: foot + at, height: RUN - at }} />
        </Fragment>
      ))}
      <View style={[styles.free, { top, left: 0, width, height }]}>
        {p.source ? <Image source={p.source} resizeMode="cover" blurRadius={soft ? 6 : undefined} style={styles.whole} /> : <Initials text={p.initials} size={150} over={over} />}
      </View>
      {over && p.source && <NoColour />}
    </>
  );
}

// One edge row of the photo, blurred and stretched tall. With no photo there's one flat colour to run on.
function Run({ picture: p, from, blur, width, height, style }: { picture: Picture; from: 'top' | 'bottom'; blur: number; width: number; height: number; style: ViewStyle }) {
  return (
    <View style={[styles.run, !p.source && { backgroundColor: tone.iris.fill }, style]}>
      {p.source && (
        <Image
          source={p.source}
          resizeMode="cover"
          resizeMethod="resize"
          blurRadius={blur / TINY}
          style={[styles.free, { left: 0, [from]: 0, width: width / TINY, height: height / TINY, transform: [{ scaleX: TINY }, { scaleY: TINY * STRETCH }], transformOrigin: `left ${from}` }]}
        />
      )}
    </View>
  );
}

// The whole column's outermost colours, stretched sideways into the room beside it and fading out there.
function Side({ side, room, width, height, children }: { side: 'left' | 'right'; room: number; width: number; height: number; children: ReactNode }) {
  const away = side === 'left' ? 'right' : 'left';
  return (
    <View style={[styles.run, { [side]: 0, [away]: undefined, width: room, top: 0, height }]}>
      <View style={[styles.free, { [away]: 0, top: 0, width, height, transform: [{ scaleX: STRETCH }], transformOrigin: away }]}>{children}</View>
      <View style={[StyleSheet.absoluteFill, { backgroundImage: `linear-gradient(${side === 'left' ? 270 : 90}deg, ${fade(palette.charcoal, 0, 1, (t) => `${t * 100}%`, 12)})` }]} />
    </View>
  );
}

const NO_PHOTO_OVER = '#3a3842'; // the drawings' grey behind a finished ticket's initials

const styles = StyleSheet.create({
  photo: { overflow: 'hidden', isolation: 'isolate', backgroundColor: alpha(palette.stone, 0.12) },
  whole: { width: '100%', height: '100%' },
  free: { position: 'absolute' },
  centre: { alignItems: 'center', justifyContent: 'center' },
  raised: { paddingBottom: 34 }, // clear of the fade
  initials: { fontFamily: RESOLUTION, textAlign: 'center' },
  grey: { backgroundColor: '#808080', mixBlendMode: 'saturation' },
  dim: { backgroundColor: 'rgba(0, 0, 0, 0.3)' },
  tint: { mixBlendMode: 'color' },
  event: { overflow: 'hidden', isolation: 'isolate', marginBottom: -UNDER },
  run: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
});
