// Where a refund is (APP53 S08): three steps as three bars, lit as they're done, and the one it's on half lit.
import { alpha, palette } from '@orbit/tokens';
import { StyleSheet, View } from 'react-native';

import { color } from '../theme';
import { gap } from './sizes';
import { T } from './T';

/** `done` of the `steps` are behind it. The last is "With your bank", never "In your bank": Orbit knows when the money was
 * sent and not when it landed (not-as-drawn.md). */
export function Track({ steps, done }: { steps: readonly [string, string, string]; done: number }) {
  const on = Math.min(done, steps.length - 1);
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={`Step ${on + 1} of ${steps.length}, ${steps[on]}`} accessibilityValue={{ min: 0, max: steps.length, now: Math.min(done, steps.length) }}>
      <View style={styles.row}>
        {steps.map((s, i) => (
          <View key={s} style={[styles.bar, i < done ? styles.done : i === done ? styles.now : styles.next]} />
        ))}
      </View>
      <View style={[styles.row, styles.words]}>
        {steps.map((s, i) => (
          <T key={s} size="small" line={1.3} ink={i <= done ? palette.pearl : color.secondary} style={styles.word}>
            {s}
          </T>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: gap.hair },
  bar: { flex: 1, height: 12, borderRadius: 6 },
  done: { backgroundColor: palette.lilac },
  now: { backgroundImage: `linear-gradient(90deg, ${palette.lilac}, ${alpha(palette.lilac, 0.14)} 70%)` },
  next: { backgroundColor: alpha(palette.pearl, 0.1) },
  words: { marginTop: gap.small },
  word: { flex: 1 },
});
