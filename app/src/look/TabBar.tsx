// The app's own tab bar (APP53 S13): Home and Search on one glass pill, the orb beside it, which opens the chat, and now and
// then the orb's line between them. It folds to one disc while a page scrolls down. From 700 wide it stands on the left edge.
// A note stands in the tabs' place while it's up (src/notes.ts), the open tab's disc beside it.
// expo-router's headless tabs switch the screens. A tab's screen keeps clear of the bar through its safe area: under the tabs
// the bottom one has the bar in it, and the left one the tabs on the left edge.
import { alpha, palette } from '@orbit/tokens';
import { type Href, router, useIsFocused } from 'expo-router';
import { TabList, Tabs, TabSlot, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, Keyboard, LayoutAnimation, type LayoutChangeEvent, PanResponder, type PanResponderGestureState, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glass, NoGlass, useAccessibility } from '../glass';
import { hideNote, noteNow, noteTapped, onNote, type Shown, useNoteInTabs, useNoteStays } from '../notes';
import { BAR, barAfterScroll, barBottom, barSide, type BarTicket, BESIDE, GAP, lineRoom, PAIR, RAIL, RAIL_ORB, RAIL_TABS, SIDE, tabAgain, TabBarScroll, TabBarSmall, useBarTicket } from '../tabBar';
import { color, font } from '../theme';
import { useLargeText, useLayout, useLessMotion, useMove } from '../useLayout';
import { discStays } from './beside';
import { Button, Round } from './Button';
import { Line, type LineName } from './icons';
import { EASE, time } from './motion';
import { SOLID, useSeeThrough } from './Panel';
import { fade, gap, text, tone } from './sizes';
import { T } from './T';

const ORB = require('../../assets/orb.png');
const PAD = 4; // round the lit pill inside the bar
const TAB = BAR - 2 * PAD;
const RAIL_TAB = { width: RAIL - 2 * PAD, height: 76 };

export type Tab = { name: string; href: Href; label: string; icon: LineName };
/** The orb: what a tap does, and its line for the open tab, asked for afresh each time it shows; never longer than `most`
 * letters, and none once `quiet`. */
export type Orb = { onPress: () => void; line: (tab: string, most: number) => string | null; quiet: boolean };

