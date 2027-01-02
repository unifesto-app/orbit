// The Search tab (owner, 15 Nov 2026: "build the Search Page"), from the Discover flow doc's Search section: one box,
// then the four chips, When and Free (owner: "keep only four"; since 19 Nov the three When chips are one capsule). With nothing typed or
// picked, the categories follow under "Explore" ("replace types with Explore") as a sideways row of cards (owner,
// 23 Dec 2026) and the languages (APP22), then everything coming up, so the tab is never blank.
// Otherwise: a one-line count, hosts and people that match (APP14), and the events as Home's rows.
// The new look and the tablets are the owner's of 24 Dec 2026 (src/useLayout.ts has the widths): on a tablet the headings
// go left, and rows run in two columns, or three in landscape, where the chips sit on the box's line at the right.
// No title (owner: "remove title search"): the box and the chips under it sit at the top under a glow, on their own
// dark glass, pinned over the page, which scrolls under them with nothing behind the bar. The page's scroll view comes
// first in the tree, so the tab bar watches it to shrink on scroll. What matches is src/search.ts.
import { type CategorySlug, categories, LANGUAGES, type LanguageSlug } from '@orbit/contract';
import { alpha, palette } from '@orbit/tokens';
import { router, useLocalSearchParams, usePathname } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Columns } from '../../columns';
import { DARK_TINT, Glass } from '../../glass';
import { useAds, useContent, usePromoted } from '../../content';
import { type Event, eventsApi, type Host, hostsOf, toEvent, toHost, toPlace, whereKept, whereOf } from '../../events';
import { markOf } from '../../hosts';
import { useKept } from '../../kept';
import { useSettledPlace } from '../../place';
import { OrbitAdStrip, STRIP } from '../../orbitAd';
import { askOrbit, OrbitSays } from '../../orbitSays';
import { ExploreRow } from '../../categories';
import { figureRuns, isNewHost, promoteOne } from '../../labels';
import { EventRow, Failed, HostRow, isPromoted, labelOf, OfflineNote, PersonRow, SEARCH_BOX, SearchBox, Waiting } from '../../rows';
import { countLine, firstUnseen, MAX_QUERY, search, WHEN, type When } from '../../search';
import { api, useDemo, useShown } from '../../session';
import { indiaDay } from '../../status';
import { useTabBarScroll, useTabBarSmall, useTabTop } from '../../tabBar';
import { color, figures, font, space, stoneAt } from '../../theme';
import { useLayout } from '../../useLayout';

const CHIP = 40; // the When capsule's and Free's height
const UNDER_BOX = 16; // from the box down to the chips (owner: "no gap after search box")
const CHIP_TEXT = 1.3; // how far the bar's chips grow with the phone's text size: past it they'd be cut off on one line
const BOX = 520; // the box's width in landscape, less when the chips need the room

