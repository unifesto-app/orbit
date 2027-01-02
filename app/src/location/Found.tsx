// What typing finds (APP55 S22), a city a line: the letters typed lit in its name or its state, and the other name or the
// area it was found by beside it. The first is the one Return picks.
import type { City } from '@orbit/contract';
import { alpha, palette } from '@orbit/tokens';
import { useEffect } from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { gap } from '../look/sizes';
import { T } from '../look/T';
import { cityLabel, eventsIn, eventsWords, type WhatsOn } from './cities';
import { SOFT } from './CityName';
import type { Hit } from './find';
import { PAD } from './First';

export function Found({ query, hits, on, room, onPick }: { query: string; hits: readonly Hit[]; on: WhatsOn; room: number; onPick: (c: City) => void }) {
  const first = hits[0];
  const none = `No city matches “${query.trim()}”`;
  // Said once the typing stops. Android reads a live region by itself.
  const said = !first ? none : hits.length === 1 ? cityLabel(first.city, eventsIn(on, first.city.name), first.also) : `${hits.length} cities. First, ${first.city.name}`;
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const t = setTimeout(() => AccessibilityInfo.announceForAccessibility(said), 700);
    return () => clearTimeout(t);
  }, [said]);
  return (
    <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={[styles.all, { paddingBottom: room }]}>
      <View accessibilityLiveRegion="polite">
        {!first && (
          <>
            <T size="big" line={1.1} accessibilityRole="header" style={styles.none}>
              {none}
            </T>
            <T ink={SOFT} style={styles.try}>
              Try its state, or the nearest big city.
            </T>
          </>
        )}
        {hits.map((h, i) => (
          <Row key={h.city.name} hit={h} events={eventsIn(on, h.city.name)} first={i === 0} onPress={() => onPick(h.city)} />
        ))}
      </View>
    </ScrollView>
  );
}

function Row({ hit: { city, also, name, state }, events, first, onPress }: { hit: Hit; events: number | undefined; first: boolean; onPress: () => void }) {
  const beside = also ?? eventsWords(events);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={cityLabel(city, events, also)} style={({ pressed }) => [styles.row, first && styles.first, pressed && styles.pressed]}>
      <View style={styles.name}>
        <T size="big" ink={name ? SOFT : palette.pearl}>
          <Lit text={city.name} at={name} />
        </T>
        {beside !== undefined && (
          <T size="small" line={1.2} ink={also ? palette.pearl : SOFT}>
            {beside}
          </T>
        )}
      </View>
      <T line={1.15} ink={SOFT}>
        <Lit text={city.state} at={state} />
      </T>
    </Pressable>
  );
}

const Lit = ({ text, at }: { text: string; at?: readonly [number, number] }) =>
  at ? (
    <>
      {text.slice(0, at[0])}
      <Text style={styles.lit}>{text.slice(...at)}</Text>
      {text.slice(at[1])}
    </>
  ) : (
    text
  );

const OUT = 14; // a row's own room, so its words stand where the rest of the panel's do
const styles = StyleSheet.create({
  all: { paddingTop: 84, paddingHorizontal: PAD.side - OUT },
  none: { marginHorizontal: OUT },
  try: { marginTop: gap.small, marginHorizontal: OUT },
  row: { minHeight: 52, paddingHorizontal: OUT, borderRadius: 26, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', justifyContent: 'space-between', columnGap: gap.part }, // alignContent: a phone stands a row that can wrap at its top
  first: { backgroundColor: alpha(palette.pearl, 0.1) },
  name: { flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: gap.small },
  lit: { color: palette.pearl },
  pressed: { opacity: 0.7 },
});
