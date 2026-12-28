// Orbit Station's parts, drawn as the Orbit app draws its own (Today take 1, approved 22 Nov 2026): a tab's top (the
// venue's logo and name, and your circle), frosted pills and circles for buttons, chips, and the short sheet on the glass
// with its X.
import { hideAmounts, useAmounts } from '@orbit/mobile/amounts';
import { Glass } from '@orbit/mobile/glass';
import { OrbitSays } from '@orbit/mobile/orbitSays';
import { color, figures, font, groundAt, space, stoneAt } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { figParts } from '../figs';
import { useSession } from '../session';
import type { Venue } from './day';

const CARET = require('../../assets/tabs/caret.png');

/**
 * The new look's top (Play Partner's boards): the venue's logo and name, with a caret where you can switch venues (not
 * Desk), and your initial in a circle; both open You, where your venues are.
 */
export function Top({ venue, caret }: { venue: Venue; caret: boolean }) {
  const insets = useSafeAreaInsets();
  const name = useSession()?.me.name?.trim();
  const you = () => router.push('/you');
  return (
    <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
      <Pressable
        onPress={caret ? you : undefined}
        disabled={!caret}
        accessibilityRole={caret ? 'button' : 'header'}
        accessibilityLabel={caret ? `${venue.name}, switch venue` : venue.name}
        style={({ pressed }) => [styles.switcher, pressed && styles.pressed]}
      >
        <View style={[styles.mark, { backgroundColor: venue.bg }]}>
          <Text style={[styles.markText, { color: venue.fg }]}>{venue.initials}</Text>
        </View>
        <Text style={styles.venueName} numberOfLines={1}>
          {venue.name}
        </Text>
        {caret && <Image source={CARET} style={styles.caret} />}
      </Pressable>
      <Pressable onPress={you} accessibilityRole="button" accessibilityLabel="You" hitSlop={4} style={({ pressed }) => pressed && styles.pressed}>
        <Glass style={styles.you}>
          <View style={styles.face}>
            <Text style={styles.faceText}>{name ? name[0]!.toUpperCase() : '·'}</Text>
          </View>
        </Glass>
      </Pressable>
    </View>
  );
}

/**
 * A section's heading, 40 below what's above it, with an optional grey word at the right ("All time"), or beside the title
 * when a button has the right (`right`: Next up's Week).
 */
export function Section({ title, aside, right }: { title: string; aside?: string; right?: ReactNode }) {
  const words = (
    <>
      <Text style={styles.h2} accessibilityRole="header">
        {title}
      </Text>
      {aside && <Text style={styles.aside}>{aside}</Text>}
    </>
  );
  return (
    <View style={[styles.section, !!right && styles.centred]}>
      {right ? <View style={[styles.grow, styles.beside]}>{words}</View> : words}
      {right}
    </View>
  );
}

/**
 * A frosted pill with its label: Check in, Block, a sheet's main button (`wide`). A label with numbers in it (JSX)
 * passes `spoken`, the same words as a string.
 */
export function Pill({ label, onPress, disabled, wide, spoken }: { label: ReactNode; onPress?: () => void; disabled?: boolean; wide?: boolean; spoken?: string }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={spoken} accessibilityState={{ disabled }} hitSlop={4} style={({ pressed }) => [disabled && styles.off, pressed && styles.pressed]}>
      <Glass style={wide ? styles.wide : styles.pill}>
        <Text style={wide ? styles.wideText : styles.pillText}>{label}</Text>
      </Glass>
    </Pressable>
  );
}

/** A frosted 44pt circle with − or +. */
export function Round({ label, glyph, onPress, disabled }: { label: string; glyph: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} hitSlop={4} style={({ pressed }) => [disabled && styles.off, pressed && styles.pressed]}>
      <Glass style={styles.round}>
        <Text style={styles.glyph}>{glyph}</Text>
      </Glass>
    </Pressable>
  );
}

/** − n + */
export function Stepper({ n, min, max, onChange, label }: { n: number; min: number; max: number; onChange: (n: number) => void; label: string }) {
  return (
    <View style={styles.stepper}>
      <Round glyph="−" label={`Fewer ${label}`} disabled={n <= min} onPress={() => onChange(n - 1)} />
      <Text style={styles.count}>{n}</Text>
      <Round glyph="+" label={`More ${label}`} disabled={n >= max} onPress={() => onChange(n + 1)} />
    </View>
  );
}