export default function Search() {
  const insets = useSafeAreaInsets();
  const onTabScroll = useTabBarScroll(); // folds the tab bar on the way down
  const page = useTabTop('search');
  const { layout, margin, content: pageWidth } = useLayout();
  const phone = layout === 'phone';
  const landscape = layout === 'landscape';
  const left = insets.left + margin; // under the tabs the left safe area is the tabs' room on the left edge (src/look/TabBar.tsx)
  const inner = pageWidth - 2 * margin; // what the page has between its margins
  const content = useContent(); // Ask Orbit's chips, from Galaxy's App content (src/content.ts)
  const ad = useAds('search')[0];
  const promoted = usePromoted(); // events staff marked Promoted (src/content.ts)
  const [q, setQ] = useState('');
  const [when, setWhen] = useState<When>();
  const [free, setFree] = useState(false);
  const [category, setCategory] = useState<CategorySlug>();
  const [language, setLanguage] = useState<LanguageSlug>();
  // What's typed goes to the API after a 300 ms pause (the doc's "short pause"); chips go at once.
  const [typed, setTyped] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTyped(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const filters = { q: typed, when, free, category, language };
  const q0 = filters.q.trim();
  // Nothing typed or picked: the categories and languages to explore, then everything coming up. Otherwise the results.
  const browsing = !q0 && !when && !free && !category && !language;
  const place = useSettledPlace();
  const where = whereOf(place);
  const now = Date.now();
  // Browsing reads the same call as Home; anything typed or picked reads /public/search, the last results staying up
  // while the next load (src/events.ts).
  // With no signal, what was last loaded for the same place and search (src/kept.ts); Tonight and the like only from the
  // same day.
  const near = whereKept(where);
  const demo = useDemo(); // as Home
  const discover = useKept(browsing ? JSON.stringify([where, demo]) : null, () => eventsApi(api).discover(where), { keep: true, as: `discover|${near}` });
  const searched = useKept(browsing ? null : JSON.stringify([filters, where, demo]), () => eventsApi(api).search(filters, where), {
    keep: true,
    as: `search|${JSON.stringify([{ ...filters, q: q0 }, when && indiaDay(new Date(now).toISOString()), near])}`,
  });
  const shown = useShown(); // without the 21+ ones for someone under 21
  const cards = shown(
    browsing
      ? [...(discover.data?.near ?? []), ...(discover.data?.elsewhere ?? [])].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
      : (searched.data?.events ?? []).filter((c) => !language || c.languages?.includes(language)) // an API from before languages doesn't
  ).filter((c) => Date.parse(c.endsAt) > now); // a kept answer may have one that's over
  const events = cards.map((c) => toEvent(c));
  // Places to play (GET /public/places) sit under their tile: turfs and courts in Sports, gaming cafés in Gaming; `search`
  // finds them by what's typed.
  const placeList = useKept(JSON.stringify([where, demo]), () => eventsApi(api).places(where), { keep: true, as: `places|${near}` });
  const findable = (placeList.data?.places ?? []).map(toPlace);
  const apiHosts = hostsOf(cards);
  const hostOf = (id: string) => apiHosts.find((h) => h.id === id)!; // never missing: every event here is one of `cards`, each with its host
  // Hosts the API found by what you typed, then the places to play that match.
  const result = {
    events,
    hosts: [...new Map([...(browsing ? [] : (searched.data?.hosts ?? []).map(toHost)), ...search(filters, [], findable, now).hosts].map((h) => [h.id, h])).values()],
  };
  // One promoted event leads what's found (Boost), only if it matched; nothing is added.
  const found = { ...result, events: promoteOne(result.events, (e) => isPromoted(e, hostOf(e.hostId), promoted, now)) };
  const people = browsing ? [] : (searched.data?.people ?? []); // an API or a kept answer from before APP14 has none
  const answer = browsing ? discover : searched;
  const nothing = !!answer.data && !answer.loading && found.events.length === 0 && found.hosts.length === 0 && people.length === 0;
  // The first answer still on its way, or failed with nothing to show: one line in place of the events.
  const failed = answer.error && !answer.offline && <View style={[styles.bleed, styles.failed]}><Failed message={answer.error.message} retry={answer.reload} /></View>;
  const pending = !answer.data && (answer.loading || !failed ? <Waiting /> : failed);
  // While browsing, sections between Explore and Coming up (owner, 19 Nov 2026: "add more sections in search screen"):
  // up to three events each (two in portrait, a full line of its columns), none repeated in a later section; places to
  // play; hosts new on Orbit. Coming up keeps everything.
  const everything = { q: '', free: false };
  const [choice, weekend, freeOnes] = browsing
    ? firstUnseen(
        [
          found.events.filter((e) => labelOf(e, hostOf(e.hostId), promoted, now) === 'People’s choice'),
          search({ ...everything, when: 'weekend' }, events, [], now).events,
          search({ ...everything, free: true }, events, [], now).events,
        ],
        layout === 'portrait' ? 2 : 3,
      )
    : [[], [], []];
  const places = browsing ? findable.filter((h) => h.tile) : [];
  const newHosts = browsing
    ? apiHosts.filter((h) => isNewHost(h, now)).sort((a, b) => Date.parse(b.joined) - Date.parse(a.joined)).slice(0, 4)
    : [];
  const picked = categories.find((c) => c.slug === category);
  const spoken = LANGUAGES.find((l) => l.slug === language);
  // The box's and the chips' full heights, the plain ones until they're measured: both grow with the phone's text size,
  // and the chips when a category or language adds a line. In landscape they share one line.
  const [box, setBox] = useState(SEARCH_BOX);
  const [chips, setChips] = useState(CHIP);
  const bar = landscape ? Math.max(box, chips) : box + UNDER_BOX + chips;
  // Whether you're typing, so the chips don't fold then (Fold). Android's Back hides the keyboard without leaving the box.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => sub.remove();
  }, []);
  const seeAll = () => {
    setQ('');
    setWhen(undefined);
    setFree(false);
    setCategory(undefined);
    setLanguage(undefined);
  };
  // `when` in the link (Home's See all) turns that chip on alone, or with `all` clears what was picked. It's taken out of the link once
  // read, so the tab's own button never brings it back, and it goes when you return to Home, unless you've changed
  // anything since.
  const { when: asked } = useLocalSearchParams<{ when?: string }>();
  const path = usePathname();
  const [link, setLink] = useState<string>();
  const [linked, setLinked] = useState<When>();
  // Set while rendering, as React suggests for state that follows a prop.
  if (asked !== link) {
    setLink(asked);
    const chip = WHEN.find((w) => w.id === asked)?.id;
    if (asked === 'all') seeAll();
    if (chip) {
      seeAll();
      setWhen(chip);
      setLinked(chip);
    }
  } else if (linked && !asked && path === '/') {
    setLinked(undefined);
    if (when === linked && !q && !free && !category && !language) setWhen(undefined);
  }
  useEffect(() => {
    if (asked) router.setParams({ when: undefined });
  }, [asked]);

  // Events and hosts as rows in the page's columns, one alone keeping the whole width.
  const row = phone ? 20 : space.big;
  const across = (n: number) => (n > 1 ? { phone: 1, portrait: 2, landscape: 3 }[layout] : 1);
  // `quiet` drops the label, under a heading that already says it.
  const eventRows = (list: Event[], quiet = false) => (
    <Columns width={inner} across={across(list.length)} row={row} ruled>
      {list.map((e) => (
        <EventRow key={e.id} event={e} host={hostOf(e.hostId)} now={now} found bare kicker={quiet ? hostOf(e.hostId).name : true} />
      ))}
    </Columns>
  );
  const hostRows = (list: Host[]) => (
    <Columns width={inner} across={across(list.length)} row={row}>
      {list.map((h) => (
        <HostRow key={h.id} host={h} />
      ))}
    </Columns>
  );
  // A browsing section; nothing when it's empty. `onMore` adds a See all under it that turns on the matching chip.
  const section = (title: string, list: Event[], { quiet, onMore }: { quiet?: boolean; onMore?: () => void } = {}) =>
    list.length > 0 && (
      <>
        <Heading title={title} />
        {eventRows(list, quiet)}
        {onMore && (
          <View style={styles.more}>
            <Chip label="See all" on={false} onPress={onMore} />
          </View>
        )}
      </>
    );
  const pickedChips = (picked || spoken) && (
    <>
      {picked && <Chip label={picked.label} on onPress={() => setCategory(undefined)} />}
      {spoken && <Chip label={spoken.label} on onPress={() => setLanguage(undefined)} />}
    </>
  );

  return (
    <View style={styles.screen}>
      {/* A glow from the top (owner, 15 Nov 2026: "add accent from top"), fixed behind the page, in the orb's colours. */}
      <View style={[styles.glow, phone ? styles.glowPhone : styles.glowTablet]} />
      <ScrollView
        ref={page}
        keyboardShouldPersistTaps="handled" // one tap on a chip works with the keyboard up
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onTabScroll}
        contentContainerStyle={{
          // Starts under the pinned bar at its full height, so it doesn't move when the chips fold.
          paddingTop: insets.top + space.small + bar,
          // Clear of the tab bar, as on Home: under the tabs the bottom safe area includes it (@orbit/mobile/tabs).
          paddingBottom: insets.bottom + space.big,
          paddingLeft: left,
          paddingRight: margin,
        }}
      >
        {/* A failed read with last results still up: the failure over them, with a way to retry; with no
            signal, a line saying when this search's were read. */}
        {answer.data && failed}
        {answer.offline && <View style={styles.offline}><OfflineNote at={answer.offline} /></View>}
        {browsing ? (
          <View>
            {/* Orbit offers the chat first, its own four questions as your answers (the Orbit speaks take, 19 Nov). */}
            <View style={styles.bleed}>
              <OrbitSays
                ink
                top={phone ? space.big : 32}
                title="Not sure yet?"
                text="Ask me about events, places to play and hosts near you."
                answers={content.asks.map((ask) => ({ label: ask, onPress: () => askOrbit(ask) }))}
              />
            </View>
            <Heading title="Explore" script />
            <ExploreRow left={left} right={margin} onPress={setCategory} />
            <Heading title="In your language" />
            <View style={[styles.languages, !phone && styles.languagesLeft]}>
              {LANGUAGES.map((l) => (
                <Chip key={l.slug} label={l.label} on={false} onPress={() => setLanguage(l.slug)} />
              ))}
            </View>
            {section('People’s choice', choice, { quiet: true })}
            {section('This weekend', weekend, { onMore: () => setWhen('weekend') })}
            {/* One of Orbit's own ads, before the places to play (owner, 19 Nov 2026: "add one strip in search"). */}
            {/* A link to Search itself goes nowhere from here, so the strip is only read. */}
            {ad && <OrbitAdStrip ad={{ ...ad, href: ad.href === '/search' ? undefined : ad.href }} width={Math.min(inner, STRIP)} style={styles.strip} />}
            {places.length > 0 && (
              <>
                <Heading title="Places to play" />
                {hostRows(places)}
              </>
            )}
            {section('Free', freeOnes, { onMore: () => setFree(true) })}
            {newHosts.length > 0 && (
              <>
                <Heading title="New on Orbit" />
                {hostRows(newHosts)}
              </>
            )}
            {answer.data ? <Heading title="Coming up" /> : pending}
            {eventRows(found.events)}
          </View>
        ) : !answer.data ? (
          pending
        ) : nothing ? (
          // Orbit says so, as in the chat, 40 under the bar as a section; what you typed can go to the chat as it is.
          <View style={styles.bleed}>
            <OrbitSays
              ink
              top={40}
              title="Nothing here yet"
              text={q0 ? `Nothing for “${q0}” on Orbit yet. Try a shorter word or another category.` : `Try another day, or another ${language && !category ? 'language' : 'category'}.`}
              answers={[{ label: 'See all events', onPress: seeAll }, ...(q0 ? [{ label: 'Ask Orbit', onPress: () => askOrbit(q0) }] : [])]}
            />
          </View>
        ) : (
          // What was found (owner, 19 Nov 2026: picked "Left summary" from the section takes): the count on the left with
          // Clear on the right, which turns every filter off; then Hosts (or Places to play, for a category alone),
          // People and Events under left headings with their numbers. With only events, the rows straight after the count.
          <View>
            <View style={styles.summary}>
              <Text style={styles.summaryText} accessibilityLiveRegion="polite">
                {answer.loading
                  ? 'Searching…'
                  : figureRuns(countLine(found.events.length, filters), 1).map((r, i) => (i % 2 ? <Text key={i} style={styles.num}>{r}</Text> : r))}
              </Text>
              <Pressable onPress={seeAll} accessibilityRole="button" accessibilityLabel="Clear the search" hitSlop={6}>
                <Glass style={styles.chip} tint={DARK_TINT}>
                  <Text style={styles.clearText}>Clear</Text>
                </Glass>
              </Pressable>
            </View>
            {found.hosts.length > 0 && (
              <>
                <FoundHeading title={q0 ? 'Hosts' : 'Places to play'} count={found.hosts.length} />
                {hostRows(found.hosts)}
              </>
            )}
            {people.length > 0 && (
              <>
                <FoundHeading title="People" count={people.length} />
                <Columns width={inner} across={across(people.length)} row={row}>
                  {people.map((p) => (
                    <PersonRow key={p.id} person={{ ...p, ...markOf(p) }} />
                  ))}
                </Columns>
              </>
            )}
            {found.hosts.length + people.length === 0 ? (
              <View style={styles.rowsTop} />
            ) : (
              found.events.length > 0 && <FoundHeading title="Events" count={found.events.length} />
            )}
            {eventRows(found.events)}
          </View>
        )}
      </ScrollView>
      {/* Over the page, so it can reach up behind the clock. */}
      <View style={[styles.bar, landscape && styles.barLine, { paddingTop: insets.top + space.small, paddingLeft: left, paddingRight: margin }]}>
        {/* Nothing behind the box and chips: they're on their own dark glass (owner, 19 Nov 2026: "as cards are added,
            remove the header bg in both home and search"; glass faded in behind them once the page scrolled). */}
        {/* Glass like every control, so the glow shows through (owner: "search box bg is odd. blend everything and
            fix"), dark like the tab bar's since 19 Nov 2026. Nothing is behind it (owner: "the page can be dragged so
            remove the bg of search box"). */}
        <View style={landscape && styles.boxLine} onLayout={(e) => setBox(e.nativeEvent.layout.height)}>
          <SearchBox
            tint={DARK_TINT}
            onFocus={() => setTyping(true)}
            onBlur={() => setTyping(false)}
            value={q}
            onChangeText={setQ}
            placeholder="Events, hosts, people or areas"
            accessibilityLabel="Search events, hosts, people, areas or categories"
            autoCapitalize="none"
            maxLength={MAX_QUERY}
          />
        </View>
        {/* Pinned under the box, 16 below it (owner, 15 Nov 2026: "move the chips below the search with proper
            padding", after "move the chips from their to page" while the box still had a backdrop). Centred ("make
            the chips center"). One line, always (owner: "free is going to next line"): the When capsule's words shrink to
            fit before anything wraps. In landscape they're at the right of the box's line (owner, 24 Dec 2026), the
            picked category and language before them, so the bar stays one line. */}
        <Fold hold={typing || !!category || !!language} gap={landscape ? 0 : UNDER_BOX} onHeight={setChips}>
          <View style={styles.chips}>
            {landscape && pickedChips}
            <WhenCapsule when={when} onPick={setWhen} />
            {/* Free: its own capsule, the tab bar's lighter pill inside it when on, so it never changes width. */}
            <Pressable onPress={() => setFree(!free)} accessibilityRole="button" accessibilityState={{ selected: free }} hitSlop={2}>
              <Glass tint={DARK_TINT} style={styles.capsule}>
                <View style={[styles.segment, styles.freeIn, !phone && styles.wide, free && styles.on]}>
                  <Text style={styles.chipText} numberOfLines={1} maxFontSizeMultiplier={CHIP_TEXT}>Free</Text>
                </View>
              </Glass>
            </Pressable>
          </View>
          {/* The category and language picked from the page below, dotted, on a centred line of its own under the four (owner:
              "when any type is selected, free is going to next line instead the should be in line two"); tapping it
              goes back to all of them. */}
          {!landscape && pickedChips && <View style={[styles.chips, styles.pickedRow]}>{pickedChips}</View>}
        </Fold>
      </View>
    </View>
  );
}

