// A fact on a page: the value first, then its label and a note on the line after ("Where · Gachibowli"), as the event
// page's When and Where (owner, 24 Dec 2026; the label was above until then); with `onPress` it opens more, with a chevron. `FactCard` holds facts in an outlined text card with the room every text
// card has (16 inside and between facts, corner 6 + 16; owner, 19 Nov 2026: "remember for cards add proper padding").
import type { ComponentRef, ReactNode, Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from './icons';
import { Figures } from './rows';
import { around, color, figures, font, radius, space } from './theme';

const PAD = 16;

const line = (x: ReactNode) => (typeof x === 'string' ? <Figures text={x} /> : x);

// label, value and note render only inside a Text. A plain string gets its numbers in figures; in anything else a number
// goes in a nested `figures` Text.
export function Fact({ label, value, note, onPress }: { label?: ReactNode; value: ReactNode; note?: ReactNode; onPress?: () => void }) {
  const lines = (
    <View style={[styles.lines, onPress && styles.grow]}>
      <Text style={styles.value}>{line(value)}</Text>
      {(!!label || !!note) && (
        <Text style={styles.note}>
          {!!label && <Text style={styles.label}>{line(label)}</Text>}
          {!!label && !!note && ' · '}
          {line(note)}
        </Text>
      )}
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {lines}
      <Icon name="chevron" size={16} color={color.secondary} />
    </Pressable>
  ) : (
    lines
  );
}

// No rim, so an outline; it sits under a Section heading, which brings the space above. `flush` drops its side margins,
// for a card inside a sheet, which keeps the page's margin already.
export function FactCard({ flush = false, children }: { flush?: boolean; children: ReactNode }) {
  return <View style={[styles.card, flush && styles.flush]}>{children}</View>;
}

/** A line of a statement in a FactCard (owner, 24 Dec 2026): what it is with its math under it, the amount on the right.
 * `big` is the total, under a rule; `muted` an amount taken off. `ref` is for moving a screen reader to it. */
export function MoneyLine({ ref, label, sub, amount, big = false, muted = false }: { ref?: Ref<ComponentRef<typeof View>>; label: string; sub?: string; amount: string; big?: boolean; muted?: boolean }) {
  return (
    <>
      {big && <View style={styles.rule} />}
      <View ref={ref} style={styles.money} accessible>
        <View style={styles.grow}>
          <Text style={big ? styles.total : styles.what}><Figures text={label} /></Text>
          {!!sub && <Text style={styles.note}><Figures text={sub} /></Text>}
        </View>
        <Text style={[styles.amount, big && styles.totalAmount, muted && styles.muted]}>{amount}</Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  lines: { gap: 2 }, // line spacing between a fact's value and its line
  row: { flexDirection: 'row', alignItems: 'center', gap: space.small },
  pressed: { opacity: 0.7 },
  label: { fontFamily: font.medium, color: color.text },
  value: { fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.text },
  note: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  card: {
    marginHorizontal: 20,
    padding: PAD,
    gap: PAD,
    borderCurve: 'continuous', borderRadius: around(radius.sm, PAD),
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.card,
  },
  flush: { marginHorizontal: 0 },
  money: { flexDirection: 'row', alignItems: 'baseline', gap: PAD },
  what: { fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: color.text },
  amount: { ...figures, fontSize: 15, lineHeight: 20, color: color.text },
  muted: { color: color.secondary },
  rule: { height: 1, backgroundColor: color.border },
  total: { fontFamily: font.title, fontSize: 17, lineHeight: 22, color: color.text },
  totalAmount: { fontSize: 22, lineHeight: 28 },
});