/** Pass `tabs` as a constant: a new array each render rebuilds the drag, mid-drag too. */
export function TabBar({ tabs, orb }: { tabs: readonly Tab[]; orb: Orb }) {
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const { rail } = useLayout();
  const clear = useSeeThrough();
  const keys = useKeyboardShown();
  const bottom = barBottom(insets.bottom, Platform.OS === 'ios');
  const side = barSide(width);
  const [open, setOpen] = useState(0); // the open tab, as its own button reports it
  const { folded, onScroll, setFolded, ease } = useFold(rail);
  const held = useBarTicket();
  const ticket = held && !rail && tabs[open]!.name === 'index' ? held : null; // Home's
  // A note takes the tabs' place while this page is in view: the open tab's disc beside it, or nothing where there's no room.
  const inView = useIsFocused();
  const notes = inView && !rail && !keys;
  useNoteInTabs(notes);
  const note = useBarNote(notes, ease);
  const noted = notes ? note.at : null;
  const aside = ticket?.beside && !noted ? BESIDE + GAP : 0;
  const says = useLine(tabs[open]!.name, orb, lineRoom(width, Math.min(fontScale, text.body.large / text.body.size)), rail || folded || keys || aside > 0 || noted !== null, ease);
  // A tab opens with the bar whole, and so does a turn to or from the left edge.
  useEffect(() => setFolded(false), [open, rail, setFolded]);

  const wide = width - 2 * side - aside - GAP - BAR;
  const words = says === null && (rail || wide >= LEAST); // the tabs' own, which the orb's line takes the place of
  const slot = rail ? RAIL_TAB.height + PAD : words ? (wide - 2 * PAD) / tabs.length : TAB + PAD;
  const beside = width - 2 * side - 2 * (BAR + GAP); // between the disc and the orb
  const disc = noted ? discStays(beside, noted.words, noted.acts) : folded;
  const pill = usePill(tabs, slot, open, disc, rail);
  const face = clear ? alpha(palette.charcoal, 0.8) : SOLID;
  return (
    <Tabs style={styles.root}>
      <Screens bottom={rail ? insets.bottom : bottom + BAR} left={rail ? RAIL : insets.left} onScroll={onScroll} folded={folded}>
        {/* Not over the pocket, which the tabs stand on. */}
        {!rail && !keys && (!ticket || ticket.beside || ticket.open || folded) && <View style={[styles.ground, { height: bottom + BAR + 18 }]} />}
      </Screens>
      <TabList asChild>
        {/* One style object: TabList's Slot refuses an array on its child. */}
        <Glass
          {...pill.panHandlers}
          tint={rail && clear ? RAIL_GLASS : face}
          style={StyleSheet.flatten([rail ? styles.rail : [styles.bar, { bottom, left: side }, disc ? styles.disc : words ? { right: side + aside + BAR + GAP } : styles.pair], (keys || (noted && !disc)) && styles.hidden])}>
          {!disc && (
            <Animated.View
              style={[
                styles.lit,
                rail ? styles.railLit : { width: words ? slot : TAB, height: TAB, borderRadius: TAB / 2 },
                { transform: [rail ? { translateY: pill.at } : { translateX: pill.at }] },
              ]}
            />
          )}
          {tabs.map((t, i) => (
            <TabTrigger key={t.name} name={t.name} href={t.href} asChild>
              <TabButton tab={t} index={i} folded={disc} words={words} rail={rail} onUnfold={() => (hideNote(), setFolded(false))} onOpen={setOpen} />
            </TabTrigger>
          ))}
        </Glass>
      </TabList>
      {says !== null && (
        <Pressable
          onPress={orb.onPress}
          accessibilityRole="button"
          accessibilityHint="Opens Ask Orbit"
          accessibilityLiveRegion="polite"
          style={({ pressed }) => [styles.line, { bottom, left: side + PAIR + GAP, right: side + BAR + GAP }, pressed && styles.pressed]}>
          <Glass tint={clear ? alpha('#1e1e22', 0.9) : SOLID} style={styles.lineFace}>
            <T line={1.2} ink={palette.pearl} textBreakStrategy="balanced" style={styles.says}>
              {says}
            </T>
          </Glass>
        </Pressable>
      )}
      <NoGlass>
        {notes && note.measures}
        {noted && <NoteInBar key={noted.note.id} note={noted.note} stays={note.stays} style={{ bottom, left: side + (disc ? BAR + GAP : 0), right: side + BAR + GAP }} />}
      </NoGlass>
      {ticket && !keys && !noted && (ticket.beside || (folded && !ticket.open)) && <InBar ticket={ticket} style={ticket.beside ? { bottom, right: side, width: BESIDE } : { bottom, left: side + BAR + GAP, right: side + BAR + GAP }} />}
      {!keys && (
        <Pressable
          onPress={orb.onPress}
          accessibilityRole="button"
          accessibilityLabel="Ask Orbit"
          style={({ pressed }) => [styles.orb, rail ? styles.railOrb : { bottom, right: side + aside }, pressed && styles.pressed]}>
          <Glass tint={face} style={[styles.ring, { width: rail ? RAIL_ORB : BAR, height: rail ? RAIL_ORB : BAR }]}>
            <Image source={ORB} style={{ width: (rail ? RAIL_ORB : BAR) - 2 * PAD, height: (rail ? RAIL_ORB : BAR) - 2 * PAD }} accessibilityIgnoresInvertColors />
          </Glass>
        </Pressable>
      )}
    </Tabs>
  );
}

const LEAST = 180; // the tabs need this much for their words

// The pocket's ticket, slipped into the bar: it comes up from where the pocket was.
function InBar({ ticket: t, style }: { ticket: BarTicket; style: { bottom: number; left?: number; right: number; width?: number } }) {
  const move = useMove();
  const [there] = useState(() => new Animated.Value(t.beside ? 1 : 0));
  useEffect(() => move(there, 1, time.move), [move, there]);
  const c = tone[t.pearl ? 'pearl' : 'iris'];
  return (
    <Animated.View style={[styles.line, style, { opacity: there, transform: [{ translateY: there.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }] }]}>
      <Pressable onPress={t.onPress} accessibilityRole="button" accessibilityLabel={t.says} accessibilityHint="Opens your tickets" style={({ pressed }) => [styles.ticket, { backgroundColor: c.fill }, pressed && styles.pressed]}>
        <T strong line={1.15} ink={c.text} numberOfLines={1}>
          {t.big}
        </T>
        <T size="small" line={1.2} ink={c.soft} numberOfLines={1}>
          {t.small}
        </T>
      </Pressable>
    </Animated.View>
  );
}

