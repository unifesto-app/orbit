// The end of a full evening (APP54 S14): one pass for the events the stack has no room for, the next of them by the hour,
// and on to the day after.
import { formatPrice } from '@orbit/contract';
import { alpha, palette } from '@orbit/tokens';
import { router } from 'expo-router';
import { useContext } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import type { Event } from '../events';
import { useAccessibility } from '../glass';
import { Button } from '../look/Button';
import { NextPass, PassSheet } from '../look/Pass';
import { gap, grownBy, TAP } from '../look/sizes';
import { T } from '../look/T';
import { clock, dayWord } from './words';

const ROWS = 6;

/** "35 more tonight". */
export const moreTitle = (rest: readonly Event[], now: number) => {
  const day = dayWord(Date.parse(rest[0]!.startsAt), now);
  return `${rest.length} more ${/\d/.test(day) ? `on ${day}` : day.toLowerCase()}`;
};

/** `after`: when the next pass starts, if there's one. */
export function MorePass({ rest, now, width, height, after }: { rest: readonly Event[]; now: number; width: number; height: number; after?: number }) {
  const next = useContext(NextPass);
  const read = useAccessibility('screenReaderChanged');
  const { fontScale } = useWindowDimensions();
  const grown = grownBy(fontScale);
  // As many as have a row tall enough to tap, in what the title and the buttons leave.
  const fit = Math.floor((height - 163 - 40 * grown) / (TAP + 18 * grown));
  const onward = after === undefined ? undefined : dayWord(after, now);
  const today = onward !== 'Today' && ['Tonight', 'Today'].includes(dayWord(Date.parse(rest[0]!.startsAt), now));
  return (
    <PassSheet on="ink" width={width} height={height}>
      <View style={styles.page}>
        <T size="title" line={1.04} accessibilityRole="header">
          {moreTitle(rest, now)}
        </T>
        <View style={styles.rows}>
          {rest.slice(0, Math.min(ROWS, fit)).map((e) => (
            <Pressable key={e.id} onPress={() => router.push(`/event/${e.slug}`)} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <T strong line={1.12} style={{ width: 76 + Math.round(30 * grown) }}>
                {clock(Date.parse(e.startsAt))}
              </T>
              <T strong line={1.12} numberOfLines={1} style={styles.name}>
                {e.title}
              </T>
              <T strong line={1.12}>{formatPrice(e.pricePaise)}</T>
            </Pressable>
          ))}
        </View>
        <View style={styles.acts}>
          <Button label="See all" main on="ink" onPress={() => router.navigate({ pathname: '/search', params: { when: today ? 'today' : 'week' } })} />
          {/* A screen reader can't swipe back from the last one, so it always has a way on. */}
          {next && (onward !== undefined || read) && <Button label={onward === undefined || onward === 'Today' || onward === 'Tonight' ? 'Next' : `On to ${/\d/.test(onward) ? onward : onward.toLowerCase()}`} on="ink" onPress={next} />}
        </View>
      </View>
    </PassSheet>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingTop: gap.block, paddingHorizontal: gap.wide, paddingBottom: gap.wide },
  rows: { flex: 1, marginTop: gap.block },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: gap.row, borderTopWidth: 1, borderTopColor: alpha(palette.pearl, 0.2) },
  name: { flex: 1 },
  acts: { flexDirection: 'row', gap: gap.small },
  pressed: { opacity: 0.7 },
});
