// The HQ-look parts, shared by Orbit HQ and the partner apps (moved from hq/src/ui.tsx and fields.tsx, plan NB28 PLAY4):
// frosted pills for every button, glass fields, outlined Charcoal cards of text rows between hairlines, never icons (a >
// on a row that opens is the one mark).
import { alpha, functional } from '@orbit/tokens';
import { Children, Fragment, type ReactNode, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, type TextInputProps, type TextProps, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useAmounts } from './amounts';
import { changeOf, figureParts } from './format';
import { DARK_TINT, Glass } from './glass';
import { cellsAfter } from './signinSteps';
import { color, figures, font, space, stoneAt } from './theme';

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
export const MEDIUM = font.title; // headings: Inverter, from the theme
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
export function Stat({ value, label, change }: { value: string; label: ReactNode; change?: ReactNode }) {
  return (
    <View style={styles.stat} accessible>
      <Amount style={styles.statValue}>{value}</Amount>
      <View style={styles.statFoot}>
        <Text style={styles.statLabel}>{label}</Text>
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
  const { seen, voice } = useAmounts();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={voice(count === undefined ? label : `${count} ${label}`)} style={({ pressed }) => pressed && styles.pressed}>
      <Glass style={styles.pagePill}>
        {count !== undefined && <Text style={styles.pagePillCount}>{count}</Text>}
        <Text style={styles.pagePillText}>{seen(label)}</Text>
      </Glass>
    </Pressable>
  );
}

/** A short line's numbers in Inverter (figureParts), its words in the line's own style. Put inside the line's Text. Its ₹
 * amounts hide with Hide amounts (amounts.ts) unless told `show`: an amount being typed or confirmed, a price being set,
 * the fee plans. A line that can hold one goes in an Amount, whose label says what's hidden. */
export function Figures({ children, show = false }: { children: string; show?: boolean }) {
  const { seen } = useAmounts();
  return figureParts(show ? children : seen(children)).map((part, i) =>
    i % 2 ? (
      <Text key={i} style={styles.figures}>
        {part}
      </Text>
    ) : (
      part
    ),
  );
}

const PAISE = /^(.*₹[\d,]+)(\.\d+)$/;

/** A ₹ amount, or a line with some, as the app's own formatter wrote it: a Text with its numbers in figures, hidden with
 * Hide amounts unless told `show`. Hidden, a screen reader hears "hidden amount", not the mask's dots. `big`: a head's
 * figure, its paise at half its size in grey (pattern 33). `words` go before it for a screen reader ("Ready to ask: "). */
export function Amount({ children, big = false, show = false, words, style, accessibilityLabel, ...rest }: Omit<TextProps, 'children'> & { children: string; big?: boolean; show?: boolean; words?: string }) {
  const { hidden, said, voice } = useAmounts();
  const label = accessibilityLabel ?? (words && words + children);
  const at = big && (show || !hidden) ? PAISE.exec(children) : null;
  const { fontSize = 0, letterSpacing = 0 } = StyleSheet.flatten(style) ?? {};
  return (
    <Text {...rest} style={style} accessibilityLabel={show ? label : label ? said(label) : voice(children)}>
      <Figures show={show}>{at ? at[1]! : children}</Figures>
      {at && <Text style={[styles.paise, { fontSize: fontSize / 2, letterSpacing: letterSpacing / 2 }]}>{at[2]}</Text>}
    </Text>
  );
}

/** A card, which goes only round a graph. No margin of its own: a page sets layout.side, a carousel its own. */
export function GraphCard({ children }: { children: ReactNode }) {
  return <View style={styles.graphCard}>{children}</View>;
}

