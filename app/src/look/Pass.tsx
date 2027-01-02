// The pass (APP54 S14): an event as one piece of its hour's colour, its photo fading into it, its words and buttons at the
// foot, so Book is at one height on every pass. Large text and a long name take their room from the photo. With only a
// poster that stands whole on it, and with no picture its host's initials do. From 600 wide the buttons stand beside the words.
import { alpha } from '@orbit/tokens';
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, type TextLayoutEvent, View } from 'react-native';

import { useAccessibility } from '../glass';
import { useLargeText, useMove } from '../useLayout';
import { Button } from './Button';
import { time } from './motion';
import { BigInitials, FadedPhoto, Photo, type Picture } from './Photo';
import { corner, gap, type Tone, tone } from './sizes';
import { T } from './T';
import { guessName, type NameSize, sizeFor } from './ticketSums';

const WIDE = 600;
const SHORT = 460; // a pass under this has its name and its time a size down
const UNDER = 20; // how far the photo's fade runs on under the words
export const SHADE = '#080610';

export type PassAct = { label: string; says?: string; onPress: () => void; main?: boolean; disabled?: boolean };

/** What Next does on a pass in a stack; nothing, and no Next, for one on its own. */
export const NextPass = createContext<(() => void) | undefined>(undefined);

/** The piece itself, whatever is on it; as tall as that is, with no `height`. */
export function PassSheet({ on, width, height, children }: { on: Tone; width: number; height?: number; children: ReactNode }) {
  return <View style={[styles.sheet, { width, height, backgroundColor: tone[on].fill }]}>{children}</View>;
}

/** `start` and `until` are when, or one that's over has a `line` in place of when and where; `place` gives way to `km` when they don't both fit; `by` is its host; `note` is the one thing
 * to know ("Filling fast"). `onOpen` opens what it's for, from anywhere on it. */
export function Pass({ picture, on, width, height, name, line, start, until, place, km, by, note, acts, onOpen, says }: {
  picture: Picture;
  on: Tone;
  width: number;
  height: number;
  name: string;
  line?: string;
  start?: string;
  until?: string;
  place?: string;
  km?: string;
  by?: { name: string; onPress?: () => void };
  note?: string;
  acts: readonly PassAct[];
  onOpen?: () => void;
  says?: string; // what a screen reader adds to its words: "Promoted"
}) {
  // One that only asks something has no Next drawn on it: a swipe goes past it. A screen reader can't swipe it, so has one.
  const read = useAccessibility('screenReaderChanged');
  const forward = useContext(NextPass);
  const next = line === undefined || read ? forward : undefined;
  const c = tone[on];
  const large = useLargeText();
  const wide = width >= WIDE;
  const short = height < SHORT;
  const [long, setLong] = useState(false);
  const [words, setWords] = useState(wide ? 156 : 220); // till they're measured
  const room = Math.max(0, height - words);
  const spoken = [says, name, line, [start, until].filter(Boolean).join(' '), place, km, note].filter(Boolean).join(', ');
  return (
    <PassSheet on={on} width={width} height={height}>
      <Pressable onPress={onOpen} disabled={!onOpen} accessible={false} style={StyleSheet.absoluteFill}>
        {!picture.source ? (
          <BigInitials text={picture.initials} on={on} width={width} height={room} />
        ) : picture.shape === 'tall' ? (
          <Photo picture={picture} style={[styles.poster, { height: Math.max(0, room - gap.wide), width: (Math.max(0, room - gap.wide) * 3) / 4 }]} />
        ) : (
          <FadedPhoto picture={picture} on={on} width={width} height={room + UNDER} focus={0.5} />
        )}
      </Pressable>
      <View onLayout={(e) => setWords(Math.round(e.nativeEvent.layout.height))} style={[styles.words, wide && styles.beside]}>
        <View style={wide && styles.grow}>
          <Pressable onPress={onOpen} disabled={!onOpen} accessibilityRole={onOpen ? 'button' : undefined} accessibilityLabel={spoken}>
            {/* Measured afresh for another name or another width. */}
            <Name key={`${name} ${width} ${short}`} name={name} ink={c.text} width={width - 2 * gap.wide - (wide ? BESIDE : 0)} short={short} onLong={setLong} />
            {line !== undefined && (
              <T ink={c.soft} textBreakStrategy="balanced" style={styles.line}>
                {line}
              </T>
            )}
            {start !== undefined && <View style={styles.when}>
              <T size={short || long ? 'name' : 'big'} line={1.1} ink={c.text}>
                {start}
              </T>
              {until !== undefined && (
                <T line={1.2} ink={c.soft}>
                  {until}
                </T>
              )}
            </View>}
            {place !== undefined && (
              <View style={styles.place}>
                {/* One line, the distance always whole; large text has two, and the distance goes where the words end. */}
                <T ink={c.soft} numberOfLines={large ? 2 : 1} style={styles.shrink}>
                  {km === undefined ? place : large ? `${place}, ${km}` : `${place},`}
                </T>
                {km !== undefined && !large && <T ink={c.soft}>{km}</T>}
              </View>
            )}
          </Pressable>
          {(by !== undefined || note !== undefined) && (
            <View style={styles.by}>
              {by !== undefined && (
                <Pressable onPress={by.onPress} disabled={!by.onPress} accessibilityRole={by.onPress ? 'link' : undefined} style={({ pressed }) => [styles.host, pressed && styles.pressed]}>
                  <T strong line={1.25} ink={c.text} numberOfLines={1}>
                    {by.name}
                  </T>
                </Pressable>
              )}
              {note !== undefined && (
                <T strong line={1.25} ink={c.text} accessible={false} importantForAccessibility="no">
                  {note}
                </T>
              )}
            </View>
          )}
        </View>
        <View style={[styles.acts, wide && styles.held, large && line !== undefined && styles.stacked]}>
          {/* By its place, so Save turning to Saved is the same button turning. */}
          {acts.map((a, i) => (
            <Turn key={i} on={a.label}>
              <Button {...a} on={on} />
            </Turn>
          ))}
          {next !== undefined && (
            <View style={!wide && styles.next}>
              <Button label="Next" says="Next event" on={on} onPress={next} />
            </View>
          )}
        </View>
      </View>
    </PassSheet>
  );
}

