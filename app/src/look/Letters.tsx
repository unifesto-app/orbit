// The letters down a long list's side (APP55 S22): a finger drawn along them takes the list with it, and a tap goes to one.
// To a screen reader it's one control that goes up and down. They keep their size with large text, as all have to fit.
import { alpha, palette } from '@orbit/tokens';
import { useRef } from 'react';
import { type GestureResponderEvent, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { TAP } from './sizes';
import { slideAt } from './slide';
import { T } from './T';

const WIDTH = 24;
const SIZE = 14;

/** `at` is the lit one. `style` places it, and says how tall it is. */
export function Letters({ letters, at, onLetter, style }: { letters: readonly string[]; at: string; onLetter: (letter: string) => void; style?: StyleProp<ViewStyle> }) {
  const height = useRef(0);
  const go = (e: GestureResponderEvent) => {
    const letter = letters[slideAt(e.nativeEvent.locationY, height.current, letters.length, SIZE)]!;
    if (letter !== at) onLetter(letter);
  };
  const i = letters.indexOf(at);
  const step = (by: number) => {
    const next = letters[i + by];
    if (next) onLetter(next);
  };
  return (
    <View
      pointerEvents="box-only" // so a finger's place is always this one's, not a letter's own
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false} // the list under it doesn't take the finger back
      onResponderGrant={go}
      onResponderMove={go}
      hitSlop={{ left: TAP - WIDTH }}
      onLayout={(e) => void (height.current = e.nativeEvent.layout.height)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Letter"
      accessibilityValue={{ min: 1, max: letters.length, now: i + 1, text: at }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={[styles.letters, style]}>
      {letters.map((l) => (
        <View key={l} style={[styles.letter, l === at && styles.lit]}>
          <T strong size="small" line={1} still ink={l === at ? palette.charcoal : alpha(palette.pearl, 0.66)}>
            {l}
          </T>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  letters: { width: WIDTH, justifyContent: 'space-between', alignItems: 'center' },
  letter: { paddingVertical: 3, paddingHorizontal: 4, marginVertical: -3, borderRadius: 4 },
  lit: { backgroundColor: palette.lilac },
});
