// Pieces more than one screen draws: the event row and what it's made of, a host's logo, the seat card, the search
// box, section headings, the top glow, and the back bar and not-found view of the pages pushed over the tabs.
import { formatPrice, type SlotTicket } from '@orbit/contract';
import { alpha } from '@orbit/tokens';
import { router } from 'expo-router';
import { type ComponentProps, type ComponentRef, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  type Animated,
  Modal,
  Platform,
  Pressable,
  Share,
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarGlass, DARK_TINT, Glass } from './glass';
import { Icon, type IconName } from './icons';
import { Media, type MediaItem } from './media';
import { ageTag, type Event, eventsApi, type Host, type Person, toHost } from './events';
import { showNote } from './note';
import { api, followsNow, lovedNow, needsAccount, setFollowing, setLoved, tapSave, useFollowing, useLoved, useSaved, useViewer } from './session';
import { usePromoted } from './content';
import { offlineLine } from './keptRules';
import { eventLabel, figureRuns, titleAndLine } from './labels';
import { OrbitSays } from './orbitSays';
import { slotOf } from './slots';
import { useLayout } from './useLayout';
import { eventStatus, indiaWhen, isNews, rowTag, seatsLine, type Status } from './status';
import { around, color, figures, font, groundAt, radius, space, stoneAt } from './theme';

// Every card's corners nest outward from its contents' corner (owner, 15 Nov 2026: "Inner Radius = Outer Radius -
// Padding"): a 6px corner and 8px padding make the face 14.
const FACE = around(radius.sm, space.small);

// A plain row (no card), so it keeps its Save star, on the app's frosted glass (owner, 15 Nov 2026). The poster and
// text open the event page; the star stays a target of its own. Its tag is the event's status when that's news (Sold
// out, Almost full, Just announced; rowTag in src/status.ts), else its repeat; `tag` takes their place (a person's
// role on their sheet, a refund); a row that isn't for booking only ever says Cancelled. A cancelled event drops its
// price; a `past` row drops the price and the star, and an event you `went` to gets Loved it's heart in its
// place. `onPress` replaces opening the event the usual way.
// `menu` adds a ⋯ after the star, as past saved rows have (Saved events and lists doc: Add to a list, Remove from saved).
// `found` is a row where events are found, Home and Search (owner, 19 Nov 2026: picked "Clean" from the section takes):
// no grey tags. A quiet line on top with the host and its label (Promoted, People’s choice, New on Orbit; src/labels.ts,
// only here, never on your tickets, history or saved lists), the title, the date and area, then the status as a dot and
// words (StatusLine). The price at the top right, the star under it on the tab bar's dark glass. 20 between rows.
// `kicker` false drops that top line (and so the label) on a host's own page, where every row is theirs (its Take 2,
// owner, 19 Nov 2026); a string takes its place, with no label (a person's role there and the host, on their sheet:
// Take 3). A `past` found row drops the price and star, keeping Loved it for one you `went` to.
// `why` is For you this week's reason for a found row, a quiet line of its own. `hold` is a menu a press and hold on it
// opens, the same actions offered to a screen reader (Home's near-you list; APP20).
// `bare` is Home's and Search's found row (owner, 24 Dec 2026): words only, no poster, the star with no glass, Lilac when
// saved. No margins: the page lays the rows out, in columns on a tablet (src/columns.tsx). On a poster row (History's)
// `bare` only takes the glass off the heart.
export function EventRow({
  event: e,
  host,
  tag,
  past = false,
  went = false,
  found = false,
  bare = false,
  kicker = true,
  menu,
  why,
  hold,
  now,
  onPress = () => router.push(`/event/${e.slug}`),
}: {
  event: Event;
  host: Host;
  tag?: string;
  past?: boolean;
  went?: boolean;
  found?: boolean;
  bare?: boolean;
  kicker?: boolean | string;
  menu?: MenuAction[];
  why?: string;
  hold?: MenuAction[];
  now: number; // the clock for status and labels
  onPress?: () => void;
}) {
  const st = eventStatus(e, now);
  const promoted = usePromoted();
  const { anchor, show, menu: held } = useMenu(hold ?? [], { anchored: true, bare: true });
  if (found) {
    const label = kicker === true ? eventLabel({ promoted: promoted.has(e.slug) || promoted.has(e.id) }, host, st, now) : undefined;
    const kick = typeof kicker === 'string' ? kicker : [host.name, label].filter(Boolean).join(' · ');
    return (
      <View style={[styles.row, styles.foundRow, bare && styles.bareRow]}>
        <Pressable
          ref={anchor}
          onPress={onPress}
          onLongPress={hold && show}
          accessibilityRole="button"
          accessibilityActions={hold?.filter((a) => a.onPress).map((a) => ({ name: a.label, label: a.label }))}
          onAccessibilityAction={({ nativeEvent }) => hold?.find((a) => a.label === nativeEvent.actionName)?.onPress?.()}
          style={({ pressed }) => [styles.grow, styles.rowLink, styles.foundLink, pressed && styles.pressed]}>
          {!bare && <Poster media={e.poster} width={64} label={e.title} />}
          <View style={[styles.grow, styles.foundLines]}>
            {kicker !== false && <Text style={styles.kick} numberOfLines={1}>{kick}</Text>}
            <Text style={[styles.rowTitle, bare && styles.bareTitle]} numberOfLines={2}>{e.title}</Text>
            <Text style={styles.meta} numberOfLines={1}><Text style={styles.num}>{whenAged(e)}</Text> · {e.area}</Text>
            {!!why && <Text style={styles.meta} numberOfLines={1}><Figures text={why} /></Text>}
            {/* A row that isn't for booking (past, or your ticket's) only ever says Cancelled (rowTag's rule). */}
            {(!past || st.kind === 'cancelled') && <StatusLine event={e} status={st} />}
          </View>
        </Pressable>
        <View style={styles.side}>
          {!past && st.kind !== 'cancelled' && <Text style={styles.sidePrice}>{formatPrice(e.pricePaise)}</Text>}
          {past ? went && <LoveButton event={e} dark /> : <SaveButton event={e} dark bare={bare} />}
        </View>
        {hold && held}
      </View>
    );
  }
  const shown = rowTag(st, e.repeats, !past, tag);
  return (
    <View style={styles.row}>
      <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.grow, styles.rowLink, pressed && styles.pressed]}>
        <Poster media={e.poster} width={60} label={e.title} />
        <View style={[styles.grow, styles.lines]}>
          <View style={styles.whenRow}>
            <Text style={[styles.meta, styles.num]}>{whenAged(e)}</Text>
            {shown && <Tag text={shown} />}
          </View>
          <Text style={styles.rowTitle}>{e.title}</Text>
          <Text style={styles.meta} numberOfLines={1}>{host.name} · {e.area}</Text>
          {!past && st.kind !== 'cancelled' && <Price event={e} status={st} />}
        </View>
      </Pressable>
      {past ? went && <LoveButton event={e} row={bare} /> : <SaveButton event={e} />}
      {menu && <MenuButton actions={menu} label={`More for ${e.title}`} anchored />}
    </View>
  );
}

