// The host's coupon on Review (EVENT19, Take 25; src/app/book/[slug].tsx): a code and Apply beside it, or once one is on, a
// pill that takes it off. `said`, why a code didn't go on, sits right under. `busy`: an order, a booking or a payment is
// out, so it's all off. It sits straight in the page's scroll view, as the name fields do.
import type { ComponentRef, RefObject } from 'react';
import { type ScrollView, StyleSheet, Text, View } from 'react-native';

import { Field, Pill } from './account/kit';
import { useFieldInView } from './nameFields';
import { codeReady, codeTyping } from './pay';
import { Figures } from './rows';
import { color, font, space } from './theme';

export function CodeField({ show, typed, onType, on, onApply, onRemove, said, busy, scroll }: {
  show: boolean; // the event has a coupon that works; one already on can be taken off all the same
  typed: string;
  onType: (text: string) => void;
  on?: string;
  onApply: () => void;
  onRemove: () => void;
  said?: string;
  busy: boolean;
  scroll: RefObject<ComponentRef<typeof ScrollView> | null>;
}) {
  const { block, row, focus, blur } = useFieldInView(scroll);
  if (!show && !on && !said) return null;
  return (
    <View style={styles.block} onLayout={block}>
      {on ? (
        <View style={styles.start}>
          <Pill dark label={`Remove ${on}`} onPress={onRemove} disabled={busy} />
        </View>
      ) : (
        show && (
          <View style={styles.row} onLayout={(e) => row(0, e)}>
            <View style={styles.grow}>
              <Field
                label=""
                accessibilityLabel="Coupon code"
                placeholder="Coupon code"
                value={typed}
                onChangeText={(text) => onType(codeTyping(text))} // not maxLength, which would count what isn't the code
                editable={!busy}
                autoCapitalize="characters"
                autoCorrect={false}
                spellCheck={false}
                autoComplete="off"
                returnKeyType="done"
                onSubmitEditing={codeReady(typed) ? onApply : undefined}
                onFocus={() => focus(0)}
                onBlur={() => blur(0)}
              />
            </View>
            <Pill label="Apply" accessibilityLabel="Apply coupon code" onPress={onApply} disabled={busy || !codeReady(typed)} />
          </View>
        )
      )}
      {!!said && <Text style={styles.said}><Figures text={said} /></Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.small },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.small },
  grow: { flex: 1, minWidth: 0 },
  start: { alignSelf: 'flex-start' },
  said: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.text },
});
