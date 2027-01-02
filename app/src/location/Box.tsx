// The box at Location's foot (APP55 S22): a city, an area or a state typed, and Return picks the first it finds.
import { alpha, palette } from '@orbit/tokens';
import type { ComponentRef, RefObject } from 'react';
import { Keyboard, Pressable, type StyleProp, StyleSheet, TextInput, View, type ViewStyle } from 'react-native';

import { Glass } from '../glass';
import { Line } from '../look/icons';
import { fade, gap, TAP, text } from '../look/sizes';
import { font } from '../theme';

const ASKS = 'City, area or state';

/** What's behind the box goes dark, where a list runs on under it. */
export const Shade = ({ style }: { style?: StyleProp<ViewStyle> }) => <View style={[styles.shade, style]} />;

/** `shade`: there's more under it than fits. */
export function Box({ at, shade, value, onChange, onFocus, onBlur, onReturn }: {
  at: RefObject<ComponentRef<typeof TextInput> | null>;
  shade: boolean;
  value: string;
  onChange: (value: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  onReturn: () => void;
}) {
  return (
    <>
      {shade && <Shade style={styles.out} />}
      <Glass tint={alpha('#26252c', 0.92)} style={styles.box}>
        <Line name="search" size={20} color={palette.pearl} weight={2} />
        <TextInput
          ref={at}
          value={value}
          onChangeText={onChange}
          onFocus={onFocus}
          onBlur={onBlur}
          onSubmitEditing={onReturn}
          submitBehavior="submit" // the keyboard stays when there's no city to pick
          placeholder={ASKS}
          placeholderTextColor={alpha(palette.pearl, 0.8)}
          accessibilityLabel={ASKS}
          selectionColor={palette.lilac}
          cursorColor={palette.lilac}
          returnKeyType="search"
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={60}
          maxFontSizeMultiplier={text.body.large / text.body.size}
          style={styles.words}
        />
        {value !== '' && (
          <Pressable
            onPress={() => {
              onChange('');
              // Android's back button hides the keyboard and leaves the words where they are: it comes up again only for a new focus.
              if (!Keyboard.isVisible()) at.current?.blur();
              at.current?.focus();
            }}
            accessibilityRole="button"
            accessibilityLabel="Clear the words"
            style={styles.clear}>
            <Line name="close" size={20} color={palette.pearl} />
          </Pressable>
        )}
      </Glass>
    </>
  );
}

const UNDER = '#1d1c25';
const styles = StyleSheet.create({
  out: { left: -16, right: -16, bottom: -16 }, // from the box to the panel's own edges
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 120, pointerEvents: 'none', backgroundImage: `linear-gradient(180deg, ${fade(UNDER, 0, 0.97, (t) => `${t * 55}%`, 4)})` },
  box: { height: 52, borderRadius: 26, paddingHorizontal: gap.part, flexDirection: 'row', alignItems: 'center', gap: 10 },
  words: { flex: 1, minWidth: 0, height: '100%', padding: 0, fontFamily: font.text, fontSize: text.body.size, color: palette.pearl },
  clear: { width: TAP, height: TAP, marginRight: -gap.row, alignItems: 'center', justifyContent: 'center' },
});