// The note there is, once how wide its words and what's to tap are is known: that says whether the disc can stay.
type Measured = { note: Shown; words: number; acts: number };
function useBarNote(here: boolean, ease: (fades?: boolean) => void) {
  const [note, setNote] = useState(noteNow);
  const stays = useNoteStays();
  const [sizes, setSizes] = useState<{ id: number; words?: number; acts?: number }>();
  useEffect(
    () =>
      onNote(() => {
        if (here && noteNow() === null) ease(); // the tabs open out again
        setNote(noteNow());
      }),
    [ease, here],
  );
  const has = (what: 'words' | 'acts') => (e: LayoutChangeEvent) => {
    const wide = Math.ceil(e.nativeEvent.layout.width);
    if (!note || (sizes?.id === note.id && sizes[what] === wide)) return;
    ease(false); // the note has its own way in
    setSizes((s) => ({ ...(s?.id === note.id ? s : { id: note.id }), [what]: wide }));
  };
  const { words, acts } = sizes?.id === note?.id && sizes ? sizes : {};
  const at: Measured | null = note && words !== undefined && acts !== undefined ? { note, words, acts } : null;
  // Never seen: the words and the buttons once over, each as wide as it wants to be.
  const measures = note && (
    <View key={`${note.id} measured`} style={styles.measures} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View onLayout={has('words')}>
        <T strong line={1.15} numberOfLines={1}>
          {note.text}
        </T>
      </View>
      <View onLayout={has('acts')}>
        <NoteActs note={note} stays={stays} />
      </View>
    </View>
  );
  return { at, stays, measures };
}

function NoteActs({ note, stays }: { note: Shown; stays: boolean }) {
  return (
    <View style={styles.noteActs}>
      {note.action && <Button steady label={note.action.label} onPress={() => noteTapped(note)} />}
      {stays && <Round icon="close" label="Close" onPress={hideNote} />}
    </View>
  );
}

// The note beside the orb. It opens out from its middle as the tabs fold; with less motion it only fades in.
function NoteInBar({ note, stays, style }: { note: Shown; stays: boolean; style: { bottom: number; left: number; right: number } }) {
  const clear = useSeeThrough();
  const large = useLargeText();
  const still = useLessMotion();
  const [there] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(there, { toValue: 1, duration: time.step, easing: Easing.bezier(...EASE), useNativeDriver: true }).start();
  }, [there]);
  const acts = stays || note.action !== undefined;
  return (
    <Animated.View style={[styles.line, style, { opacity: there, transform: [{ scaleX: there.interpolate({ inputRange: [0, 1], outputRange: [still ? 1 : 0.5, 1] }) }] }]}>
      <Glass tint={clear ? alpha('#1c1b22', 0.94) : SOLID} style={[styles.note, acts && styles.noteTapped]}>
        <View style={styles.noteWords}>
          <T strong line={1.15} ink={palette.pearl} numberOfLines={large ? 3 : note.small === undefined ? 2 : 1}>
            {note.text}
          </T>
          {note.small !== undefined && (
            <T size="small" line={1.2} ink={alpha(palette.pearl, 0.76)} numberOfLines={large ? 2 : 1}>
              {note.small}
            </T>
          )}
        </View>
        {acts && <NoteActs note={note} stays={stays} />}
      </Glass>
    </Animated.View>
  );
}

const RAIL_GLASS = alpha('#26252c', 0.9);

// The open tab's screen, told the bar's room as part of its safe area, where to send its scroll, and whether the bar's folded.
// What it's given stands over the screen and under the bar: the page goes dark before it.
function Screens({ bottom, left, onScroll, folded, children }: { bottom: number; left: number; onScroll: (y: number) => void; folded: boolean; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <>
      <SafeAreaInsetsContext.Provider value={{ ...insets, bottom, left }}>
        <TabBarScroll.Provider value={onScroll}>
          <TabBarSmall.Provider value={folded}>
            <TabSlot />
          </TabBarSmall.Provider>
        </TabBarScroll.Provider>
      </SafeAreaInsetsContext.Provider>
      {children}
    </>
  );
}