const BESIDE = 290; // what the buttons take of the words' width when they stand beside them

// The name is 34 on two lines at most; one that needs a third is 26 on three, and its time goes down with it.
function Name({ name, ink, width, short, onLong }: { name: string; ink: string; width: number; short: boolean; onLong: (long: boolean) => void }) {
  const [size, setSize] = useState<NameSize>(() => (short ? 'big' : guessName(name, width).size));
  useEffect(() => onLong(!short && size === 'big'), [onLong, short, size]);
  const onTextLayout = ({ nativeEvent }: TextLayoutEvent) => size === 'title' && setSize(sizeFor(nativeEvent.lines.length));
  return (
    <T size={size} line={1.04} ink={ink} numberOfLines={size === 'big' ? 3 : undefined} onTextLayout={onTextLayout}>
      {name}
    </T>
  );
}

/** One thing taking another's place where it stands: Save turns to Saved. */
export function Turn({ on, children }: { on: string; children: ReactNode }) {
  const move = useMove();
  const [seen] = useState(() => new Animated.Value(1));
  const was = useRef(on);
  useEffect(() => {
    if (was.current === on) return;
    was.current = on;
    seen.setValue(0.2);
    move(seen, 1, time.tick);
  }, [move, on, seen]);
  return <Animated.View style={[styles.shrink, { opacity: seen }]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  sheet: {
    overflow: 'hidden',
    borderRadius: corner.pass,
    borderCurve: 'continuous',
    boxShadow: [{ offsetX: 0, offsetY: -10, blurRadius: 30, color: alpha(SHADE, 0.42) }, { inset: true, offsetX: 0, offsetY: 1, blurRadius: 0, color: 'rgba(255, 255, 255, 0.3)' }],
  },
  words: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: gap.block, paddingHorizontal: gap.wide, paddingBottom: gap.wide, gap: gap.block },
  beside: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: gap.wide },
  grow: { flex: 1 },
  poster: { alignSelf: 'center', marginTop: gap.wide, boxShadow: [{ offsetX: 0, offsetY: 14, blurRadius: 34, color: alpha(SHADE, 0.5) }] },
  shrink: { flexShrink: 1 },
  when: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 7, marginTop: gap.small },
  line: { marginTop: gap.small },
  place: { flexDirection: 'row', columnGap: 5, marginTop: gap.hair },
  by: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 14, rowGap: gap.hair, marginTop: gap.hair },
  // 44 to tap in the room of its line.
  host: { paddingVertical: 12, marginVertical: -12, flexShrink: 1 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: gap.small }, // large words on a small phone take a second line
  held: { flexShrink: 0 },
  stacked: { flexDirection: 'column', alignItems: 'flex-start' }, // large text has an answer a line
  next: { marginLeft: 'auto' },
  pressed: { opacity: 0.7 },
});
