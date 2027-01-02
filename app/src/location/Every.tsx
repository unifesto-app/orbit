// Every city (APP55 S22): a big letter with its names flowing beside it, A to Z, and the letters down the side. It opens at
// the city the place is in, and the names that look alike say their state.
import type { City } from '@orbit/contract';
import { alpha, palette } from '@orbit/tokens';
import { type ComponentRef, memo, useCallback, useRef, useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, ScrollView, StyleSheet, View } from 'react-native';

import { Letters } from '../look/Letters';
import { gap } from '../look/sizes';
import { T } from '../look/T';
import { Shade } from './Box';
import { eventsIn, type WhatsOn } from './cities';
import { CityName } from './CityName';
import { lettered, letters, lookAlikes } from './find';
import { PAD } from './First';

/** Where a list starts, under the name and Close, and what's clear at its foot. */
const TOP = 72;
const END = 110;
const LATE = 250;
const SIDE = { top: 84, bottom: 88 }; // the letters, in the panel

/** `tall` is how tall the panel is once it's grown. `short`: the keyboard's up, and there's no room for the letters. */
export function Every({ on, mine, tall, wide, short, onPick }: { on: WhatsOn; mine: City | undefined; tall: number; wide: boolean; short: boolean; onPick: (c: City) => void }) {
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const [at, setAt] = useState(mine?.name[0] ?? letters[0]!);
  const tops = useRef(new Map<string, number>());
  const long = useRef(0); // the whole list
  const mineAt = useRef<number>(undefined);
  const opened = useRef(!mine);
  // How far down a letter was gone to. It stays lit there, even where the list's end keeps it from the top, till the list is
  // somewhere else, whoever moved it: a finger or a screen reader.
  const went = useRef<{ y: number; when: number }>(undefined);

  const goTo = useCallback(
    (letter: string, past = 0) => {
      const top = tops.current.get(letter);
      if (top === undefined) return;
      const y = Math.max(0, Math.min(top + past - TOP, long.current - tall));
      went.current = { y, when: Date.now() };
      setAt(letter);
      list.current?.scrollTo({ y, animated: false });
    },
    [tall],
  );
  // At the city the place is in, once it's all been laid out: at its letter, or further on where it isn't in view from there.
  const open = useCallback(() => {
    if (opened.current || !mine || !long.current || mineAt.current === undefined || !tops.current.has(mine.name[0]!)) return;
    opened.current = true;
    const room = tall - TOP - END;
    goTo(mine.name[0]!, mineAt.current > room - 100 ? mineAt.current - room / 2 : 0);
  }, [goTo, mine, tall]);
  // Each is told where it stands in whatever order the phone likes, so every one of them may be the last it waited for.
  const onPlaced = useCallback(
    (letter: string, y: number) => {
      tops.current.set(letter, y);
      open();
    },
    [open],
  );
  const onMine = useCallback(
    (y: number) => {
      mineAt.current = y;
      open();
    },
    [open],
  );
  const onScroll = ({ nativeEvent: n }: NativeSyntheticEvent<NativeScrollEvent>) => {
    // A fast finger down the letters is ahead of the list's own word on where it is.
    if (went.current && (Math.abs(n.contentOffset.y - went.current.y) < 2 || Date.now() - went.current.when < LATE)) return;
    went.current = undefined;
    const y = n.contentOffset.y + TOP + gap.row;
    const now = letters.findLast((l) => (tops.current.get(l) ?? Infinity) <= y) ?? letters[0]!;
    if (now !== at) setAt(now);
  };
  return (
    <>
      <ScrollView
        ref={list}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={onScroll}
        onContentSizeChange={(_w, h) => {
          long.current = h;
          open();
        }}>
        <Names on={on} mine={mine} wide={wide} onPick={onPick} onPlaced={onPlaced} onMine={onMine} />
      </ScrollView>
      <Shade />
      {!short && <Letters letters={letters} at={at} onLetter={goTo} style={styles.letters} />}
    </>
  );
}

// The names, which the letter that's lit has no part in, so a finger down the letters draws none of them again.
const Names = memo(function Names({ on, mine, wide, onPick, onPlaced, onMine }: { on: WhatsOn; mine: City | undefined; wide: boolean; onPick: (c: City) => void; onPlaced: (letter: string, y: number) => void; onMine: (y: number) => void }) {
  return (
    <View style={styles.names}>
      {lettered.map(({ letter, cities }, i) => (
        <View key={letter} onLayout={(e) => onPlaced(letter, e.nativeEvent.layout.y)} style={[styles.section, i > 0 && styles.line]}>
          <View style={[styles.letter, wide && styles.letterWide]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <T size="page" line={1} ink={palette.lilac} style={styles.big}>
              {letter}
            </T>
          </View>
          <View style={styles.cities}>
            {cities.map((c) => (
              <CityName key={c.name} size="name" city={c} events={eventsIn(on, c.name)} picked={c === mine} state={lookAlikes.has(c.name)} onPress={() => onPick(c)} onPlace={c === mine ? onMine : undefined} />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  names: { paddingTop: TOP, paddingBottom: END, paddingHorizontal: PAD.side },
  section: { flexDirection: 'row', paddingVertical: gap.row },
  line: { borderTopWidth: 1, borderTopColor: alpha(palette.pearl, 0.2) },
  letter: { width: 60, height: 50, justifyContent: 'center' },
  letterWide: { width: 76 },
  big: { marginLeft: -2 },
  cities: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: gap.block },
  letters: { position: 'absolute', right: 0, top: SIDE.top, bottom: SIDE.bottom },
});