// Folded after a scroll down past the first few points, whole again on any scroll up or at the top. Never with a screen
// reader, which would lose a tab. What's in the bar changes places in one drawn move, or at once with less motion.
function useFold(rail: boolean) {
  const still = useLessMotion();
  const read = useAccessibility('screenReaderChanged');
  const [folded, set] = useState(false);
  const now = useRef(false);
  const last = useRef(0);
  // `fades`: what's new fades in too, unless it does that by itself.
  const ease = useCallback(
    (fades = true) => {
      const fade = { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity };
      if (!still) LayoutAnimation.configureNext({ duration: time.change, ...(fades && { create: fade }), update: { type: fade.type }, delete: fade });
    },
    [still],
  );
  const setFolded = useCallback(
    (next: boolean) => {
      if (now.current === next) return;
      now.current = next;
      ease();
      set(next);
    },
    [ease],
  );
  const held = rail || read;
  const onScroll = useCallback(
    (y: number) => {
      const next = held ? false : barAfterScroll(y, y - last.current);
      last.current = y;
      if (next !== null) setFolded(next);
    },
    [held, setFolded],
  );
  return { folded, onScroll, setFolded, ease };
}

// The orb's line: a moment after the tabs come into view, for long enough to read, and then the tabs have their words back.
const WAIT_MS = 1200;
const STAY_MS = 8000;
function useLine(tab: string, orb: Orb, most: number, away: boolean, ease: () => void) {
  const inView = useIsFocused(); // false while the chat, or any page, is over the tabs
  const [says, setSays] = useState<string | null>(null);
  const line = useRef(() => orb.line(tab, most));
  useEffect(() => {
    line.current = () => orb.line(tab, most);
  });
  const { quiet } = orb;
  useEffect(() => {
    if (!inView || quiet) return;
    const turn = (to: string | null) => {
      ease();
      setSays(to);
    };
    const show = setTimeout(() => turn(line.current()), WAIT_MS);
    const end = setTimeout(() => turn(null), WAIT_MS + STAY_MS);
    return () => {
      clearTimeout(show);
      clearTimeout(end);
      setSays(null);
    };
  }, [ease, inView, quiet, tab]);
  return away || quiet ? null : says;
}

// The lit pill: it moves to the open tab, and a finger drawn along the bar carries it; let go, it goes to the nearest tab and
// opens it. Only a drag of more than 6 moves it, so a tap is still a tap.
function usePill(tabs: readonly Tab[], slot: number, open: number, folded: boolean, rail: boolean) {
  const move = useMove();
  const [at] = useState(() => new Animated.Value(open * slot));
  const settle = useCallback((i: number) => move(at, i * slot, time.move), [at, move, slot]);
  const was = useRef(slot);
  useEffect(() => {
    // The bar itself changing (its words going, a turn of the screen) isn't a move along it.
    if (was.current === slot) settle(open);
    else at.setValue(open * slot);
    was.current = slot;
  }, [at, open, settle, slot]);
  const panHandlers = useMemo(() => {
    const under = (d: number) => Math.min(Math.max(open * slot + d, 0), slot * (tabs.length - 1)); // never past the last tab
    const along = (g: PanResponderGestureState) => (rail ? g.dy : g.dx);
    const across = (g: PanResponderGestureState) => (rail ? g.dx : g.dy);
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => !folded && Math.abs(along(g)) > 6 && Math.abs(along(g)) > Math.abs(across(g)),
      onPanResponderGrant: () => at.stopAnimation(),
      onPanResponderMove: (_, g) => at.setValue(under(along(g))),
      onPanResponderRelease: (_, g) => {
        const i = Math.round(under(along(g)) / slot);
        settle(i);
        if (i !== open) router.navigate(tabs[i]!.href);
      },
      onPanResponderTerminate: () => settle(open),
    }).panHandlers;
  }, [tabs, open, slot, folded, rail, settle, at]);
  return { at, panHandlers };
}

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> & { tab: Tab; index: number; folded: boolean; words: boolean; rail: boolean; onUnfold: () => void; onOpen: (index: number) => void };