// A browsing section's heading, centred on the phone (owner, 15 Nov 2026: "move the explore center", "even coming up
// too"; side lines tried, then "remove side lines"), at the left over a tablet's columns (24 Dec); Explore's is always
// centred.
// `script` sets it in Sacramento, for Explore (owner, 15 Nov 2026: "for explore title use handelson three font", then
// "use Sacramento").
// Sacramento comes in one thin weight and iOS won't thicken a custom font, so the script is made bolder by hand
// ("increase the boldness of explore"): a second copy 0.8pt lower, each with a crisp shadow 0.8pt right, fills the
// strokes out on all four corners.
function Heading({ title, script = false }: { title: string; script?: boolean }) {
  const { layout } = useLayout();
  const tablet = layout !== 'phone';
  const top = layout === 'landscape' && styles.closer;
  if (!script) {
    return (
      <Text style={[styles.heading, tablet && styles.leftHeading, top]} accessibilityRole="header">
        {title}
      </Text>
    );
  }
  return (
    <View style={[styles.heading, styles.scriptBox, top]}>
      <Text style={[styles.script, tablet && styles.bigScript]} accessibilityRole="header">
        {title}
      </Text>
      <Text style={[styles.script, tablet && styles.bigScript, styles.scriptCopy]} accessible={false} importantForAccessibility="no">
        {title}
      </Text>
    </View>
  );
}

