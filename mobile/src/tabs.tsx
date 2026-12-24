// The apps' glass tabs, moved here from the people app (app/src/app/(tabs)/_layout.tsx) on 7 Dec 2026 so Orbit HQ can
// use them too; each passes its own chat orb (HQ's opens Orbit AI).
// The people app's tabs (owner, 15 Nov 2026: "add Tab Nav", "Home Search"), our own since 19 Nov 2026 (owner, from a
// reference AI app: "can i get same kind of tabs?", "make our own tab, that fits in both ios and android"): a glass
// capsule low on the screen, the open tab under a lighter pill with its icon and label side by side, and the chat orb
// beside it, the same on iOS and Android. The pill follows a finger dragged along the bar and settles on the tab it's
// let go over ("also need move with finger"). expo-router's headless tabs (expo-router/ui) switch the screens; the
// capsule is the TabList. The screens keep clear of it through the bottom safe area, which under the tabs includes the
// bar (Screens), so a screen pads its bottom by insets.bottom. Both hide while the keyboard is up, so Android doesn't
// lift them over it. Icons are Phosphor filled ("use filled instead of duotone"), the PNGs in mobile/assets/tabs made
// by app/scripts/icons.mjs: the open tab's in a Lilac to Indigo gradient, the others in the text colour ("move other
// gradiant to active, for other use text color"); the labels in DM Sans 600 ("add some font weight").
// On tablets an app can pass `layout` (owner, 24 Dec 2026; the people app does, HQ doesn't): portrait centres the capsule
// at its own size, landscape stands it up as a rail on the left edge, the icon over the label and the orb at the bottom.
import { alpha, role } from '@orbit/tokens';
import { router, useIsFocused, type Href } from 'expo-router';
import { TabList, Tabs, TabSlot, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  type ImageSourcePropType,
  Keyboard,
  LayoutAnimation,
  PanResponder,
  type PanResponderGestureState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

// The capsule's and the orb's glass is dark (owner, 19 Nov 2026: "also need glass", "make bg glass, dark"); where there's
// no Liquid Glass it's the fill, dark enough that the page doesn't show through the labels.
import { DARK_TINT as DARK, Glass } from './glass';
import { ORB } from './orbitSays';
import { BAR, barAfterScroll, barBottom, barSide, GAP, type Layout, RAIL, RAIL_ORB, TabBarScroll, TabBarSmall } from './tabBar';
import { color, font, stoneAt } from './theme';

const PAD = 4; // round the pill inside the capsule
const DISC = BAR - 8; // the orb's art inside its ring; app/scripts/chat-orb.cjs renders it at 44
const RAIL_TAB = { width: 60, height: 72, gap: 4 }; // a tab on the rail

/** A tab: its route's name and href, its label, and its icon closed and open (`on`), as in TAB_ICONS. */
export type Tab = { name: string; href: Href; label: string; icon: ImageSourcePropType; on: ImageSourcePropType };

/**
 * The chat orb beside the capsule: what a tap on it (or on its bubble) does, and the bubble's line for the open tab,
 * drawn afresh each time it shows (the people app's orbNudge), with `nudgeOff` once the bubble is gone for good.
 */
export type TabsOrb = { onPress: () => void; nudge?: (tab: string) => string; nudgeOff?: boolean };

/** The tab icons, closed and open, made by app/scripts/icons.mjs. */
export const TAB_ICONS = {
  home: { icon: require('../assets/tabs/home.png'), on: require('../assets/tabs/home-on.png') },
  search: { icon: require('../assets/tabs/search.png'), on: require('../assets/tabs/search-on.png') },
} as const;

/** The tabs layout: the open tab's screen under a glass capsule of `tabs`, with the chat orb beside it if `orb`.
 * Pass `tabs` as a constant: a new array each render rebuilds the drag handler, mid-drag too. `layout` is the window's,
 * for an app with tablet screens; without it the bar is the phone's at every width. */
export function GlassTabs({ tabs, orb, layout = 'phone' }: { tabs: readonly Tab[]; orb?: TabsOrb; layout?: Layout }) {
  const rail = layout === 'landscape';
  const insets = useSafeAreaInsets();
  const bottom = barBottom(insets.bottom, Platform.OS === 'ios', layout);
  const keyboard = useKeyboardShown();
  const [shrunk, onScroll, setSmall] = useShrink();
  const small = shrunk && !rail; // the rail never shrinks
  const [open, setOpen] = useState(0); // the open tab, as its button reports it
  // A tab opens with the bar wide, so its top bar shows whole (Home's city line, Search's chips fold with the bar).
  useEffect(() => setSmall(false), [open, rail, setSmall]);
  const { width } = useWindowDimensions();
  const side = barSide(width, layout);
  const right = orb ? side + BAR + GAP : side; // no orb, no room kept for it
  // One tab's width in the wide capsule, which keeps room for the orb if there is one; on the rail, a tab's step down.
  const slot = rail ? RAIL_TAB.height + RAIL_TAB.gap : (width - side - right - 2 * PAD) / tabs.length;
  const pill = usePill(tabs, slot, open, small, rail);
  const railHeight = tabs.length * slot - RAIL_TAB.gap + 2 * PAD;
  return (
    <Tabs style={styles.root}>
      <Screens bottom={rail ? insets.bottom : bottom + BAR} left={rail ? RAIL : insets.left} onScroll={rail ? noShrink : onScroll} small={small} />
      <TabList asChild>
        {/* One style object: TabList's Slot refuses an array on its child. Small, it's a circle round the open tab. */}
        <Glass
          {...pill.panHandlers}
          tint={DARK}
          style={StyleSheet.flatten([rail ? [styles.rail, { height: railHeight, marginTop: -railHeight / 2 }] : [styles.capsule, { bottom, left: side }, small ? styles.small : { right }], keyboard && styles.hidden])}
        >
          {!small && <Animated.View style={[styles.pill, rail ? styles.railSlider : [styles.slider, { width: slot }], { transform: [rail ? { translateY: pill.at } : { translateX: pill.at }] }]} />}
          {tabs.map((t, i) => (
            <TabTrigger key={t.name} name={t.name} href={t.href} asChild>
              <TabButton tab={t} index={i} small={small} rail={rail} onGrow={() => setSmall(false)} onOpen={setOpen} />
            </TabTrigger>
          ))}
        </Glass>
      </TabList>
      {orb && !keyboard && <ChatOrb bottom={bottom} side={side} rail={rail} onPress={orb.onPress} />}
      {orb?.nudge && (
        <OrbNudge tab={tabs[open].name} bottom={bottom} side={side} rail={rail} hidden={small || keyboard} orb={orb} nudge={orb.nudge} />
      )}
    </Tabs>
  );
}

const noShrink = () => {};

// The open tab's screen, told the bar's room as part of the bottom safe area (the rail's, of the left one), where to send its scroll and whether the
// bar is small (Home's and Search's top bars fold with it).
function Screens({ bottom, left, onScroll, small }: { bottom: number; left: number; onScroll: (y: number) => void; small: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaInsetsContext.Provider value={{ ...insets, bottom, left }}>
      <TabBarScroll.Provider value={onScroll}>
        <TabBarSmall.Provider value={small}>
          <TabSlot />
        </TabBarSmall.Provider>
      </TabBarScroll.Provider>
    </SafeAreaInsetsContext.Provider>
  );
}

// The pill: it springs to the open tab, and a drag along the bar (down the rail) carries it under the finger; let go, it settles
// on the nearest tab and opens it. A tap still goes to the tab under it; only a drag of more than 6pt moves the pill.
function usePill(tabs: readonly Tab[], slot: number, open: number, small: boolean, rail: boolean) {
  const [at] = useState(() => new Animated.Value(open * slot));
  const settle = useCallback(
    (i: number) => Animated.spring(at, { toValue: i * slot, useNativeDriver: true, speed: 18, bounciness: 6 }).start(),
    [slot, at],
  );
  useEffect(() => settle(open), [open, settle]);
  const panHandlers = useMemo(() => {
    // From the open tab, under the finger, never past the first or last tab.
    const under = (d: number) => Math.min(Math.max(open * slot + d, 0), slot * (tabs.length - 1));
    const along = (g: PanResponderGestureState) => (rail ? g.dy : g.dx);
    const across = (g: PanResponderGestureState) => (rail ? g.dx : g.dy);
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => !small && Math.abs(along(g)) > 6 && Math.abs(along(g)) > Math.abs(across(g)),
      onPanResponderGrant: () => at.stopAnimation(),
      onPanResponderMove: (_, g) => at.setValue(under(along(g))),
      onPanResponderRelease: (_, g) => {
        const i = Math.round(under(along(g)) / slot);
        settle(i);
        if (i !== open) router.navigate(tabs[i].href);
      },
      onPanResponderTerminate: () => settle(open),
    }).panHandlers;
  }, [tabs, open, slot, small, rail, settle, at]);
  return { at, panHandlers };
}