/** One of a row of choices; the picked one lighter. */
export function Chip({ label, on, onPress }: { label: ReactNode; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} hitSlop={4} style={[styles.chip, on && styles.chipOn]}>
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

/** Orbit's bubble inside a sheet, which already has the page's margins. */
export function SheetSays(props: Omit<ComponentProps<typeof OrbitSays>, 'top'>) {
  return (
    <View style={styles.sheetSays}>
      <OrbitSays top={0} {...props} />
    </View>
  );
}

/**
 * A short sheet on the glass: the title and its line, the X, then what's in it, which scrolls clear of the keyboard and
 * lets a drag put the keyboard away (a number pad has no return key).
 */
export function Sheet({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.sheetScroll}
      bounces={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={[styles.sheet, { paddingBottom: Math.max(insets.bottom, space.big) }]}
    >
      <Glass style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, styles.shade]} />
      <View style={styles.sheetHead}>
        <View style={styles.grow}>
          <Text style={styles.sheetTitle} accessibilityRole="header">
            {title}
          </Text>
          {note && <Text style={styles.sheetNote}>{note}</Text>}
        </View>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}>
          <Glass style={styles.x}>
            <Image source={require('../../assets/tabs/close.png')} style={styles.xMark} />
          </Glass>
        </Pressable>
      </View>
      {children}
    </ScrollView>
  );
}

/** A line built from numbers and fixed words, its numbers (figs.ts) in figures. Never a name or other typed text. Its ₹
 * amounts hide with Hide amounts, unless `show`: one being confirmed. */
export const figs = (line: string, show = false) => <Figs line={line} show={show} />;
function Figs({ line, show }: { line: string; show: boolean }) {
  const { seen } = useAmounts();
  return figParts(show ? line : seen(line)).map((p, i) => (i % 2 ? <Text key={i} style={styles.num}>{p}</Text> : p));
}

/** Money's switch, in both apps: hides every ₹ amount in the app, on this phone (session.ts keeps it). */
export function HideAmounts() {
  const { hidden } = useAmounts();
  return (
    <View style={styles.hide}>
      <Text style={styles.hideText}>Hide amounts</Text>
      <Switch value={hidden} onValueChange={hideAmounts} trackColor={{ true: color.accent, false: color.track }} thumbColor={color.text} accessibilityLabel="Hide amounts" />
    </View>
  );
}

/** "2 PCs", "6 PCs blocked", its count in figures; the kind's words are the host's, so never through figs(). */
export const whatFigs = (what: string, n: number): ReactNode =>
  what.startsWith(`${n} `) ? (
    <>
      {figs(String(n))}
      {what.slice(String(n).length)}
    </>
  ) : (
    what
  );

export function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/today');
}

export const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  top: { paddingHorizontal: 20, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  switcher: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  mark: { width: 32, height: 32, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  markText: { fontFamily: font.headline, fontSize: 13 },
  venueName: { flexShrink: 1, fontFamily: font.headline, fontSize: 24, lineHeight: 30, color: color.text },
  caret: { width: 14, height: 14, marginTop: 3, tintColor: color.secondary },
  you: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  face: { width: 38, height: 38, borderRadius: 19, backgroundColor: color.fill, alignItems: 'center', justifyContent: 'center' },
  faceText: { fontFamily: font.headline, fontSize: 16, color: color.text },
  pill: { height: 36, paddingHorizontal: 16, borderRadius: 18, justifyContent: 'center', overflow: 'hidden' },
  pillText: { fontFamily: font.title, fontSize: 14, color: color.text },
  wide: { height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  wideText: { fontFamily: font.title, fontSize: 16, color: color.text },
  off: { opacity: 0.38 },
  pressed: { opacity: 0.7 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  glyph: { fontFamily: font.title, fontSize: 19, lineHeight: 22, color: color.text },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.small },
  count: { minWidth: 18, textAlign: 'center', ...figures, fontSize: 15, color: color.text },
  num: { ...figures }, // a number inside a line: its size and colour are the line's
  hide: { marginTop: 16, marginHorizontal: 20, minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  hideText: { flexShrink: 1, fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.text }, // as a Switch row's label
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.24) },
  chipOn: { backgroundColor: stoneAt(0.16), borderColor: stoneAt(0.5) },
  chipText: { fontFamily: font.medium, fontSize: 14, color: color.text },
  sheetSays: { marginHorizontal: -20 },
  sheetScroll: { flexGrow: 0 },
  sheet: { paddingTop: space.big, paddingHorizontal: 20, gap: 18, overflow: 'hidden' },
  shade: { backgroundColor: groundAt(0.55) },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sheetTitle: { fontFamily: font.headline, fontSize: 20, lineHeight: 26, color: color.text },
  sheetNote: { marginTop: 2, fontFamily: font.medium, fontSize: 14, color: color.secondary },
  x: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  xMark: { width: 12, height: 12, tintColor: color.text },
  label: { fontFamily: font.medium, fontSize: 12, lineHeight: 16, color: color.secondary },
  section: { marginTop: 40, marginBottom: 12, marginHorizontal: 20, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  centred: { alignItems: 'center' },
  beside: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 12 },
  h2: { fontFamily: font.headline, fontSize: 18, lineHeight: 24, color: color.text },
  aside: { fontFamily: font.text, fontSize: 13, color: color.secondary },
  input: { height: 44, borderRadius: 22, paddingHorizontal: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.24), backgroundColor: stoneAt(0.08), color: color.text, fontFamily: font.text, fontSize: 15 },
  field: { gap: space.small },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.small },
  frow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 36 },
});
