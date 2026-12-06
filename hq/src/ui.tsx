// Orbit HQ's parts, copied from Event Partner's (host/src/launch/ui.tsx): frosted pills for every button, glass fields,
// outlined Charcoal cards of text rows between hairlines, never icons (a > on a row that opens is the one mark).
import { DARK_TINT, Glass } from '@orbit/mobile/glass';
import { color, font, radius, space, stoneAt } from '@orbit/mobile/theme';
import { Children, Fragment, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

const PAD = 16; // a text card's padding (owner, 19 Nov 2026: "remember for cards add proper padding")
const EDGE = 1; // its outline
const CARD = radius.sm + PAD + EDGE; // corners nest outward from the 6
const CHEVRON = require('../assets/chevron.png');

export function Section({ title }: { title: string }) {
  return (
    <Text style={styles.h2} accessibilityRole="header">
      {title}
    </Text>
  );
}

/** Every button: frosted glass, a Stone label, fully round. Small is the 32pt pill; `dark` floats over the page. */
export function Pill({ label, onPress, dark = false, spoken }: { label: string; onPress?: () => void; dark?: boolean; spoken?: string }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={spoken} hitSlop={6} style={({ pressed }) => pressed && styles.pressed}>
      <Glass tint={dark ? DARK_TINT : undefined} style={styles.pill}>
        <Text style={styles.pillText}>{label}</Text>
      </Glass>
    </Pressable>
  );
}

/** The wide button a step ends with (Continue): frosted, 50 tall, across the page's margins. Faded while it can't go. */
export function Wide({ label, onPress, disabled = false, muted = false }: { label: string; onPress: () => void; disabled?: boolean; muted?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }} style={({ pressed }) => [disabled && styles.off, pressed && styles.pressed]}>
      <Glass style={styles.wide}>
        <Text style={[styles.wideText, muted && styles.mutedText]}>{label}</Text>
      </Glass>
    </Pressable>
  );
}

/** A labelled field: the label small and grey above a 44 pill, or a 56 one for a code (`code`). */
export function Field({ label, code = false, ...input }: TextInputProps & { label: string; code?: boolean }) {
  return (
    <View style={styles.field}>
      {!code && <Text style={styles.fieldLabel}>{label}</Text>}
      <Glass style={code ? styles.codeBox : styles.input}>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={color.secondary}
          selectionColor={color.accent}
          style={[styles.inputText, code && styles.codeText]}
          {...input}
        />
      </Glass>
    </View>
  );
}

/** One line in a card that opens something: its label and a >. */
export function Row({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={{ top: PAD / 2, bottom: PAD / 2 }} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Text style={styles.label}>{label}</Text>
      <Image source={CHEVRON} style={styles.chevron} />
    </Pressable>
  );
}

/** A card of rows between hairlines. */
export function Card({ children }: { children: ReactNode }) {
  const rows = Children.toArray(children); // drops the false and null of rows shown only sometimes
  return (
    <View style={styles.card}>
      {rows.map((row, i) => (
        <Fragment key={i}>
          {i > 0 && <View style={styles.hairline} />}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

export const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.ground },
  pageTitle: { marginHorizontal: 20, fontFamily: font.headline, fontSize: 30, lineHeight: 36, letterSpacing: -0.3, color: color.text },
  pressed: { opacity: 0.7 },
  h2: { marginTop: space.big, marginBottom: 16, marginHorizontal: 20, fontFamily: font.headline, fontSize: 18, color: color.text },
  pill: { height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  pillText: { fontFamily: font.title, fontSize: 13, color: color.text },
  off: { opacity: 0.4 },
  wide: { height: 50, borderRadius: 25, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  wideText: { fontFamily: font.title, fontSize: 14, color: color.text },
  mutedText: { color: color.secondary },
  field: { gap: 6 },
  fieldLabel: { fontFamily: font.medium, fontSize: 12, color: color.secondary },
  input: { height: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center', overflow: 'hidden' },
  codeBox: { height: 56, paddingHorizontal: 16, borderRadius: 28, justifyContent: 'center', overflow: 'hidden' },
  inputText: { height: '100%', fontFamily: font.text, fontSize: 15, color: color.text },
  codeText: { fontFamily: font.price, fontSize: 24, letterSpacing: 12, textAlign: 'center' },
  row: { minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: space.small },
  label: { flex: 1, fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.text },
  note: { marginTop: space.small, marginHorizontal: 20, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  chevron: { width: 14, height: 14, tintColor: color.secondary },
  card: { marginHorizontal: 20, padding: PAD, borderRadius: CARD, borderWidth: EDGE, borderColor: color.border, backgroundColor: color.card },
  hairline: { height: StyleSheet.hairlineWidth, marginVertical: PAD / 2, backgroundColor: stoneAt(0.12) },
});