// Small after a scroll down past the first few points, wide again on any scroll up or back at the top, the change
// animated by LayoutAnimation (the capsule's width, the labels and the other tab going).
function useShrink() {
  const [small, setSmallNow] = useState(false);
  const now = useRef(false);
  const lastY = useRef(0);
  const setSmall = useCallback((next: boolean) => {
    if (now.current === next) return;
    now.current = next;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setSmallNow(next);
  }, []);
  const onScroll = useCallback(
    (y: number) => {
      const next = barAfterScroll(y, y - lastY.current);
      lastY.current = y;
      if (next !== null) setSmall(next);
    },
    [setSmall],
  );
  return [small, onScroll, setSmall] as const;
}

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> & {
  tab: Tab;
  index: number;
  small: boolean;
  rail: boolean;
  onGrow: () => void;
  onOpen: (index: number) => void;
};

// Small, only the open tab shows, as its icon on the pill; tapping it opens the bar out again.
function TabButton({ tab, index, small, rail, onGrow, onOpen, isFocused, onPress, ...props }: TabButtonProps) {
  useEffect(() => {
    if (isFocused) onOpen(index);
  }, [isFocused, index, onOpen]);
  return (
    <Pressable
      {...props}
      onPress={small ? onGrow : onPress}
      accessibilityRole="tab"
      accessibilityLabel={tab.label}
      accessibilityState={{ selected: isFocused }}
      style={[styles.tab, rail && styles.railTab, small && (isFocused ? styles.pill : styles.hidden)]}
    >
      <Image source={isFocused ? tab.on : tab.icon} style={[isFocused ? styles.icon : styles.plain, rail && styles.railIcon]} />
      {!small && <Text style={[styles.label, rail && styles.railLabel]} {...(rail && { numberOfLines: 1, maxFontSizeMultiplier: 1.4 })}>{tab.label}</Text>}
    </Pressable>
  );
}