/** A graph's small switch, in its card's head: Week | Month, Total | By day. One is always on. */
export function Segments<T extends string>({ label, options, value, onChange }: { label: string; options: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={styles.segments} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o === value;
        return (
          <Pressable
            key={o}
            onPress={() => onChange(o)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            hitSlop={{ top: 8, bottom: 8 }}
            style={[styles.segment, on && styles.segmentOn]}
          >
            <Text style={[styles.segmentText, on && styles.segmentTextOn]}>{o}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Every button: frosted glass, a Stone label, fully round. Small is the 32pt pill; `dark` floats over the page; `muted`
 * greys the label of one that waits (Resend in 0:24). */
export function Pill({ label, onPress, dark = false, muted = false, spoken }: { label: string; onPress?: () => void; dark?: boolean; muted?: boolean; spoken?: string }) {
  const { said, voice } = useAmounts();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={spoken === undefined ? voice(label) : said(spoken)} hitSlop={6} style={({ pressed }) => pressed && styles.pressed}>
      <Glass tint={dark ? DARK_TINT : undefined} style={styles.pill}>
        <Text style={[styles.pillText, muted && styles.mutedText]}>
          <Figures>{label}</Figures>
        </Text>
      </Glass>
    </Pressable>
  );
}

/** The wide button a step ends with (Continue): frosted, 52 tall, across the page's margins. Faded while it can't go. `show`:
 * its amount is what the tap confirms, so it never hides. */
export function Wide({ label, onPress, disabled = false, muted = false, show = false }: { label: string; onPress: () => void; disabled?: boolean; muted?: boolean; show?: boolean }) {
  const { seen, voice } = useAmounts();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={show ? undefined : voice(label)} accessibilityState={{ disabled }} style={({ pressed }) => [disabled && styles.off, pressed && styles.pressed]}>
      <Glass style={styles.wide}>
        <Text style={[styles.wideText, muted && styles.mutedText]}>{show ? label : seen(label)}</Text>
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
  segments: { padding: 3, borderWidth: 1, borderColor: color.border, borderRadius: 999, flexDirection: 'row' },
  segment: { paddingVertical: 4, paddingHorizontal: 14, borderRadius: 999 },
  segmentOn: { backgroundColor: stoneAt(0.12) },
  segmentText: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  segmentTextOn: { fontFamily: font.label, color: color.text },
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
  paise: { ...figures, color: color.secondary }, // a head figure's paise, half its size (Amount)
  hairline: { height: StyleSheet.hairlineWidth, marginVertical: layout.pad / 2, backgroundColor: stoneAt(0.12) },
});

// Join's fields (sign-in take, approved 22 Nov 2026), shared by Sign in and a paper to sign: a 52-tall round field and
// the six code cells. They draw and take typing only; what a full code does is the screen's.

// A field and a code cell: plainly round, Stone at 6% inside a 16% outline, 56% while it has the cursor.
export const BOX = { borderWidth: 1, borderColor: stoneAt(0.16), backgroundColor: stoneAt(0.06) } as const;
export const ON = { borderColor: stoneAt(0.56) } as const;
const WRONG = { borderColor: alpha(functional.amber, 0.56) } as const; // a code the API refused, still in the cells
const CELL = 60;

// A field, plainly round, outlined brighter while it has the cursor. `prefix`: "+91" before a number, past a hairline.
export function Input({ prefix, ...input }: TextInputProps & { prefix?: string }) {
  const [on, setOn] = useState(false);
  return (
    <View style={[fieldStyles.box, on && ON]}>
      {prefix && (
        <>
          <Text style={fieldStyles.prefix}>{prefix}</Text>
          <View style={fieldStyles.divider} />
        </>
      )}
      <TextInput
        style={[fieldStyles.boxText, (input.keyboardType === 'phone-pad' || input.keyboardType === 'number-pad') && figures]}
        placeholderTextColor={stoneAt(0.4)}
        selectionColor={color.accent}
        autoCorrect={false}
        {...input}
        onFocus={() => setOn(true)}
        onBlur={() => setOn(false)}
      />
    </View>
  );
}

// The 6-digit code. `onChange` gets digits only, at most six. `wrong`: every cell edged amber (Play Partner's NewCodeWrong),
// and what's typed or pasted next starts a new code (cellsAfter).
export function CodeCells({ value, onChange, autoFocus = false, wrong = false }: { value: string; onChange: (digits: string) => void; autoFocus?: boolean; wrong?: boolean }) {
  const [on, setOn] = useState(autoFocus);
  return (
    // Six round cells drawn from one input laid over them, which takes typing, pasting and the phone's autofill.
    <View>
      {/* Drawing only: screen readers read the input, not each cell. */}
      <View style={fieldStyles.cellRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <View key={i} style={[fieldStyles.cell, on && i === Math.min(value.length, 5) && ON, wrong && WRONG]}>
            {value[i] ? <Text style={fieldStyles.digit}>{value[i]}</Text> : on && i === value.length && <View style={fieldStyles.caret} />}
          </View>
        ))}
      </View>
      <TextInput
        style={fieldStyles.hidden}
        accessibilityLabel="6-digit code"
        value={value}
        onChangeText={(t) => onChange(cellsAfter(value, t, wrong))}
        onFocus={() => setOn(true)}
        onBlur={() => setOn(false)}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        caretHidden
        autoFocus={autoFocus}
      />
    </View>
  );
}

const fieldStyles = StyleSheet.create({
  box: { ...BOX, height: layout.button, paddingHorizontal: 20, borderRadius: layout.button / 2, flexDirection: 'row', alignItems: 'center', gap: 10 },
  boxText: { flex: 1, height: '100%', fontFamily: font.text, fontSize: 16, color: color.text },
  prefix: { ...figures, fontSize: 16, color: color.secondary },
  divider: { width: 1, height: 20, backgroundColor: stoneAt(0.24) },
  cellRow: { flexDirection: 'row', gap: space.small },
  cell: { ...BOX, flex: 1, height: CELL, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  digit: { ...figures, fontSize: 24, color: color.text },
  caret: { width: 2, height: 26, borderRadius: 1, backgroundColor: color.text },
  hidden: { ...StyleSheet.absoluteFill, opacity: 0.01 }, // not 0, which some phones take as not there and skip for autofill
});