// A slot booked at a place to play, as a Tickets row beside EventRow's (APP42): the venue's square logo in the poster's
// place, when, the venue, then what's booked. It opens the slot's ticket.
export function SlotRow({ slot: s }: { slot: SlotTicket }) {
  return (
    <View style={styles.row}>
      <Pressable onPress={() => router.push(`/slot-ticket/${s.id}`)} accessibilityRole="button" style={({ pressed }) => [styles.grow, styles.rowLink, styles.slotRow, pressed && styles.pressed]}>
        <Monogram mark={toHost(s.venue)} size={60} />
        <View style={[styles.grow, styles.lines]}>
          <Text style={[styles.meta, styles.num]}>{indiaWhen(s.start)}</Text>
          <Text style={styles.rowTitle}>{s.venue.name}</Text>
          <Text style={styles.meta} numberOfLines={1}>{slotOf(s)} · {s.area}</Text>
        </View>
      </Pressable>
    </View>
  );
}

// A row's day and time, then 21+ (APP17): before the area, so a long one never cuts it off, and on past rows too.
export const whenAged = (e: Pick<Event, 'when' | 'minAge'>) => [e.when, ageTag(e)].filter(Boolean).join(' · ');

// An event's status as a dot and words, or its repeat, with the seats left ("Almost full · 8 seats left"): the quiet line
// on found rows and Home's orbit rows, in place of grey tags. Nothing when there's nothing to say.
const OPENS = 'Opens ';
export function StatusLine({ event: e, status: st }: { event: Event; status: Status }) {
  const news = isNews(st);
  const words = [news ? st.short : e.repeats, seatsLine(e, st)].filter(Boolean).join(' · ');
  if (!words) return null;
  return (
    <View style={styles.statusLine}>
      {news && <StatusDot tone={st.tone} />}
      <Text style={[styles.meta, styles.shrink]} numberOfLines={1}>
        {/* "Opens Sat 21 Nov" (the contract's one string): the whole date in figures, "Opens" in the row's face. */}
        {news && st.short.startsWith(OPENS) ? <>{OPENS}<Text style={styles.num}>{st.short.slice(OPENS.length)}</Text><Figures text={words.slice(st.short.length)} /></> : <Figures text={words} />}
      </Text>
    </View>
  );
}

// A place to play or a host as one row with its button (owner, 19 Nov 2026: picked "With a button" from the section
// takes): the logo, the name (a verified host's with its tick), and its line; on the right Book for a place (its slot sheet,
// after signing in, as the host page's Book a slot) or Follow / Following for a host. The rest of the row opens its page.
// Home's Places to play, and Search's Places to play, New on Orbit and the hosts it finds. No margins: a page sets them.
export function HostRow({ host }: { host: Host }) {
  const following = useViewer().follows.includes(host.id);
  const place = !!host.tile; // a place to play (GET /public/places)
  const ticked = host.verified && !place;
  const action = place
    ? { label: 'Book', run: () => router.push({ pathname: '/slot/[venue]', params: { venue: host.id, name: host.name } }) }
    : { label: following ? 'Following' : 'Follow', run: () => setFollowing(host.id, !following) };
  return (
    <View style={[styles.hostRow, styles.placeRow]}>
      <Pressable
        onPress={() => router.push(`/host/${host.slug}`)}
        accessibilityRole="button"
        accessibilityLabel={`${host.name}${ticked ? ', verified' : ''}, ${host.about}`}
        style={({ pressed }) => [styles.grow, styles.rowLink, styles.placeRow, pressed && styles.pressed]}>
        <Monogram mark={host} size={44} />
        <View style={[styles.grow, styles.hostLines]}>
          <View style={styles.nameRow}>
            <Text style={[styles.rowTitle, styles.bareTitle, styles.shrink]} numberOfLines={1}>{host.name}</Text>
            {ticked && <Verified size={16} />}
          </View>
          <Text style={styles.meta} numberOfLines={1}><Figures text={host.about} /></Text>
        </View>
      </Pressable>
      <Pressable onPress={() => needsAccount(action.run)} accessibilityRole="button" accessibilityLabel={`${action.label}, ${host.name}`} hitSlop={6}>
        <Glass style={[styles.smallPill, styles.tallPill]} tint={following && !place ? undefined : DARK_TINT}>
          <Text style={styles.smallPillText}>{action.label}</Text>
        </Glass>
      </Pressable>
    </View>
  );
}

// A person as a plain row, like the host rows: their 1:1 photo (a circle, as your own; the monogram until photos exist),
// name and one line. Tapping opens the person sheet. An event's people, and the ones Search finds. No margins: a page
// sets them.
export function PersonRow({ person: p }: { person: Pick<Person, 'id' | 'name' | 'headline' | 'initials' | 'bg' | 'fg'> }) {
  return (
    <Pressable
      onPress={() => router.push(`/person/${p.id}`)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.rowLink, styles.personGap, pressed && styles.pressed]}>
      <Monogram mark={p} size={44} round />
      <View style={[styles.grow, styles.hostLines]}>
        <Text style={[styles.rowTitle, styles.bareTitle]} numberOfLines={1}>{p.name}</Text>
        <Text style={styles.meta} numberOfLines={1}>{p.headline}</Text>
      </View>
    </Pressable>
  );
}