// The chat orb (owner, 19 Nov 2026: "a separate circle on right side"): a glass ring like the capsule round a gradient
// disc with the splash's orbits (app/scripts/chat-orb.cjs). It opens the chat, not built yet.
function ChatOrb({ bottom, side, rail, onPress }: { bottom: number; side: number; rail: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Chat"
      style={({ pressed }) => [styles.orb, { bottom }, rail ? { left: RAIL_ORB.left } : { right: side }, pressed && { opacity: 0.8 }]}
    >
      <Glass style={[styles.ring, rail && styles.railRing]} tint={DARK}>
        <Image source={ORB} style={[styles.disc, rail && styles.railDisc]} />
      </Glass>
    </Pressable>
  );
}

// A bubble over the orb asking people to try the chat (owner, 19 Nov 2026: "add bubble at tab for ai button to make it
// use with a message. dont use same for all", then "make the bubble show every time chat isn't open"). Its line is the
// app's nudge, in the people app orbNudge's (mobile/src/tabBar.ts), for the tab, the hour and the day, drawn afresh
// each time the tabs come into view (the app opening, a tab switch, back from the chat or any page). It stays up while
// the tabs are in view, out of the way while the bar is small or the keyboard is up; a tap opens the chat. Once the
// chat has been used it's gone for good ("make the bubble disappear after chat is used once", app/src/chatUsed.ts,
// passed in as nudgeOff). On the bar's dark glass with a rim, two glass dots leading down to the orb ("add rim and
// glass to bubble", "and point to orb"). Styled as Orbit's own chat bubble, its tail corner by the orb.
const NUDGE_DELAY_MS = 1200;
const NUDGE_ROUND = 18;
// Light, so it stands out on the dark app, with Charcoal words, as the chat's Send (owner, 19 Nov 2026: "to make it
// better visibility, any backshade for it. or make the tint lighter"); a soft Shade shadow parts it from posters.
const LIGHT = stoneAt(0.85);
function OrbNudge({ tab, bottom, side, rail, hidden, orb, nudge }: { tab: string; bottom: number; side: number; rail: boolean; hidden: boolean; orb: TabsOrb; nudge: (tab: string) => string }) {
  const inView = useIsFocused(); // false while the chat, or any page, is over the tabs
  const used = !!orb.nudgeOff;
  // Read when the bubble shows, so a new nudge function each render doesn't restart its timer.
  const line = useRef(nudge);
  line.current = nudge;
  const [text, setText] = useState<string | null>(null);
  const [fade] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!inView || used) return;
    const show = setTimeout(() => {
      setText(line.current(tab));
      Animated.timing(fade, { toValue: 1, duration: 280, useNativeDriver: true }).start();
    }, NUDGE_DELAY_MS);
    return () => {
      clearTimeout(show);
      fade.setValue(0);
      setText(null);
    };
  }, [tab, inView, used, fade]);
  if (!text || hidden || used) return null;
  return (
    <Animated.View
      style={[styles.nudge, rail ? [styles.railNudge, { bottom }] : { right: side, bottom: bottom + BAR + 2 }, { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }]}
      accessibilityLiveRegion="polite"
    >
      <Pressable onPress={orb.onPress} accessibilityRole="button" accessibilityHint="Opens the chat" style={[styles.shade, { borderCurve: 'continuous', borderRadius: NUDGE_ROUND }, rail && { flexShrink: 1 }]}>
        <Glass tint={LIGHT} style={styles.nudgeBubble}>
          <Text style={styles.nudgeText}>{text}</Text>
          <View style={[styles.rim, styles.rimLight, { borderCurve: 'continuous', borderRadius: NUDGE_ROUND }]} pointerEvents="none" />
        </Glass>
      </Pressable>
      {/* Two glass dots, smaller toward the orb, pointing the bubble at it, centred over it (on the rail, beside it). */}
      {[9, 5].map((d) => (
        <View key={d} style={[styles.shade, { borderCurve: 'continuous', borderRadius: d / 2, marginRight: rail ? 0 : BAR / 2 - d / 2 }]}>
          <Glass tint={LIGHT} style={[styles.nudgeDot, { width: d, height: d, borderCurve: 'continuous', borderRadius: d / 2 }]}>
            <View style={[styles.rim, styles.rimLight, { borderCurve: 'continuous', borderRadius: d / 2 }]} pointerEvents="none" />
          </Glass>
        </View>
      ))}
    </Animated.View>
  );
}

function useKeyboardShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const subs = [
      Keyboard.addListener('keyboardDidShow', () => setShown(true)),
      Keyboard.addListener('keyboardDidHide', () => setShown(false)),
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);
  return shown;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.ground },
  capsule: {
    position: 'absolute',
    height: BAR,
    borderCurve: 'continuous', borderRadius: BAR / 2,
    padding: PAD,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  small: { width: BAR },
  // The rail: the capsule stood up, half its height over the middle (marginTop, above).
  rail: { position: 'absolute', left: 20, top: '50%', width: RAIL_TAB.width + 2 * PAD, borderCurve: 'continuous', borderRadius: RAIL_TAB.width / 2 + PAD, padding: PAD, gap: RAIL_TAB.gap, overflow: 'hidden' },
  railTab: { flexDirection: 'column', gap: 4 },
  railSlider: { position: 'absolute', left: PAD, right: PAD, top: PAD, height: RAIL_TAB.height, borderRadius: RAIL_TAB.width / 2 },
  railIcon: { width: 22, height: 22 },
  railLabel: { fontSize: 12, lineHeight: 15 },
  railRing: { width: RAIL_ORB.size, height: RAIL_ORB.size, borderRadius: RAIL_ORB.size / 2 },
  railDisc: { width: RAIL_ORB.size - 10, height: RAIL_ORB.size - 10, borderRadius: RAIL_ORB.size / 2 - 5 },
  hidden: { display: 'none' },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderCurve: 'continuous', borderRadius: (BAR - 2 * PAD) / 2 },
  pill: { backgroundColor: stoneAt(0.14), borderWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.24), borderCurve: 'continuous', borderRadius: (BAR - 2 * PAD) / 2 },
  slider: { position: 'absolute', left: PAD, top: PAD, bottom: PAD },
  icon: { width: 20, height: 20 },
  plain: { width: 20, height: 20, tintColor: color.text },
  label: { fontFamily: font.label, fontSize: 14, color: color.text }, // DM Sans 600
  orb: { position: 'absolute' },
  nudge: {
    position: 'absolute',
    maxWidth: 240,
    alignItems: 'flex-end',
    gap: 3,
  },
  // Beside the orb, level with its middle.
  railNudge: { left: RAIL_ORB.left + RAIL_ORB.size + 4, minHeight: RAIL_ORB.size, flexDirection: 'row-reverse', alignItems: 'center' },
  // The soft Shade shadow, on each glass shape. boxShadow follows the rounded corners and draws only outside them, so
  // see-through glass needs no solid fill (a plain shadow on a see-through view is redrawn pixel by pixel, and React
  // Native warns). Its blur is twice the old shadowRadius 14: iOS halves it.
  shade: { boxShadow: [{ offsetX: 0, offsetY: 6, blurRadius: 28, color: alpha(role.shadow, 0.7) }] },
  nudgeBubble: { paddingVertical: 10, paddingHorizontal: 14, borderCurve: 'continuous', borderRadius: NUDGE_ROUND },
  nudgeDot: { overflow: 'hidden' },
  // The glass's rim: Liquid Glass draws no border of its own.
  rim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.28) },
  nudgeText: { fontFamily: font.medium, fontSize: 14, lineHeight: 19, color: color.ground },
  rimLight: { borderColor: color.text }, // a bright edge on the light glass
  ring: { width: BAR, height: BAR, borderCurve: 'continuous', borderRadius: BAR / 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  disc: { width: DISC, height: DISC, borderCurve: 'continuous', borderRadius: DISC / 2 },
});
