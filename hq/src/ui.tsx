// Orbit HQ's parts, copied from Event Partner's (host/src/launch/ui.tsx): frosted pills for every button, glass fields,
// outlined Charcoal cards of text rows between hairlines, never icons (a > on a row that opens is the one mark).
import { DARK_TINT, Glass } from '@orbit/mobile/glass';
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import { Children, Fragment, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { changeOf, figureParts } from './format';

// The owner's layout numbers for every screen. @orbit/tokens has only the 6 corner and the 8 and 24 gaps, so the rest
// live here.
export const layout = {
  side: 20, // page margin at the left and right
  float: 16, // a floating bar's margin
  block: space.big, // header to content, and between blocks (24)
  section: 40, // above a section heading
  heading: 16, // a section heading to its content
  pad: 16, // a card's padding
  corner: 22, // a card's corner, continuous (cards only: pills, fields and bubbles stay plainly round)
  button: 52, // a wide button's height
} as const;

const EDGE = 1; // a card's outline
export const MEDIUM = 'PlusJakartaSans_500Medium'; // headings (loaded in app/_layout.tsx)
const CHEVRON = require('../assets/chevron.png');

export function Section({ title }: { title: string }) {
  return (
    <Text style={styles.h2} accessibilityRole="header">
      {title}
    </Text>
  );
}

/** A screen's title, beside a Back control where there is one; no description line. `right` holds Home's profile button. */
export function Header({ title, onBack, backDisabled = false, right }: { title: string; onBack?: () => void; backDisabled?: boolean; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      {onBack && (
        <Pressable
          onPress={onBack}
          disabled={backDisabled}
          accessibilityRole="button"
          accessibilityLabel="Back"
          accessibilityState={{ disabled: backDisabled }}
          style={({ pressed }) => [backDisabled && styles.off, pressed && styles.pressed]}
        >
          <Glass tint={DARK_TINT} style={styles.round}>
            <Svg width={18} height={18} viewBox="0 0 16 16">
              <Path d="M10 3.5L5.5 8l4.5 4.5" fill="none" stroke={color.text} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Glass>
        </Pressable>
      )}
      <Text style={[styles.title, onBack && styles.titleBack]} accessibilityRole="header" numberOfLines={2}>
        {title}
      </Text>
      {right}
    </View>
  );
}

/** A big number with its label after it (never above), and a ChangePill beside the label when there is one. */
export function Stat({ value, label, change }: { value: string; label: string; change?: ReactNode }) {
  return (
    <View style={styles.stat} accessible>
      <Text style={styles.statValue}>{value}</Text>
      <View style={styles.statFoot}>
        <Text style={styles.statLabel}>
          <Figures>{label}</Figures>
        </Text>
        {change}
      </View>
    </View>
  );
}

/** This week against last week, "+12%" or "−4%" (format.ts). No pill when there is no last week to compare. */
export function ChangePill({ now, last }: { now: number; last?: number | null }) {
  const change = changeOf(now, last);
  if (!change) return null;
  return (
    <View style={[styles.change, styles[change.dir]]}>
      <Text style={[styles.changeText, change.dir === 'flat' && styles.flatText]}>{change.text}</Text>
    </View>
  );
}

/** A frosted round pill that opens a page: an optional count in bold, then what it is ("3 event requests"). */
export function PagePill({ label, count, onPress }: { label: string; count?: number | string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => pressed && styles.pressed}>
      <Glass style={styles.pagePill}>
        {count !== undefined && <Text style={styles.pagePillCount}>{count}</Text>}
        <Text style={styles.pagePillText}>{label}</Text>
      </Glass>
    </Pressable>
  );
}

/** A short line's numbers in Inverter (figureParts), its words in the line's own style. Put inside the line's Text. */
export function Figures({ children }: { children: string }) {
  return figureParts(children).map((part, i) =>
    i % 2 ? (
      <Text key={i} style={styles.figures}>
        {part}
      </Text>
    ) : (
      part
    ),
  );
}

/** A card, which goes only round a graph. No margin of its own: a page sets layout.side, a carousel its own. */
export function GraphCard({ children }: { children: ReactNode }) {
  return <View style={styles.graphCard}>{children}</View>;
}