// A host with Follow, as a row: the 1:1 logo, the name with its tick, one `line`, and Follow / Following on the right
// (signed out, sign in first). `onPress` opens the host. The event page's Hosted by and a fest item's On stage (the
// detail pages' Takes 1 and 3, owner, 19 Nov 2026; its look, 24 Dec), as Home's and Search's host rows. No margins: a
// page sets them.
// `shown` is drawn in place of `line` when given (its numbers in figures); `line` stays the row's spoken words.
export function FollowRow({ host, line, shown, onPress }: { host: Host; line: string; shown?: ReactNode; onPress: () => void }) {
  const following = useFollowing(host.id);
  return (
    <View style={[styles.hostRow, styles.personGap]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${host.name}${host.verified ? ', verified' : ''}, ${line}`}
        style={({ pressed }) => [styles.grow, styles.rowLink, styles.personGap, pressed && styles.pressed]}>
        <Monogram mark={host} size={44} />
        <View style={[styles.grow, styles.hostLines]}>
          <View style={styles.nameRow}>
            <Text style={[styles.rowTitle, styles.bareTitle, styles.shrink]} numberOfLines={1}>{host.name}</Text>
            {host.verified && <Verified size={16} />}
          </View>
          <Text style={styles.meta} numberOfLines={1}>{shown ?? line}</Text>
        </View>
      </Pressable>
      <Pressable
        onPress={() => needsAccount(() => setFollowing(host.id, !following))}
        accessibilityRole="button"
        accessibilityLabel={`${following ? 'Following' : 'Follow'}, ${host.name}`}
        hitSlop={6}>
        <Glass style={[styles.smallPill, styles.tallPill]} tint={DARK_TINT}>
          <Text style={[styles.smallPillText, following && styles.mutedText]}>{following ? 'Following' : 'Follow'}</Text>
        </Glass>
      </Pressable>
    </View>
  );
}

/**
 * An event's label right now (src/labels.ts), and whether it's Promoted, so a list can move it up (promoteOne).
 * `promoted` is the ids staff marked Promoted in Galaxy's App content (usePromoted in src/content.ts).
 */
export const labelOf = (e: Event, host: Host, promoted: ReadonlySet<string>, now: number) =>
  eventLabel({ promoted: promoted.has(e.slug) || promoted.has(e.id) }, host, eventStatus(e, now), now);
export const isPromoted = (e: Event, host: Host, promoted: ReadonlySet<string>, now: number) => labelOf(e, host, promoted, now) === 'Promoted';

// A line of words with its numbers ("8 seats left", "3 of 4 in · 7:12 PM") in figures; inside a Text.
export function Figures({ text }: { text: string }) {
  return figureRuns(text).map((r, i) => (i % 2 ? <Text key={i} style={styles.num}>{r}</Text> : r));
}

function Price({ event: e, status }: { event: Event; status: Status }) {
  const seats = seatsLine(e, status);
  return (
    <View style={styles.priceRow}>
      <Text style={styles.price}>{formatPrice(e.pricePaise)}</Text>
      {seats && <Text style={styles.small}><Figures text={seats} /></Text>}
    </View>
  );
}

// `corner` 0 for a poster that runs to a card's edge, where the card's own corners round it.
export function Poster({ media, width, label, corner = radius.sm }: { media: MediaItem; width: number; label: string; corner?: number }) {
  return (
    <View style={[styles.poster, { width, borderCurve: 'continuous', borderRadius: corner }]}>
      <Media media={media} label={`Poster for ${label}`} />
    </View>
  );
}

// A host's 1:1 logo (the monogram stands in until real logos exist). Rounded squares, not circles, for every 1:1
// image in the app: logos and people photos (owner, 15 Nov 2026: "use squares for 1:1 instead of circles").
// `mark` is a host, or anything with initials and colours (a category on Search).
// `round` is a person's photo, yours or anyone's, a circle (owner, 17 Nov 2026: "instead of squared profile use rounded
// one", then "round them too"); hosts' logos stay rounded squares.
export function Monogram({ mark, size, round = false }: { mark: Pick<Host, 'initials' | 'bg' | 'fg'>; size: number; round?: boolean }) {
  return (
    <View style={[styles.monogram, { width: size, height: size, borderCurve: 'continuous', borderRadius: round ? size / 2 : radius.md, backgroundColor: mark.bg }]}>
      <Text style={[styles.monogramText, { color: mark.fg, fontSize: Math.round(size * 0.34) }]}>{mark.initials}</Text>
    </View>
  );
}

// The search box, on Search and the location screen: a frosted pill like every control, so whatever is behind it shows
// through (owner, 15 Nov 2026: "also squared search", "search box bg is odd. blend everything and fix", then "in
// location screen, update the search box"). Takes the TextInput's props; `style` places the box, `tint` darkens its glass
// (Search's, on the tab bar's dark glass since 19 Nov 2026).
export const SEARCH_BOX = 44;
export function SearchBox({ style, tint, ...input }: Omit<TextInputProps, 'style'> & { style?: StyleProp<ViewStyle>; tint?: string }) {
  return (
    <Glass style={[styles.searchBox, style]} tint={tint}>
      <Icon name="search" size={18} color={color.secondary} />
      <TextInput
        style={styles.searchInput}
        placeholderTextColor={color.secondary}
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        keyboardAppearance="dark"
        {...input}
      />
    </Glass>
  );
}

// A radial glow, not a linear fade: the colour at 75% from the bottom centre out to the ground (owner, 15 Nov 2026:
// "fip the card tint top and bottom"; it glowed from the top, behind the prop, before). The event page's cards use it
// faintly, in the poster's colour (`opacity`, and `corner` for their bigger face).
// Pinned to the face's four edges: sized 100%, it measured the face less its padding and stopped short of the bottom
// (owner's screenshot, 15 Nov 2026: "the card tint has an issue").
// A CSS gradient, not an Svg: on Android react-native-svg paints each Svg into a bitmap its own size on the main thread
// (SvgView.drawOutput), a cost that grows with the screen. The same for Glow and Search's glow. `tint` is #rrggbb.
export function FaceWash({ tint, opacity = 0.75, corner = FACE }: { tint: string; opacity?: number; corner?: number }) {
  return (
    <View
      style={[
        styles.wash,
        {
          borderCurve: 'continuous',
          borderRadius: corner,
          overflow: 'hidden',
          backgroundImage: `radial-gradient(ellipse 90% 90% at 50% 100%, ${alpha(tint, opacity)} 0%, ${alpha(tint, 0)} 100%)`,
        },
      ]}
    />
  );
}

// Titles only, no descriptions under them (owner, 15 Nov 2026); 16 down to their content ("add gap after Your Tickets
// and apply to all"). `top` is the gap above, a big gap unless a screen spaces its sections wider (Home's 40).
// SECTION is Home's and Search's gap between sections (owner, 19 Nov 2026: "add proper gaps b/w sections"), on the detail
// pages too. A Block is a section with no margins of its own, for a page that lays its sections out in columns on a
// tablet (event, host, person).
export const SECTION = 40;
// `right` sits at the heading's right end, as Notifications' Push switch.
export function Section({ title, top = space.big, right }: { title: string; top?: number; right?: ReactNode }) {
  return (
    <View style={[styles.section, !!right && styles.sectionRow, { marginTop: top }]}>
      <Text style={styles.h2} accessibilityRole="header">{title}</Text>
      {right}
    </View>
  );
}

export function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View>
      <Text style={[styles.h2, styles.blockTitle]} accessibilityRole="header">{title}</Text>
      {children}
    </View>
  );
}

// A colour from the top of the screen, fading into the page by GLOW: the accent on Search (owner, 15 Nov 2026: "add
// accent from top"), the host's own colour on its event and host pages, so a host's pages read as theirs. A wash
// fixed behind the page, never on text. Put it first in the screen.
const GLOW = 320;
export function Glow({ tint = color.accent }: { tint?: string }) {
  const fade = `linear-gradient(180deg, ${alpha(tint, 0.35)} 0%, ${alpha(tint, 0.12)} 45%, ${alpha(tint, 0)} 100%)`;
  return <View style={[styles.glow, { height: GLOW, backgroundImage: fade }]} />;
}

// Back, or Home when a link opened the page with nothing under it.
export const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

// The pinned bar on pages pushed over the tabs (event and host): a frosted back circle, as every icon-only button, with
// Home's glass fading in behind it once the page scrolls under (BarGlass). Nothing behind it at the top of the page,
// even over a poster (owner, 15 Nov 2026: "Remove the shade"). Put it last in the screen. TOP is how far down the page's
// content starts under it, after the top safe area; BAR is the bar's bottom.
export const BAR = 4 + 44;
export const TOP = BAR + space.small;
// The bar's circles sit 16 in on the phone, and on a tablet at the page's own margin (owner, 24 Dec 2026).
const barSide = (layout: ReturnType<typeof useLayout>['layout']) => (layout === 'phone' ? 16 : 40);
// `children` sit on the right: the page's own circles, such as Save and the menu (owner, 15 Nov 2026: "add top right,
// love and menu").
// `dark`: the circles on the tab bar's dark glass with nothing behind the bar, as Home's and Search's controls since
// "Both" (owner, 19 Nov 2026: "remove the header bg in both home and search"); the event page since its Take 1. Without
// `scrollY` no glass fades in behind it. `title` sits beside Back (Account's pages, the inbox and inRoom; owner, 24 Dec 2026); `onBack` does
// something other than going back one screen.
export function BackBar({ scrollY, dark = false, title, onBack = goBack, children }: { scrollY?: Animated.Value; dark?: boolean; title?: string; onBack?: () => void; children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { layout } = useLayout();
  const side = barSide(layout);
  return (
    <View style={[styles.backBar, { paddingTop: insets.top + (layout === 'phone' ? 4 : 8), paddingHorizontal: side }]}>
      {scrollY && <BarGlass scrollY={scrollY} />}
      <CircleButton icon="back" label="Back" onPress={onBack} tint={dark ? DARK_TINT : undefined} />
      {!!title && (
        <Text style={styles.barTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} accessibilityRole="header">
          {title}
        </Text>
      )}
      {children && <View style={styles.barRight}>{children}</View>}
    </View>
  );
}

// The star, Save, on every upcoming event row and the event page (`bar`, a 44pt circle like its neighbours; a heart
// until 19 Nov 2026, owner: "saved love with star"). One tap saves and opens the list modal; on a saved event it opens
// the modal, where Remove from saved unsaves (src/session.ts; owner, 16 Nov 2026: "instead of toast use modal, when
// clicked on love"). Signed out, the sign-in sheet comes first. Filled Stone when saved, else the duotone outline. It
// says what a tap will do, its state exposed to screen readers (Saved events and lists doc).
// `bare` has no glass: the outline star, filled Lilac once saved (Home's rows).
export function SaveButton({ event: e, bar = false, dark = false, bare = false }: { event: Pick<Event, 'id' | 'title'>; bar?: boolean; dark?: boolean; bare?: boolean }) {
  const saved = useSaved(e.id);
  return (
    <Pressable
      onPress={() => tapSave(e.id, !saved)}
      style={bar ? undefined : [styles.rowCircle, bare && styles.bareStar]}
      hitSlop={bar ? 4 : 0}
      accessibilityRole="button"
      accessibilityLabel={saved ? `Saved, ${e.title}` : `Save ${e.title}`}
      accessibilityHint={saved ? 'Opens its lists and Remove from saved' : 'Saves it and opens your lists'}
      accessibilityState={{ selected: saved }}>
      {bare ? (
        <Icon name={saved ? 'starFill' : 'star'} size={20} color={saved ? color.accent : color.text} />
      ) : (
        <Glass style={bar ? styles.backGlass : styles.rowGlass} tint={dark ? DARK_TINT : undefined}>
          <Icon name={saved ? 'starFill' : 'star'} size={20} color={color.text} />
        </Glass>
      )}
    </Pressable>
  );
}

// Loved it, or taking it back; signed out, sign in first. After a love, one tap follows the acts on the bill you don't
// follow yet (Performer 10: the ticket offers Follow for each act), as a note at the bottom. Its acts come with its full read; from a card (a
// History row) it's read once. The love opens the sheet that asks what was good (APP40, src/app/loved/[event].tsx), and
// the follow is offered once that closes.
export function loveIt(e: Pick<Event, 'id' | 'slug' | 'acts'>, on: boolean) {
  let signingIn = false;
  needsAccount(() => {
    setLoved(e.id, on);
    if (!on) return;
    // Just signed in, that sheet still leaving: no second one over it, as Save's.
    if (signingIn) void offerFollow(e);
    else router.push({ pathname: '/loved/[event]', params: { event: e.id, first: '1' } });
  });
  signingIn = true; // the tap waits on the sign-in sheet from here
}
/** The same sheet again, for what was sent. */
export const sayWhy = (eventId: string) => router.push(`/loved/${eventId}`);
export async function offerFollow(e: Pick<Event, 'id' | 'slug' | 'acts'>) {
  if (!lovedNow().includes(e.id)) return; // taken back, or refused, since
  let list: readonly Pick<Host, 'id' | 'name'>[] | undefined = e.acts;
  if (!list) {
    const r = await eventsApi(api).event(e.slug);
    list = r.ok ? r.data.acts.map(toHost) : []; // ponytail: offline or gone, no offer; the love itself is already saved
    if (!lovedNow().includes(e.id)) return; // taken back while it read
  }
  const unfollowed = list.filter((h) => !followsNow().includes(h.id));
  const names = unfollowed.map((h) => h.name);
  if (names.length) {
    showNote({
      text: `Loved it. Follow ${names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(' and ')}?`,
      action: { label: 'Follow', run: () => unfollowed.forEach((h) => setFollowing(h.id, true)) },
      ms: 6000,
    });
  }
}

// "Loved it", the heart, on an event you went to, once it's over (owner, 19 Nov 2026: "replace the love with loved
// it"): on its History row and in place of Save on its page. A tap says you loved it, red; another takes it back.
// Signed out, it asks to sign in first. `dark` as SaveButton's in a bar; on a row, the heart with no glass, as the star on
// Home's rows (owner, 24 Dec 2026). `row` is that bare heart in the middle of a poster row, History's.
export function LoveButton({ event: e, bar = false, dark = false, row = false }: { event: Pick<Event, 'id' | 'slug' | 'title' | 'acts'>; bar?: boolean; dark?: boolean; row?: boolean }) {
  const loved = useLoved(e.id);
  const heart = <Icon name={loved ? 'heartFill' : 'heart'} size={20} color={loved ? color.love : color.text} />;
  const bare = row || (dark && !bar);
  return (
    <Pressable
      onPress={() => loveIt(e, !loved)}
      style={bar ? undefined : [styles.rowCircle, bare && (row ? styles.rowHeart : styles.bareHeart)]}
      hitSlop={bar ? 4 : 0}
      accessibilityRole="button"
      accessibilityLabel={loved ? `Loved it, ${e.title}` : `Loved it? ${e.title}`}
      accessibilityHint={loved ? 'Takes your Loved it back' : 'Says you loved it'}
      accessibilityState={{ selected: loved }}>
      {bare ? (
        heart
      ) : (
        <Glass style={bar ? styles.backGlass : styles.rowGlass} tint={dark ? DARK_TINT : undefined}>
          {heart}
        </Glass>
      )}
    </Pressable>
  );
}

// A frosted 44pt circle holding one icon, as every icon-only button in a bar (owner, 15 Nov 2026: "never use squared
// buttons"). Without `onPress` it isn't a button yet and only says what it is.
// `children` replaces the icon, for one that changes, like a saved event's star. `tint`: the dark glass (DARK_TINT).
export function CircleButton({
  icon,
  label,
  onPress,
  tint,
  children,
}: {
  icon?: IconName;
  label: string;
  onPress?: () => void;
  tint?: string;
  children?: ReactNode;
}) {
  const face = <Glass style={styles.backGlass} tint={tint}>{children ?? (icon && <Icon name={icon} size={20} color={color.text} />)}</Glass>;
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}>
      {face}
    </Pressable>
  ) : (
    <View accessible accessibilityLabel={label}>
      {face}
    </View>
  );
}

// The phone's share sheet with a line about the thing and its link on the website (Discover doc, Links and sharing:
// "Open Mic Night · Fri 21 Nov, 8 pm · Jubilee Hills · ₹299" and the link). `path` is "/event/<slug>" or "/host/<slug>".
export const shareLink = (line: string, path: string) => Share.share({ message: `${line}\nhttps://heyorbit.in${path}` });

// Copy link in a page's menu: the same link, copied, with a note saying so. expo-clipboard is native, so a build made
// before it had it falls back to the share sheet, which has a Copy of its own (as the venue sheet's address).
export async function copyLink(path: string) {
  const url = `https://heyorbit.in${path}`;
  try {
    const Clipboard = await import('expo-clipboard');
    await Clipboard.setStringAsync(url);
    showNote({ text: 'Link copied', ms: 2000 });
  } catch {
    void Share.share({ message: url });
  }
}

// Report in a page's menu (X15). Signed out, sign in first.
export const reportIt = (kind: 'event' | 'host', id: string, name: string) =>
  needsAccount(() => router.push({ pathname: '/report', params: { [kind]: id, name } }));

// A page's ⋯ button and its dropdown (owner, 15 Nov 2026: "instead of alert menu use dropdown menu"): a frosted panel
// opening just under the button at the bar's right end, darkened like the bars so its white labels read over a poster.
// Its corners nest round the items' (6 + the small gap = 14). A tap outside closes it; an item closes it, then runs, so
// a share sheet never opens over the closing menu. An action without `onPress` isn't built yet and only closes it.
// Each item has its icon on the right of its label, as iOS's own pull-down menus do (owner: "add icons in menu").
// React Native's own Modal, so no native module: expo-router's native menus open only from a long press on a link or
// from the system header, and these pages draw their own.
// `anchored`, on a row: a 36pt circle like the row's star, its menu opening under it, or over it near the bottom.
export type MenuAction = { label: string; icon?: IconName; onPress?: () => void };
// `tint`: the bar's circle on the dark glass (DARK_TINT), as the event page's. `bare`, on a row: the grey dots with no glass,
// the menu's right edge under the button's (a person in inRoom; owner, 24 Dec 2026).
export function MenuButton({
  actions,
  label = 'More',
  anchored = false,
  bare = false,
  disabled = false,
  tint,
}: {
  actions: MenuAction[];
  label?: string;
  anchored?: boolean;
  bare?: boolean;
  disabled?: boolean; // of an anchored one, while a request is out
  tint?: string;
}) {
  const { anchor, show, menu } = useMenu(actions, { anchored, bare });
  return (
    <>
      {anchored ? (
        <Pressable
          ref={anchor}
          onPress={show}
          disabled={disabled}
          style={[styles.rowCircle, disabled && styles.faded]}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ disabled }}>
          {bare ? (
            <Icon name="more" size={22} color={color.secondary} />
          ) : (
            <Glass style={styles.rowGlass}>
              <Icon name="more" size={20} color={color.text} />
            </Glass>
          )}
        </Pressable>
      ) : (
        <CircleButton icon="more" label={label} onPress={show} tint={tint} />
      )}
      {menu}
    </>
  );
}

// The menu itself: `anchor` is what it opens beside when `anchored` (a row's button, or a whole row held down), `show`
// opens it, and `menu` is drawn anywhere beside them.
function useMenu(actions: MenuAction[], { anchored, bare }: { anchored: boolean; bare: boolean }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { layout } = useLayout();
  const [open, setOpen] = useState(false);
  const [top, setTop] = useState(0);
  const [right, setRight] = useState(20);
  const anchor = useRef<ComponentRef<typeof View>>(null);
  const show = () => {
    if (!anchored) return setOpen(true);
    anchor.current?.measureInWindow((x, y, w, h) => {
      const tall = actions.length * 44 + 2 * space.small;
      const below = y + h + space.small;
      setTop(below + tall > height - insets.bottom - space.big ? y - space.small - tall : below);
      if (bare) setRight(Math.max(20, width - x - w));
      setOpen(true);
    });
  };
  const picked = useRef<(() => void) | undefined>(undefined);
  const run = () => {
    const action = picked.current;
    picked.current = undefined;
    action?.();
  };
  const pick = (a: MenuAction) => {
    picked.current = a.onPress;
    setOpen(false);
    if (Platform.OS !== 'ios') run(); // iOS runs it once the menu has gone (onDismiss)
  };
  // Under the status bar on Android too, so `top` is measured from the screen's top as on iOS.
  const menu = (
    <Modal
      transparent
      statusBarTranslucent
      visible={open}
      animationType="fade"
      onRequestClose={() => setOpen(false)}
      onDismiss={run}>
      <Pressable style={styles.menuScrim} onPress={() => setOpen(false)} accessibilityLabel="Close menu" />
      <View style={[styles.menu, { maxWidth: width - 40 }, anchored ? { top, right } : { top: insets.top + TOP + (layout === 'phone' ? 0 : 4), right: barSide(layout) }]} accessibilityViewIsModal>
        <Glass style={styles.menuFill} />
        <View style={[styles.menuFill, styles.menuShade, bare && styles.menuDark]} />
        {actions.map((a) => (
          <Pressable
            key={a.label}
            onPress={() => pick(a)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}>
            <Text style={styles.menuText} numberOfLines={1}>{a.label}</Text>
            {a.icon && <Icon name={a.icon} size={20} color={color.text} />}
          </Pressable>
        ))}
      </View>
    </Modal>
  );
  return { anchor, show, menu };
}

// The frosted glass every modal sits on (owner, 15 Nov 2026: "modal is glass one ( same as cta )", then "Glass for
// all"): the ticket bar's glass, darkened by the ground at half. It runs BLEED past its frame's bottom, so a sheet that
// is a little taller than what's in it shows no line where the glass stops (owner: "in venue modal why bottom divider
// ?"); the sheet clips it. Put it first in the modal's frame, which paints no background of its own (its screen's
// contentStyle is transparent on iOS and the ground on Android, src/app/_layout.tsx).
const BLEED = 200;
export function GlassFill() {
  return (
    <>
      <Glass style={styles.glassFill} />
      <View style={[styles.glassFill, styles.glassShade]} />
    </>
  );
}

// A modal's frame (venue, agenda, FAQ, terms), on the glass: its title, an optional grey line under it, and an X on
// top, then what's in it. The short venue sheet fits its contents, so nothing in it may stretch; a `full` modal fills
// the screen like the person and location sheets: a gap at its top on iOS, clear of the status bar on Android. FILL, not
// `flex: 1`, on every sheet's outer view: a tablet's card (src/sheetCard.tsx) is as tall as what's in it, and `flex: 1`
// counts for nothing there.
export const FILL = { flexGrow: 1, flexShrink: 1 } as const;
// `offline`: when what it shows was last loaded, with no signal.
export function Sheet({ title, note, offline, full = false, children }: { title: string; note?: ReactNode; offline?: Date | null; full?: boolean; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const top = full && Platform.OS !== 'ios' ? insets.top + space.small : space.big;
  return (
    <View style={[styles.sheet, full && FILL, { paddingTop: top, paddingBottom: Math.max(insets.bottom, space.big) }]}>
      <GlassFill />
      <View style={styles.sheetHead}>
        <View style={styles.grow}>
          <Text style={styles.sheetTitle} accessibilityRole="header">
            {title}
          </Text>
          {!!note && <Text style={styles.sheetNote}>{typeof note === 'string' ? <Figures text={note} /> : note}</Text>}
        </View>
        <CloseButton />
      </View>
      {offline && <OfflineNote at={offline} />}
      {children}
    </View>
  );
}

// Orbit's bubble where the margins are already there: the booking sheets' rules, notes and answers (the Tickets and Slot
// sheets' Takes 4 and 5, owner, 19 Nov 2026), and the event and host pages'. In Ink, as Home's (owner, 24 Dec 2026).
export function SheetSays(props: Omit<ComponentProps<typeof OrbitSays>, 'top'>) {
  return (
    <View style={styles.sheetSays}>
      <OrbitSays ink top={0} {...props} />
    </View>
  );
}

// Orbit asking if you loved an event you went to, once it's over: on its page for a week after, and on your ticket.
export function LovedSays({ event: e, host }: { event: Pick<Event, 'id' | 'slug' | 'acts'>; host: Pick<Host, 'name'> }) {
  const loved = useLoved(e.id);
  return (
    <SheetSays
      title="Thanks for coming"
      text={`Loved it? Say so, and it counts for ${host.name}.`}
      then={loved ? { mine: 'Loved it', reply: `Counted for ${host.name}.` } : undefined}
      answers={loved ? [{ label: 'What was good?', onPress: () => sayWhy(e.id) }, { label: 'Take it back', onPress: () => loveIt(e, false) }] : [{ label: 'Loved it', onPress: () => loveIt(e, true) }]}
    />
  );
}

// A host talking, in the chat's bubble with its 1:1 logo at the foot, as Orbit's are (src/orbitSays.tsx) but from the
// host: the FAQ's answers (the detail pages' Take 3) and a ticket's announcement (Take 7), with `line` (who and when)
// above it. No margins: a page sets them.
export function HostSays({ host, text, line }: { host: Pick<Host, 'initials' | 'bg' | 'fg'>; text: string; line?: ReactNode }) {
  return (
    <View>
      {!!line && <Text style={[styles.kick, styles.saysLine]}>{line}</Text>}
      <View style={styles.saysRow}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Monogram mark={host} size={28} />
        </View>
        <View style={styles.theirs}>
          <Text style={styles.saysText}>{text}</Text>
        </View>
      </View>
    </View>
  );
}

// A page whose link names nothing on Orbit (a stale or mistyped link): one line and a way back.
export function NotFound({ what }: { what: string }) {
  return <Missing title={`This ${what} isn’t on Orbit`} line="It may have been taken down, or the link has a typo." action="Go back" onPress={goBack} />;
}

// Nothing to draw: a title, a line under it and the one thing to do, on the lighter pill, centred (owner, 24 Dec 2026).
export function Missing({ title, line, action, onPress }: { title: string; line?: string; action: string; onPress: () => void }) {
  return (
    <View style={styles.missing}>
      <Text style={styles.missingTitle} accessibilityRole="header">{title}</Text>
      {!!line && <Text style={styles.missingText}><Figures text={line} /></Text>}
      <Pressable onPress={onPress} accessibilityRole="button" style={styles.missingTap}>
        <Glass style={styles.missingPill}>
          <Text style={styles.missingPillText}>{action}</Text>
        </Glass>
      </Pressable>
    </View>
  );
}

// A page whose request failed: the API's own message, its first sentence the title and what to do the line under it, and
// Try again. A link to something that isn't there (404) is NotFound instead.
export function Failed({ message, retry }: { message: string; retry: () => void }) {
  const [title, line] = titleAndLine(message);
  return <Missing title={title} line={line} action="Try again" onPress={retry} />;
}

// Over a page as it was last loaded, with no signal (Mobile app flow, decision 6; src/kept.ts): one line, said once to a
// screen reader.
export function OfflineNote({ at }: { at: Date }) {
  const line = offlineLine(at);
  const [first] = useState(line);
  useEffect(() => AccessibilityInfo.announceForAccessibility(first), [first]);
  return <Text style={styles.offline}><Figures text={line} /></Text>;
}

// The empty ground while a page's first answer is on its way, usually well under a second.
export const Waiting = () => <View style={styles.missing} />;

// The tick beside a verified host's name, in place of the word (owner, 15 Nov 2026: "instead verified use tick mark
// beside, where unverified stays unverified"), filled ("also use filled verifed instead of duotone"): Phosphor's filled
// seal in the accent, an element, never text. Its check is cut out of the seal, so a white disc behind it, half the
// seal across and hidden by the seal everywhere else, makes the check white.
export function Verified({ size = 18 }: { size?: number }) {
  return (
    <View style={[styles.verified, { width: size, height: size }]} accessible accessibilityRole="image" accessibilityLabel="Verified">
      <View style={[styles.verifiedDisc, { width: size / 2, height: size / 2, borderCurve: 'continuous', borderRadius: size / 4 }]} />
      <Icon name="verified" size={size} color={color.accent} />
    </View>
  );
}

// Closes a sheet (owner, 15 Nov 2026: "in modals instead of close use x icons"): an X on a 32pt frosted circle, as every
// icon-only button.
export function CloseButton() {
  return (
    <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
      <Glass style={styles.closeGlass} tint={DARK_TINT}>
        <Icon name="close" size={16} color={color.text} />
      </Glass>
    </Pressable>
  );
}

// A title in Explore's script, centred (owner, 15 Nov 2026: "use Sacramento"): "Switch" on the mode switcher, "Galaxy" on
// Galaxy's lock (owner, 16 Nov 2026: "Galaxy ( explore font )"). Sacramento comes in one thin weight and iOS won't
// thicken a custom font, so a second copy 0.8pt lower, each with a crisp shadow 0.8pt right, fills the strokes out, as
// Search's Explore title does. No lineHeight: anything under Sacramento's natural height clips its capitals.
// `size` makes it smaller where it heads a tab, as on Galaxy's dashboard (owner, 16 Nov 2026: "make it small").
export function ScriptTitle({ title, size = 44 }: { title: string; size?: number }) {
  return (
    <View>
      <Text style={[styles.script, { fontSize: size }]} accessibilityRole="header">
        {title}
      </Text>
      <Text style={[styles.script, styles.scriptCopy, { fontSize: size }]} accessible={false} importantForAccessibility="no">
        {title}
      </Text>
    </View>
  );
}

// A status's dot (src/status.ts): Sage while there's something to book, a Sage ring while booking hasn't opened, grey
// once there's nothing to book. An element, so the accent is allowed; the words beside it stay grey.
export function StatusDot({ tone }: { tone: Status['tone'] }) {
  return <View style={[styles.statusDot, tone === 'soon' && styles.statusSoon, tone === 'closed' && styles.statusClosed]} />;
}

// A fact in a word or two, on Ink (owner, 24 Dec 2026; grey until then).
export function Tag({ text }: { text: string }) {
  return (
    <View style={styles.tag}>
      <Text style={styles.tagText}><Figures text={text} /></Text>
    </View>
  );
}

const styles = StyleSheet.create({
  script: {
    fontFamily: font.script,
    fontSize: 44,
    color: color.text,
    textAlign: 'center',
    textShadowColor: color.text,
    textShadowOffset: { width: 0.8, height: 0 },
    textShadowRadius: 0.1, // Android draws no shadow at 0
  },
  scriptCopy: { position: 'absolute', top: 0.8, left: 0, right: 0 },
  grow: { flex: 1, minWidth: 0 },
  lines: { gap: 3 },
  row: { marginHorizontal: 20, marginBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowLink: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pressed: { opacity: 0.7 },
  faded: { opacity: 0.4 },
  slotRow: { minHeight: 80 }, // a poster row's height, so mixed rows keep one rhythm
  whenRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  rowTitle: { fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.text },
  foundRow: { marginBottom: 20, alignItems: 'stretch' },
  bareRow: { marginHorizontal: 0, marginBottom: 0, gap: 16 },
  bareTitle: { fontSize: 16, lineHeight: 21 },
  bareStar: { marginRight: -12, marginBottom: -12 }, // the star itself on the row's edges, its 44 round it
  bareHeart: { marginTop: -12, marginRight: -12 },
  rowHeart: { marginRight: -12 },
  foundLink: { alignItems: 'stretch' },
  foundLines: { justifyContent: 'center', gap: 4 },
  kick: { fontFamily: font.medium, fontSize: 12, color: color.secondary },
  side: { alignItems: 'flex-end', justifyContent: 'space-between' },
  sidePrice: { paddingTop: 2, ...figures, fontSize: 15, color: color.text },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  shrink: { flexShrink: 1 },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hostLines: { gap: 2 },
  personGap: { gap: 14 },
  tallPill: { height: undefined, minHeight: 32 }, // taller with big text
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  placeRow: { gap: 14 },
  // Fully round, as every action pill (the 32pt small one).
  smallPill: { height: 32, paddingHorizontal: 12, borderCurve: 'continuous', borderRadius: 16, justifyContent: 'center' },
  smallPillText: { fontFamily: font.title, fontSize: 13, color: color.text },
  mutedText: { color: color.secondary },
  meta: { fontFamily: font.text, fontSize: 13, color: color.secondary },
  small: { fontFamily: font.text, fontSize: 12, color: color.secondary },
  offline: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  rowCircle: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  // Circles (owner, 15 Nov 2026: "circle for love and user profile"), the two exceptions to the one corner.
  rowGlass: { width: 36, height: 36, borderCurve: 'continuous', borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  priceRow: { marginTop: 2, flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  price: { ...figures, fontSize: 15, color: color.text },
  num: { ...figures }, // a date, time or price inside a line of words
  poster: { overflow: 'hidden' },
  monogram: { alignItems: 'center', justifyContent: 'center' },
  monogramText: { fontFamily: font.headline },
  statusDot: { width: 6, height: 6, borderCurve: 'continuous', borderRadius: 3, backgroundColor: color.accent },
  statusSoon: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: color.accent },
  statusClosed: { backgroundColor: color.secondary },
  tag: { minHeight: 24, paddingHorizontal: 9, paddingVertical: 1, borderCurve: 'continuous', borderRadius: radius.sm, backgroundColor: color.fill, justifyContent: 'center' },
  tagText: { fontFamily: font.medium, fontSize: 12, color: color.text },
  searchBox: {
    minHeight: SEARCH_BOX, // taller with big text
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.small,
    borderCurve: 'continuous', borderRadius: SEARCH_BOX / 2, // a pill, like every button
  },
  searchInput: { flex: 1, minHeight: SEARCH_BOX - 2, paddingVertical: 0, fontFamily: font.text, fontSize: 15, color: color.text },
  wash: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, pointerEvents: 'none' },
  section: { marginBottom: 16, marginHorizontal: 20 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  blockTitle: { marginBottom: 16 },
  h2: { fontFamily: font.headline, fontSize: 20, lineHeight: 26, color: color.text },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'none' },
  backBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingBottom: space.small,
    flexDirection: 'row',
    justifyContent: 'space-between',
    pointerEvents: 'box-none',
  },
  barRight: { flexDirection: 'row', gap: space.small },
  barTitle: { flex: 1, minWidth: 0, alignSelf: 'center', marginHorizontal: 12, fontFamily: font.title, fontSize: 17, lineHeight: 22, color: color.text },
  sheet: { paddingHorizontal: 20, gap: space.big },
  // No hairline: the glass's fallback edge would draw one round the whole modal.
  glassFill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: -BLEED, borderWidth: 0 },
  glassShade: { backgroundColor: `${color.ground}80` },
  sheetSays: { marginHorizontal: -20 },
  saysLine: { marginLeft: 28 + space.small, marginBottom: 6 },
  saysRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.small },
  // 20 round with the 6 tail corner on the speaker's side, Charcoal (src/orbitSays.tsx).
  theirs: { maxWidth: '80%', paddingVertical: 10, paddingHorizontal: 14, borderCurve: 'continuous', borderRadius: 20, borderBottomLeftRadius: 6, borderWidth: StyleSheet.hairlineWidth, backgroundColor: groundAt(0.6), borderColor: stoneAt(0.12) },
  saysText: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sheetTitle: { fontFamily: font.headline, fontSize: 20, lineHeight: 26, color: color.text },
  sheetNote: { marginTop: 2, fontFamily: font.medium, fontSize: 14, color: color.secondary },
  menuScrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  menu: { position: 'absolute', right: 20, minWidth: 200, padding: space.small, borderCurve: 'continuous', borderRadius: FACE, overflow: 'hidden' },
  menuFill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderCurve: 'continuous', borderRadius: FACE },
  menuShade: { backgroundColor: `${color.ground}80` },
  menuDark: { backgroundColor: groundAt(0.9) }, // over rows of words, which show through where the glass has no blur
  menuItem: {
    height: 44,
    paddingHorizontal: 12,
    borderCurve: 'continuous', borderRadius: radius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  menuItemPressed: { backgroundColor: stoneAt(0.08) },
  menuText: { flexShrink: 1, fontFamily: font.medium, fontSize: 15, color: color.text },
  // A circle, as every icon-only button (owner, 15 Nov 2026: "never use squared buttons").
  backGlass: { width: 44, height: 44, borderCurve: 'continuous', borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  closeGlass: { width: 32, height: 32, borderCurve: 'continuous', borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  verified: { alignItems: 'center', justifyContent: 'center' },
  verifiedDisc: { position: 'absolute', backgroundColor: color.text },
  missing: { ...FILL, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, gap: space.small, backgroundColor: color.ground },
  missingTitle: { maxWidth: 480, fontFamily: font.headline, fontSize: 24, lineHeight: 30, color: color.text, textAlign: 'center' },
  missingText: { maxWidth: 480, fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.secondary, textAlign: 'center' },
  missingTap: { marginTop: 16 },
  missingPill: { minHeight: 44, paddingHorizontal: 18, borderCurve: 'continuous', borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  missingPillText: { fontFamily: font.title, fontSize: 15, color: color.text },
});