// The When chips as one capsule on the tab bar's dark glass, with the bar's lighter pill sliding under the picked one
// (owner, 19 Nov 2026: "Both", the Capsule take). One at a time, as before; tapping the picked one clears it. The pill
// appears in place on a first pick and slides between chips after; the chips aren't equal widths, so it moves on the JS
// thread (left and width). At larger text sizes, or on a small phone, the capsule shrinks and its words with it
// (down to three quarters) rather than letting Free wrap.
function WhenCapsule({ when, onPick }: { when?: When; onPick: (w?: When) => void }) {
  const { width } = useWindowDimensions();
  const pad = width >= 600 ? 14 : width >= 380 ? 12 : 8;
  const [frames, setFrames] = useState<Partial<Record<When, { x: number; width: number }>>>({});
  const [left] = useState(() => new Animated.Value(0));
  const [wide] = useState(() => new Animated.Value(0));
  const showing = useRef(false);
  const at = when && frames[when];
  useEffect(() => {
    if (!at) {
      showing.current = false;
      return;
    }
    if (!showing.current) {
      left.setValue(at.x);
      wide.setValue(at.width);
      showing.current = true;
      return;
    }
    const to = (v: Animated.Value, toValue: number) => Animated.timing(v, { toValue, duration: 250, easing: Easing.out(Easing.quad), useNativeDriver: false });
    Animated.parallel([to(left, at.x), to(wide, at.width)]).start();
  }, [at, left, wide]);
  return (
    <Glass tint={DARK_TINT} style={[styles.capsule, styles.shrink]}>
      {at && <Animated.View style={[styles.slider, { left, width: wide }]} />}
      {WHEN.map((w) => (
        <Pressable
          key={w.id}
          onLayout={(e) => {
            const { x, width: wd } = e.nativeEvent.layout;
            setFrames((f) => (f[w.id]?.x === x && f[w.id]?.width === wd ? f : { ...f, [w.id]: { x, width: wd } }));
          }}
          onPress={() => onPick(when === w.id ? undefined : w.id)}
          accessibilityRole="button"
          accessibilityState={{ selected: when === w.id }}
          hitSlop={{ top: 6, bottom: 6 }}
          style={[styles.segment, styles.shrink, { paddingHorizontal: pad }]}>
          <Text style={styles.chipText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={CHIP_TEXT}>
            {w.label}
          </Text>
        </Pressable>
      ))}
    </Glass>
  );
}

// The chips fold away with the tab bar on the way down and come back with it (owner, 19 Nov 2026: "Both", the Capsule
// take), unless `hold`: while you type (the tab bar hides under the keyboard, so nothing would bring them back) or while
// a category or language is picked (its chip is how you clear it). They stay mounted and this wrapper clips them to nothing, so the
// bar's LayoutAnimation moves a frame instead of fading glass in and out, and the capsule's pill keeps its place.
// `gap` is above them, folding too. `onHeight` is their full height without it, folded or not, for the page under them.
// Only this re-renders when the bar changes.
function Fold({ hold, gap, onHeight, children }: { hold: boolean; gap: number; onHeight: (height: number) => void; children: ReactNode }) {
  const folded = useTabBarSmall() && !hold;
  return (
    <View
      collapsable={false}
      style={[styles.fold, folded && styles.folded]}
      accessibilityElementsHidden={folded}
      importantForAccessibility={folded ? 'no-hide-descendants' : 'auto'}>
      <View style={[styles.fold, { marginTop: gap }]} onLayout={(e) => onHeight(e.nativeEvent.layout.height)}>
        {children}
      </View>
    </View>
  );
}

// A filter: the tab bar's dark glass like Search's other controls, the accent on a dot when it's picked, never on the
// text (as the location screen's chips). 32 tall, 44 to the finger. See all under a section, a language, and what's picked.
function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} hitSlop={6}>
      <Glass style={styles.chip} tint={DARK_TINT}>
        {on && <View style={styles.dot} />}
        <Text style={styles.chipText} numberOfLines={1} maxFontSizeMultiplier={CHIP_TEXT}>{label}</Text>
      </Glass>
    </Pressable>
  );
}

