// The ticket (APP53 S07): one piece of its hour's colour, its photo fading into it, torn along a row of punched holes with a
// bite out of each side, and a stub under each tear. Holes and bites are discs of the colour behind the ticket, so nothing
// is cut. Ticket stands up, Lying.tsx lies down, and both are a Sheet. `over` has no colour: finished, cancelled or given back.
import { palette } from '@orbit/tokens';
import { type ReactNode, useState } from 'react';
import { StyleSheet, type TextLayoutEvent, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { QrCode } from '../qrCode';
import { color } from '../theme';
import { FadedPhoto, type Picture } from './Photo';
import { corner, gap, grownBy, text, type Tone, tone } from './sizes';
import { T } from './T';
import { guessName, holes, nameLine, type NameSize, sizeFor, TEAR, ticketCorner, topOf } from './ticketSums';

const BITE = 10;
const DOT = 2.65;

/** A piece under a tear. */
export type Part = { key: string; height: number; body: ReactNode };

/** A row of holes and a bite at each end, `at` down the ticket, or across it with `down`. */
export function Tear({ at, length, down = false, inset = 20, ground = color.ground, bite = BITE }: { at: number; length: number; down?: boolean; inset?: number; ground?: string; bite?: number }) {
  const run = length - 2 * inset;
  const dots = holes(run)
    .map((x) => (down ? `M3 ${x - DOT}` : `M${x} ${3 - DOT}`) + `a${DOT} ${DOT} 0 1 0 0 ${2 * DOT}a${DOT} ${DOT} 0 1 0 0 ${-2 * DOT}z`)
    .join('');
  const disc = { width: 2 * bite, height: 2 * bite, borderRadius: bite, backgroundColor: ground };
  const ends = down ? [{ left: at - bite, top: -bite }, { left: at - bite, top: length - bite }] : [{ top: at - bite, left: -bite }, { top: at - bite, left: length - bite }];
  return (
    <>
      <View style={[styles.free, down ? { left: at - 3, top: inset } : { top: at - 3, left: inset }]}>
        <Svg width={down ? 6 : run} height={down ? run : 6}>
          <Path d={dots} fill={ground} />
        </Svg>
      </View>
      {ends.map((end, i) => (
        <View key={i} style={[styles.free, disc, end]} />
      ))}
    </>
  );
}

/** The piece itself: a top, then `parts`, each under its own tear. `torn`: its last stub is gone, so it ends at a tear.
 * `ground`: what it lies on, where that isn't the page. */
export function Sheet({ on, width, top, parts = [], torn = false, ground, label, children }: {
  on: Tone;
  width: number;
  top: number;
  parts?: readonly Part[];
  torn?: boolean;
  ground?: string;
  label?: string;
  children: ReactNode;
}) {
  const height = parts.reduce((sum, p) => sum + p.height, top);
  const round = ticketCorner(height);
  const tears = parts.map((_, i) => parts.slice(0, i).reduce((sum, p) => sum + p.height, top));
  const foot = torn ? 0 : round;
  return (
    <View
      accessible={label !== undefined}
      accessibilityLabel={label}
      style={[styles.sheet, { width, height, backgroundColor: tone[on].fill, borderTopLeftRadius: round, borderTopRightRadius: round, borderBottomLeftRadius: foot, borderBottomRightRadius: foot }]}>
      <View style={{ height: top }}>{children}</View>
      {parts.map((p) => (
        <View key={p.key} style={{ height: p.height }}>
          {p.body}
        </View>
      ))}
      {[...tears, ...(torn ? [height] : [])].map((at) => (
        <Tear key={at} at={at} length={width} ground={ground} />
      ))}
    </View>
  );
}

/** A standing ticket: its photo, name, day and place down to the `tear`, then its stubs. */
export function Ticket({ picture, name, when, place, on, width, tear = TEAR, parts, torn, ground, focus }: {
  picture: Picture;
  name: string;
  when: string;
  place?: string;
  on: Tone;
  width: number;
  tear?: number;
  parts?: readonly Part[];
  torn?: boolean;
  ground?: string;
  focus?: number; // how far down the photo to look
}) {
  return (
    <Sheet on={on} width={width} top={tear} parts={parts} torn={torn} ground={ground}>
      {/* Measured afresh for another name or another width. */}
      <Top key={`${name} ${width}`} {...{ picture, name, when, place, on, width, tear, focus }} />
    </Sheet>
  );
}

function Top({ picture, name, when, place, on, width, tear, focus }: { picture: Picture; name: string; when: string; place?: string; on: Tone; width: number; tear: number; focus?: number }) {
  const { fontScale } = useWindowDimensions();
  const [is, setIs] = useState<{ size: NameSize; lines: number }>(() => guessName(name, width - 2 * gap.wide));
  // The phone says how many lines it really took. It only ever goes from 34 down to 26, so it can't go back and forth.
  const onTextLayout = ({ nativeEvent }: TextLayoutEvent) => {
    const lines = nativeEvent.lines.length || 1;
    const size = is.size === 'big' ? 'big' : sizeFor(lines);
    const next = { size, lines: Math.min(3, lines) };
    if (next.size !== is.size || next.lines !== is.lines) setIs(next);
  };
  const { photo, words } = topOf(tear, is, grownBy(fontScale));
  const c = tone[on];
  return (
    <>
      <FadedPhoto picture={picture} on={on} width={width} height={photo} focus={focus} />
      <View style={[styles.words, { top: words }]}>
        <T
          size={is.size}
          still // it has its own two sizes, and the day and the place under it grow
          ink={c.text}
          line={nameLine(is.size) / text[is.size].size}
          numberOfLines={is.size === 'big' ? 3 : undefined}
          onTextLayout={onTextLayout}
          accessibilityRole="header">
          {name}
        </T>
        <T size="name" ink={c.text} numberOfLines={1} style={styles.when}>
          {when}
        </T>
        {place !== undefined && (
          <T line={1.25} ink={c.soft} numberOfLines={1} style={styles.place}>
            {place}
          </T>
        )}
      </View>
    </>
  );
}

/** A stub's words, and what's at its right: a price, a day, a person's name. */
export function StubRow({ name, end, on }: { name: string; end?: string; on: Tone }) {
  const c = tone[on];
  return (
    <View style={styles.row}>
      <T size="name" ink={c.text} numberOfLines={1} style={styles.grow}>
        {name}
      </T>
      {end !== undefined && (
        <T size="name" line={1.12} ink={c.text} numberOfLines={1}>
          {end}
        </T>
      )}
    </View>
  );
}

/** The stub that gets you in: the QR in its Pearl box, whatever the ticket's colour, and a line under it. `size` is the
 * QR's own; the box is 24 more, which is the quiet edge a scanner needs. */
export function StubQr({ value, size, line, on }: { value: string; size: number; line?: string; on: Tone }) {
  return (
    <View style={styles.qr}>
      <View style={styles.box}>
        <QrCode value={value} size={size + 24} ink={palette.charcoal} />
      </View>
      {line !== undefined && (
        <T line={1.25} ink={tone[on].text} numberOfLines={1}>
          {line}
        </T>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { overflow: 'hidden', borderCurve: 'continuous' },
  free: { position: 'absolute' },
  words: { position: 'absolute', left: gap.wide, right: gap.wide },
  when: { marginTop: 8 },
  place: { marginTop: 3 },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: gap.part, paddingHorizontal: gap.wide },
  grow: { flex: 1 },
  qr: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: gap.row },
  box: { borderRadius: corner.qr, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: palette.pearl },
});
