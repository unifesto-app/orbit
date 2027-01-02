// A city as a word to tap (APP55): bright when something's on there, with how many; quieter when nothing is. When nobody
// knows, every one is bright. The one picked has a line under it.
import type { City } from '@orbit/contract';
import { alpha, palette } from '@orbit/tokens';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { gap, grownBy, TAP } from '../look/sizes';
import { T } from '../look/T';
import { cityLabel, eventsWords } from './cities';

/** What's said beside the names here. */
export const SOFT = alpha(palette.pearl, 0.66);
const QUIET = alpha(palette.pearl, 0.74);

/** `state`: say which state it's in, as its name looks like another's. `onPlace`: how far down its list it is. */
export function CityName({ city, events, picked, size = 'big', state = false, onPress, onPlace }: {
  city: City;
  events: number | undefined;
  picked: boolean;
  size?: 'big' | 'name';
  state?: boolean;
  onPress: () => void;
  onPlace?: (y: number) => void;
}) {
  const { fontScale } = useWindowDimensions();
  const note = [state && city.state, eventsWords(events)].filter(Boolean).join(', ');
  return (
    <Pressable
      onPress={onPress}
      onLayout={onPlace && ((e) => onPlace(e.nativeEvent.layout.y))}
      accessibilityRole="button"
      accessibilityLabel={cityLabel(city, events)}
      accessibilityState={{ selected: picked }}
      style={({ pressed }) => [styles.city, { minHeight: TAP + Math.round(10 * grownBy(fontScale)) }, pressed && styles.pressed]}>
      <View style={styles.name}>
        <T size={size} line={1.1} ink={events === 0 && !picked ? QUIET : palette.pearl}>
          {city.name}
        </T>
        {picked && <View style={styles.line} />}
      </View>
      {note !== '' && (
        <T size="small" line={1} ink={SOFT}>
          {note}
        </T>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  city: { minWidth: TAP, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: gap.small },
  name: { flexShrink: 1, alignSelf: 'stretch', justifyContent: 'center', paddingVertical: 7 }, // for a long one on two lines
  line: { position: 'absolute', left: 0, right: 0, bottom: 6, height: 3, borderRadius: 2, backgroundColor: palette.lilac },
  pressed: { opacity: 0.7 },
});