/** Every button: frosted glass, a Stone label, fully round. Small is the 32pt pill; `dark` floats over the page. */
export function Pill({ label, onPress, dark = false, spoken }: { label: string; onPress?: () => void; dark?: boolean; spoken?: string }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={spoken} hitSlop={6} style={({ pressed }) => pressed && styles.pressed}>
      <Glass tint={dark ? DARK_TINT : undefined} style={styles.pill}>
        <Text style={styles.pillText}>
          <Figures>{label}</Figures>
        </Text>
      </Glass>
    </Pressable>
  );
}

/** The wide button a step ends with (Continue): frosted, 52 tall, across the page's margins. Faded while it can't go. */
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
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={{ top: layout.pad / 2, bottom: layout.pad / 2 }} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Text style={styles.label}>{label}</Text>
      <Image source={CHEVRON} style={styles.chevron} />
    </Pressable>
  );
}

/** A card of rows between hairlines: only for Account's settings (every other card goes round a graph). */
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
  pageTitle: { marginHorizontal: layout.side, fontFamily: font.headline, fontSize: 30, lineHeight: 36, letterSpacing: -0.3, color: color.text },
  pressed: { opacity: 0.7 },
  h2: { marginTop: layout.section, marginBottom: layout.heading, marginHorizontal: layout.side, fontFamily: MEDIUM, fontSize: 18, lineHeight: 22, color: color.text },
  header: { marginHorizontal: layout.side, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  round: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  title: { flex: 1, fontFamily: MEDIUM, fontSize: 24, lineHeight: 30, color: color.text },
  titleBack: { fontSize: 20, lineHeight: 26 },
  stat: { gap: 6 },
  statValue: { ...figures, fontSize: 40, lineHeight: 40, color: color.text },
  statFoot: { flexDirection: 'row', alignItems: 'center', gap: space.small },
  statLabel: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  change: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  up: { backgroundColor: color.accent },
  down: { backgroundColor: color.love },
  flat: { backgroundColor: color.raised },
  changeText: { ...figures, fontSize: 12, lineHeight: 16, color: color.onAccent },
  flatText: { color: color.text },
  pagePill: { height: 40, paddingHorizontal: 16, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 6, overflow: 'hidden' },
  pagePillCount: { ...figures, fontSize: 14, color: color.text },
  pagePillText: { fontFamily: font.text, fontSize: 14, color: color.text },
  graphCard: { padding: layout.pad, borderRadius: layout.corner, borderCurve: 'continuous', borderWidth: EDGE, borderColor: color.border },
  pill: { height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  pillText: { fontFamily: font.title, fontSize: 13, color: color.text },
  out: { marginTop: space.big, marginHorizontal: layout.side, flexDirection: 'row' }, // a lone Sign out pill below the content
  off: { opacity: 0.4 },
  wide: { height: layout.button, borderRadius: layout.button / 2, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  wideText: { fontFamily: font.title, fontSize: 14, color: color.text },
  mutedText: { color: color.secondary },
  field: { gap: 6 },
  fieldLabel: { fontFamily: font.medium, fontSize: 12, color: color.secondary },
  input: { height: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center', overflow: 'hidden' },
  codeBox: { height: 56, paddingHorizontal: 16, borderRadius: 28, justifyContent: 'center', overflow: 'hidden' },
  inputText: { height: '100%', fontFamily: font.text, fontSize: 15, color: color.text },
  codeText: { ...figures, fontSize: 24, letterSpacing: 12, textAlign: 'center' },
  row: { minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: space.small },
  label: { flex: 1, fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.text },
  note: { marginTop: space.small, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  chevron: { width: 14, height: 14, tintColor: color.secondary },
  card: { marginHorizontal: layout.side, padding: layout.pad, borderRadius: layout.corner, borderCurve: 'continuous', borderWidth: EDGE, borderColor: color.border, backgroundColor: color.card },
  figures, // a number inside a line (Figures)
  hairline: { height: StyleSheet.hairlineWidth, marginVertical: layout.pad / 2, backgroundColor: stoneAt(0.12) },
});