// A left-aligned heading over what was found, its number beside it in grey (the Left summary take, 19 Nov 2026).
function FoundHeading({ title, count }: { title: string; count: number }) {
  return (
    <View style={styles.foundHeading} accessible accessibilityRole="header" accessibilityLabel={`${title}, ${count}`}>
      <Text style={styles.foundTitle}>{title}</Text>
      <Text style={styles.foundCount}>{count}</Text>
    </View>
  );
}

const glow = (wide: number) =>
  `radial-gradient(ellipse ${wide}% 100% at 50% 0%, ${alpha(palette.iris, 0.32)} 0%, ${alpha(palette.indigo, 0.14)} 50%, ${alpha(palette.charcoal, 0)} 100%)`;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  // Pinned over the page; only the box and chips take touches, so the page under the gaps stays tappable.
  bar: { position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'box-none' },
  barLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.big },
  boxLine: { flexShrink: 1, width: BOX },
  fold: { pointerEvents: 'box-none' },
  folded: { height: 0, overflow: 'hidden' },
  chips: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.small, pointerEvents: 'box-none' },
  pickedRow: { marginTop: space.small },
  languages: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  languagesLeft: { justifyContent: 'flex-start' },
  // The tab bar's shape: a capsule with 4 round its pill.
  capsule: { height: CHIP, padding: 4, borderCurve: 'continuous', borderRadius: CHIP / 2, flexDirection: 'row' },
  slider: { position: 'absolute', top: 4, bottom: 4, borderCurve: 'continuous', borderRadius: CHIP / 2 - 4, backgroundColor: stoneAt(0.14), borderWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.24) },
  segment: { justifyContent: 'center' },
  shrink: { flexShrink: 1 },
  // A hairline always, clear when off, so turning Free on doesn't change its width.
  freeIn: { paddingHorizontal: 10, borderCurve: 'continuous', borderRadius: CHIP / 2 - 4, borderWidth: StyleSheet.hairlineWidth, borderColor: 'transparent' },
  wide: { paddingHorizontal: 14 },
  on: { backgroundColor: stoneAt(0.14), borderColor: stoneAt(0.24) },
  // The orb's Iris and Indigo from the middle of the top edge, gone by its foot (owner, 24 Dec 2026).
  glow: { position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'none' },
  glowPhone: { height: 320, backgroundImage: glow(75) },
  glowTablet: { height: 360, backgroundImage: glow(60) },
  chip: { minHeight: 32, paddingHorizontal: 14, borderCurve: 'continuous', borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipText: { fontFamily: font.label, fontSize: 13, color: color.text }, // font.label (words), as the tab bar's labels
  clearText: { fontFamily: font.title, fontSize: 13, color: color.text },
  dot: { width: 6, height: 6, borderCurve: 'continuous', borderRadius: 3, backgroundColor: color.accent },

  bleed: { marginHorizontal: -20 }, // round a shared part that keeps the phone's 20 margins itself
  failed: { marginTop: space.big },
  offline: { marginTop: space.big },
  strip: { marginHorizontal: 0, alignSelf: 'center' },
  more: { marginTop: 20, alignItems: 'center' },
  // Sacramento is thin and small for its size, so it runs larger.
  // No lineHeight: Sacramento's tall capitals reach the font's full ascent, and anything under its natural line height
  // (about 1.46 times the size) clips the top of the E.
  script: {
    fontFamily: font.script,
    fontSize: 44,
    color: color.text,
    textAlign: 'center',
    textShadowColor: color.text,
    textShadowOffset: { width: 0.8, height: 0 },
    textShadowRadius: 0.1, // Android draws no shadow at 0
  },
  // Closer to its cards than a heading to its rows: the script's own line leaves room under it.
  scriptBox: { marginBottom: 12 },
  scriptCopy: { position: 'absolute', top: 0.8, left: 0, right: 0 },
  bigScript: { fontSize: 48 },
  // 40 above each section and 24 under its heading (owner: "add space after explore and coming up and sections gap
  // also add"); on a tablet 16 under it, and in landscape 28 above.
  heading: { marginTop: 40, marginBottom: space.big, fontFamily: font.headline, fontSize: 20, lineHeight: 26, color: color.text, textAlign: 'center' },
  leftHeading: { marginBottom: 16, textAlign: 'left' },
  closer: { marginTop: 28 },
  summary: { marginTop: space.big, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  summaryText: { flexShrink: 1, fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.text },
  num: { ...figures }, // the count, not what was typed
  foundHeading: { marginTop: 32, marginBottom: 16, flexDirection: 'row', alignItems: 'baseline', gap: space.small },
  foundTitle: { fontFamily: font.headline, fontSize: 20, lineHeight: 26, color: color.text },
  foundCount: { ...figures, fontSize: 14, color: color.secondary },
  rowsTop: { height: space.big },
});