// Folded, only the open tab is there, and a tap opens the bar out again. Whole, a tap on the open tab goes up to the top.
function TabButton({ tab, index, folded, words, rail, onUnfold, onOpen, isFocused, onPress, ...props }: TabButtonProps) {
  useEffect(() => {
    if (isFocused) onOpen(index);
  }, [isFocused, index, onOpen]);
  const ink = isFocused ? palette.pearl : alpha(palette.pearl, 0.86);
  return (
    <Pressable
      {...props}
      hitSlop={{ top: PAD, bottom: PAD }} // the bar's whole height: a solid bar's own edge leaves the tab itself a little under 44
      onPress={folded ? onUnfold : isFocused ? () => tabAgain(tab.name) : onPress}
      accessibilityRole="tab"
      accessibilityLabel={tab.label}
      accessibilityState={{ selected: isFocused }}
      style={[rail ? styles.railTab : words ? styles.tab : styles.icon, folded && !isFocused && styles.hidden]}>
      <Line name={tab.icon} size={rail ? 24 : 20} color={ink} weight={2} />
      {words && !folded && (
        <T strong line={rail ? 1.1 : 1.25} ink={ink} numberOfLines={1}>
          {tab.label}
        </T>
      )}
    </Pressable>
  );
}

function useKeyboardShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const subs = [Keyboard.addListener('keyboardDidShow', () => setShown(true)), Keyboard.addListener('keyboardDidHide', () => setShown(false))];
    return () => subs.forEach((s) => s.remove());
  }, []);
  return shown;
}

const railTop = -(RAIL_TABS + gap.part + RAIL_ORB) / 2; // the tabs and the orb, centred down the edge

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.ground },
  ground: { position: 'absolute', left: 0, right: 0, bottom: 0, pointerEvents: 'none', backgroundImage: `linear-gradient(180deg, ${fade(palette.charcoal, 0, 0.94, (t) => `${t * 64}%`, 4)})` },
  bar: { position: 'absolute', height: BAR, borderRadius: BAR / 2, padding: PAD, flexDirection: 'row', overflow: 'hidden' },
  pair: { width: PAIR, gap: PAD },
  disc: { width: BAR },
  rail: { position: 'absolute', left: SIDE, top: '50%', marginTop: railTop, width: RAIL, height: RAIL_TABS, borderRadius: 38, borderCurve: 'circular', padding: PAD, gap: PAD, overflow: 'hidden' },
  hidden: { display: 'none' },
  lit: { position: 'absolute', left: PAD, top: PAD, backgroundColor: alpha(palette.pearl, 0.18) },
  railLit: { ...RAIL_TAB, borderRadius: 34 },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  icon: { width: TAB, height: TAB, alignItems: 'center', justifyContent: 'center' },
  railTab: { ...RAIL_TAB, alignItems: 'center', justifyContent: 'center', gap: 6 },
  line: { position: 'absolute' },
  ticket: { minHeight: BAR, borderRadius: BAR / 2, paddingHorizontal: gap.block, justifyContent: 'center' },
  lineFace: { minHeight: BAR, borderRadius: BAR / 2, paddingHorizontal: gap.row, paddingVertical: 5, alignItems: 'center', justifyContent: 'center' },
  says: { fontFamily: font.medium, textAlign: 'center' },
  measures: { position: 'absolute', left: 0, top: 0, width: 2000, flexDirection: 'row', alignItems: 'flex-start', opacity: 0, pointerEvents: 'none' },
  note: { minHeight: BAR, borderRadius: BAR / 2, paddingLeft: gap.block, paddingRight: gap.block, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: gap.small },
  noteTapped: { paddingRight: PAD, paddingVertical: PAD },
  noteWords: { flexShrink: 1 },
  noteActs: { flexDirection: 'row', alignItems: 'center', gap: gap.small, flexShrink: 0 },
  orb: { position: 'absolute' },
  railOrb: { left: SIDE + (RAIL - RAIL_ORB) / 2, top: '50%', marginTop: railTop + RAIL_TABS + gap.part },
  ring: { borderRadius: RAIL_ORB / 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  pressed: { opacity: 0.8 },
});
