// What Location opens on (APP55 S21): the place now, finding you, and the twelve biggest cities as words. Every city is one
// tap further (`onAll`).
import { allCities, type City, popularCities } from '@orbit/contract';
import { palette } from '@orbit/tokens';
import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import type { Place } from '../home/layout';
import { Icon } from '../icons';
import { Button } from '../look/Button';
import { gap, grownBy, TAP } from '../look/sizes';
import { T } from '../look/T';
import { eventsIn, sayPlace, type WhatsOn } from './cities';
import { CityName, SOFT } from './CityName';

/** Round what's in the panel, which the Close at its top right and the box at its foot stand in too. */
export const PAD = { side: 24, top: 20 } as const;
/** What's left under the cities for the box at the foot. */
export const boxRoom = (fontScale: number) => 89 + Math.round(18 * grownBy(fontScale));

/** The twelve biggest, and the way to every one. */
export function Twelve({ on, marked, onPick, onAll }: { on: WhatsOn; marked: (c: City) => boolean; onPick: (c: City) => void; onAll: () => void }) {
  return (
    <>
      <View style={styles.cities} accessibilityLabel="Popular cities">
        {popularCities.map((c) => (
          <CityName key={c.name} city={c} events={eventsIn(on, c.name)} picked={marked(c)} onPress={() => onPick(c)} />
        ))}
      </View>
      <View style={styles.every}>
        <Button label={`All ${allCities.length} cities`} onPress={onAll} />
      </View>
    </>
  );
}

/** What's said of the place, or that there's none. */
export const nowSays = (place: Place | null) => (place ? sayPlace(place) : { big: 'Where are you?', small: 'Showing everywhere for now.' });

/** `says`: another title than the place's, with no pin. `act`: what's under it. */
export function First({ place, on, says, act, marked, onPick, onAll }: {
  place: Place | null;
  on: WhatsOn;
  says?: { big: string; small: string };
  act: ReactNode;
  marked: (c: City) => boolean;
  onPick: (c: City) => void;
  onAll: () => void;
}) {
  const { fontScale } = useWindowDimensions();
  const pinned = place && !says;
  const { big, small } = says ?? nowSays(place);
  return (
    <View style={[styles.all, { paddingBottom: boxRoom(fontScale) }]}>
      <View style={styles.head}>
        {pinned && (
          <View style={styles.pin}>
            <Icon name="pin" size={26} color={palette.lilac} />
          </View>
        )}
        <View style={styles.shrink}>
          <T size="title" line={1.04} accessibilityRole="header">
            {big}
          </T>
          {small !== '' && (
            <T ink={SOFT} textBreakStrategy="balanced" lineBreakStrategyIOS="push-out" style={styles.small}>
              {small}
            </T>
          )}
        </View>
      </View>
      <View style={styles.part}>{act}</View>
      <View style={styles.part}>
        <Twelve on={on} marked={marked} onPick={onPick} onAll={onAll} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { paddingTop: PAD.top, paddingHorizontal: PAD.side },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: gap.row, paddingRight: TAP + gap.part, minHeight: TAP }, // clear of Close
  pin: { paddingTop: 5 },
  shrink: { flexShrink: 1 },
  small: { marginTop: gap.hair },
  part: { marginTop: gap.block, alignItems: 'flex-start' },
  cities: { alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', columnGap: 22 },
  every: { marginTop: gap.part, alignItems: 'flex-start' },
});
