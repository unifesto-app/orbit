import { type CategorySlug, categories, formatPrice } from '@orbit/contract';
import { palette } from '@orbit/tokens';
import { type ReactNode, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Reanimated, {
  Easing,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Carousel, type CarouselSlide } from '../../home/Carousel';
import { DARK_TINT, Glass } from '../../glass';
import { planHome, type Viewer } from '../../home/layout';
import { Icon } from '../../icons';
import { Columns, COLUMN, columnOf } from '../../columns';
import { useAds, useFeatured, useOffered, usePromoted } from '../../content';
import { ageTag, type Event, eventsApi, type Host, hostsOf, homeKept, toEvent, toHost, toPlace, whereKept, whereOf } from '../../events';
import { useKept } from '../../kept';
import { useUnread } from '../../inboxStore';
import { answered } from '../../launch';
import { OrbitAdStrip, STRIP } from '../../orbitAd';
import { OrbitSays } from '../../orbitSays';
import { refreshPlace, usePlace } from '../../place';
import { hasRoom } from '../../rooms';
import { promoteOne } from '../../labels';
import { QrCode } from '../../qrCode';
import { EventRow, Failed, Figures, HostRow, isPromoted, loveIt, type MenuAction, Monogram, OfflineNote, Poster, sayWhy, StatusLine, whenAged, Waiting } from '../../rows';
import { bookAction, eventStatus } from '../../status';
import { api, hidePick, needsAccount, pickOpened, picksAsked, setFollowing, setInterests, skipInterests, useLoved, usePicks, useDemo, useShown, useSlots, useTickets, useTicketsOnFocus, useViewer } from '../../session';
import { goingTo, slotOf } from '../../slots';
import { admits, thanksOf, ticketLabel } from '../../tickets';
import { useTabBarScroll, useTabBarSmall, useTabTop } from '../../tabBar';
import { around, color, figures, font, groundAt, radius, space } from '../../theme';
import { useLayout } from '../../useLayout';
import { nearIs } from '../../widgets/host';

const HEADER = 44;
// The Pearl ticket (owner, 24 Dec 2026): its poster (3:4) at 10 from the edges, then the facts, a dashed tear with a
// notch at each end, and the stub. It grows with the phone's text size, up to TICKET_TEXT.
const TICKET_POSTER = 69;
const TICKET_PAD = 10;
const TICKET_WORDS = 92; // the words' height, the poster's too
const TICKET_TEXT = 1.6;
const STUB = 84;
const NOTCH = 18;
const TICKET = 16; // its corner
const CARD = 22; // a text card's and the promoted poster's
// The stack opening and closing (owner: "also animate the flow", "it is very fast and rapid", "opening is good, closing
// is not good, little speed needed", then "contents in card are moving fix it"): the cards glide apart over 650ms and
// back over 450ms, easing in and out. One Reanimated value drives transforms only, so a card's contents never re-lay
// out mid-move, and the page below follows the stack's height.
const STACK_OPEN_MS = 650;
const STACK_CLOSE_MS = 450;
const STACK_GAP = 12; // between cards when open
const STACK_DIM = [0, 0.58, 0.78]; // the veil over each card behind the front one, by its step back
const STACK_INSET = 9; // each step back in a stack is this much narrower on each side
const STACK_PEEK = 6; // how much of each stacked card behind shows: a Pearl sliver of its empty top edge, never text
// (owner: "no title should visible", then "reduce the peek of stacked cards" again: 10 to 6)
// Between sections (owner, 19 Nov 2026: "feels like everything was clumpsed. add proper gaps b/w sections"): 40, as
// Search's sections, Orbit's strips and the promoted card already had; a heading is 16 above what it heads.
const SECTION = 40;

// Home B ("Orbit"), picked by the owner on 15 Nov 2026: the boards are on the Orbit canvas. Which blocks show
// comes from planHome (src/home/layout.ts).
// No icons inside cards (owner). The location opens the location screen (src/app/location.tsx); events open their page
// (src/app/event/[slug].tsx) and hosts theirs (src/app/host/[slug].tsx), and the profile opens Account
// (src/app/account). Signed out (src/session.ts), Home has no tickets or orbit and the profile shows a person outline;
// Follow asks to sign in first, then follows.
// The new look and the tablets are the owner's of 24 Dec 2026 (src/useLayout.ts has the widths). Portrait: the carousel's
// posters whole with their neighbours peeking, your tickets beside Next from your orbit, rows in two columns. Landscape:
// the poster at the left with those two beside it, rows in three.
export default function Home() {
  const insets = useSafeAreaInsets();
  const onTabScroll = useTabBarScroll(); // folds the tab bar on the way down
  const scroller = useTabTop('index');
  const { layout, margin, content } = useLayout();
  const phone = layout === 'phone';
  const signed = useViewer();
  const v: Viewer = { ...signed, place: usePlace() }; // the place chosen on the location screen, if any
  useEffect(() => {
    refreshPlace(); // once a launch, only if location is already allowed (src/place.ts)
  }, []);
  // What's coming up from the API, near the place and then the rest (GET /public/discover, src/events.ts); nothing sent
  // with no place, so everything is "elsewhere" and Home says to set a location.
  const where = whereOf(v.place);
  // For you this week, for someone signed in (src/picks.ts). It's asked for just before discover, whose answer is held, on a
  // phone that has heard it's on, until this one is in, 1.5 seconds at most, so the list lands once, in one order, and is never swapped under a finger; later
  // than that, it's drawn from the next visit on. (Signing in with Home already drawn is the one time it changes in view.)
  const picks = usePicks(where);
  // keep: a new place never blanks the page. With no signal, what was last loaded for this place (src/kept.ts).
  const demo = useDemo(); // a review account's lists are others: signing in reads them again
  const page = useKept(JSON.stringify([where, demo]), async () => (await Promise.all([eventsApi(api).discover(where), picksAsked()]))[0], { keep: true, as: homeKept(where) });
  useEffect(() => {
    if (!page.loading) answered('home'); // the launch parts onto it now
  }, [page.loading]);
  const now = Date.now();
  // Your tickets (GET /me/tickets): an event you booked that discover doesn't list (link-only, or far away) still
  // joins Home's ticket stack; planHome keeps booked events out of every other section.
  useTicketsOnFocus();
  const mine = useTickets().data;
  const booked = (mine?.upcoming ?? []).map((t) => t.event);
  // Thanks for coming: the events you were let in at that ended in the last week (src/tickets.ts thanksOf).
  const went = thanksOf(mine, now);
  // Without the 21+ ones for someone under 21, hosts found through them included.
  const shown = useShown();
  const [near, elsewhere] = [shown(page.data?.near ?? []), shown(page.data?.elsewhere ?? [])];
  const listed = [...near, ...elsewhere];
  useEffect(() => {
    if (page.data) nearIs(near); // the widgets' near you this week
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `near` is a new list at every draw; it changes with these
  }, [page.data, signed.signedIn]);
  // Offline before discover's first answer, the tickets kept on the phone still draw the stack.
  const extra = [...new Map(booked.filter((c) => !listed.some((x) => x.id === c.id)).map((c) => [c.id, c])).values()];
  const events = [
    ...near.map((c) => toEvent(c, true)),
    ...elsewhere.map((c) => toEvent(c, false)),
    ...extra.map((c) => toEvent(c, false)),
  ];
  // The hosts of those events, and the places to play (GET /public/places), each once.
  const apiHosts = hostsOf(listed);
  const placeList = useKept(JSON.stringify([where, demo]), () => eventsApi(api).places(where), { keep: true, as: `places|${whereKept(where)}` });
  const offline = page.offline ?? placeList.offline;
  const places = (placeList.data?.places ?? []).map(toPlace);
  const hosts = [...apiHosts.filter((h) => !places.some((p) => p.id === h.id)), ...places];
  const ranked = picks.ranked.filter((p) => shown([p.event]).length);
  const ticketHosts = hostsOf([...extra, ...went, ...ranked.map((p) => p.event)]);
  // Never missing: every event drawn here is a card from `listed`, `extra`, `went` or `ranked`, and each card carries its host.
  const hostOf = (id: string) => (apiHosts.find((h) => h.id === id) ?? ticketHosts.find((h) => h.id === id))!;
  // Staff's picks from Galaxy's App content (src/content.ts): the events marked Promoted, the carousel's featured
  // slides, and Orbit's own strips.
  const promoted = usePromoted();
  const featured = useFeatured();
  const ads = useAds('home');
  const boosted = (e: Event) => isPromoted(e, hostOf(e.hostId), promoted, now);
  const plan = planHome(v, events, hosts, now, boosted, featured, (e) => !shown([e]).length, {
    ranked: ranked.map((p) => ({ event: toEvent(p.event, true), why: p.why })),
    hidden: picks.hidden,
  });
  // The line each ticket says when it is ("Tonight, 8:00 PM"), and the ticket itself, for its QR and how many it admits.
  const ticketOf = (id: string) => {
    const t = v.tickets?.find((x) => x.eventId === id);
    return { label: t?.label ?? '', ticket: mine?.upcoming.find((x) => x.id === t?.id) };
  };
  // The stack: those tickets, and the slots booked at places to play among them (APP42), by when each starts.
  const going = goingTo(plan.tickets, (e) => e.startsAt, useSlots().data, now);

  const headerTop = insets.top + (phone ? 4 : 8);
  const posterTop = headerTop + HEADER + { phone: 4, portrait: 36, landscape: 28 }[layout];
  const left = insets.left + margin; // under the tabs the left safe area is the rail's room (@orbit/mobile/tabs)
  const inner = content - 2 * margin; // what the sections have between the margins
  const rowsAcross = { phone: 1, portrait: 2, landscape: 3 }[layout];
  const slides: CarouselSlide[] = plan.slides.map((s, i) =>
    s.kind === 'event'
      ? { key: `e:${s.event.id}`, image: s.event.wide!.source, edge: s.event.wide!.edge, label: `${s.event === plan.lead ? 'Promoted. ' : ''}Poster for ${[s.event.title, ageTag(s.event)].filter(Boolean).join(', ')}`, action: slideAction(s.event, now), href: `/event/${s.event.slug}`, mark: [s.event === plan.lead && 'Promoted', ageTag(s.event)].filter(Boolean).join(' · ') || undefined }
      : s.kind === 'host'
        ? { key: `h:${s.host.id}`, image: s.host.banner!.source, edge: s.host.banner!.edge, label: `Banner for ${s.host.name}`, action: 'View events', href: `/host/${s.host.slug}` }
        : // Orbit's own image slide: no mark (not a host's paid boost). A pill only with somewhere to go: its words, or
          // "Open"; with nowhere to go it's a still picture.
          { key: `c:${i}:${s.custom.image}`, image: { uri: s.custom.image }, edge: s.custom.edge!, label: s.custom.label!, action: s.custom.href ? (s.custom.action ?? 'Open') : undefined, href: s.custom.href },
  );

  // In landscape your tickets and orbit sit beside the poster, 600 wide on the board's 1194 window and less on a narrower
  // one. With neither, or in portrait, the poster is in the middle with its neighbours either side.
  const hasTickets = going.length > 0;
  const hasOrbit = !!page.data && plan.orbit.length > 0;
  const beside = layout === 'landscape' && slides.length > 0 && (hasTickets || hasOrbit);
  const poster = Math.round(layout === 'landscape' ? Math.min(600, inner * 0.576) : Math.min(560, inner));
  const half = (inner - COLUMN) / 2;
  // Tickets are half the row next to your orbit (not in a window too narrow for half a ticket), or on their own as wide
  // as the poster.
  const paired = !phone && !beside && hasTickets && hasOrbit && half >= 300;
  const ticketWidth = beside ? inner - poster - COLUMN : phone ? inner : paired ? half : Math.min(560, inner);

  // The ticket stack opens to show every ticket (owner, 15 Nov 2026: "need option to see the other tickets").
  const [ticketsOpen, setTicketsOpen] = useState(false);
  const toggleTickets = () => setTicketsOpen((open) => !open);
  const ticketsAction =
    going.length > 1 ? { label: ticketsOpen ? 'Show less' : `See all ${going.length}`, onPress: toggleTickets } : undefined;

  // Your tickets, drawn with discover's events, or alone before its first answer (offline, from the phone's copies).
  const first = going[0];
  const ticketStack = first && (
    <View style={{ width: ticketWidth, alignSelf: paired ? 'flex-start' : 'center' }}>
      <Heading title="Your tickets" aside={(first.slot ? ticketLabel(first.at, now) : ticketOf(first.id).label).startsWith('Tonight') ? 'see you tonight' : 'see you soon'} />
      <Stack
        items={going}
        width={ticketWidth}
        open={ticketsOpen}
        onOpen={ticketsAction && !ticketsOpen ? toggleTickets : undefined}
        render={({ event: e, slot: s }, height) => {
          const shape = { height, alone: !ticketsAction || ticketsOpen };
          if (s)
            return (
              <TicketCard
                {...shape} picture={<Monogram mark={toHost(s.venue)} size={TICKET_POSTER} />} title={s.venue.name} label={ticketLabel(s.start, now)}
                lines={[slotOf(s), s.area]} qr={s.qr} onPress={() => router.push(`/slot-ticket/${s.id}`)}
              />
            );
          const { label, ticket } = ticketOf(e.id);
          return (
            <TicketCard
              {...shape} picture={<Poster media={e.poster} width={TICKET_POSTER} label={e.title} />} title={e.title} label={label}
              lines={[hostOf(e.hostId).name, e.area]} qr={ticket?.qr} admits={ticket && admits(ticket)} onPress={ticket && (() => router.push(`/ticket/${ticket.id}`))}
            />
          );
        }}
      />
      {/* Under the stack (owner: "move see all to the bottom of stack"). */}
      {ticketsAction && (
        <Pressable onPress={ticketsAction.onPress} accessibilityRole="button" hitSlop={8} style={styles.stackToggle}>
          <Glass style={styles.stackToggleGlass} tint={DARK_TINT}>
            <Text style={styles.stackToggleText}><Figures text={ticketsAction.label} /></Text>
          </Glass>
        </Pressable>
      )}
    </View>
  );
  const orbit = hasOrbit && (
    <View style={paired && { width: half }}>
      <Heading title="Next from your orbit" />
      <Columns width={inner} across={beside || paired ? 1 : rowsAcross} row={20}>
        {plan.orbit.map((e) => (
          <FeedRow key={e.id} event={e} host={hostOf(e.hostId)} now={now} />
        ))}
      </Columns>
    </View>
  );

  const hostCards = (
    <Columns width={inner} across={phone ? 2 : 4} gap={phone ? 8 : 16} row={phone ? 8 : 16}>
      {plan.hosts.map((h) => (
        <HostCard key={h.id} host={h} following={v.follows.includes(h.id)} />
      ))}
    </Columns>
  );
  // Orbit's bubbles keep the phone's 20 margins themselves, and stop at a line's length on a tablet.
  const says = (children: ReactNode) => <View style={styles.says}>{children}</View>;
  const strip = (i: number) => ads[i] && <OrbitAdStrip ad={ads[i]} width={Math.min(inner, STRIP)} style={styles.strip} />;
  // One promoted event leads the list (Boost), still one of its own; never a ranked one, whose order nobody pays for.
  const rows = plan.list.events.filter((e) => e !== plan.ad);
  const list = plan.list.ranked ? rows : promoteOne(rows, boosted);
  // Held down, a row can be hidden from this list, and only from it, while For you this week is on for this account.
  const hold = (e: Event): MenuAction[] | undefined => {
    if (!picks.on) return undefined;
    const { id, name } = hostOf(e.hostId);
    return [
      { label: 'Not for me', icon: 'takeOut', onPress: () => hidePick('events', e.id, 'You won’t see this one here') },
      { label: `Hide ${name}`, icon: 'close', onPress: () => hidePick('hosts', id, `${name} is hidden here`) },
      { label: 'Cancel' },
    ];
  };
  const openPick = (e: Event) => {
    pickOpened(e.id);
    router.push(`/event/${e.slug}`);
  };
  const gridAcross = { phone: 2, portrait: 4, landscape: 5 }[layout];

  return (
    <View style={styles.screen}>
      <ScrollView
        ref={scroller}
        showsVerticalScrollIndicator={false} // no side scroll line (owner, 15 Nov 2026)
        // Clear of the tab bar: under the tabs the bottom safe area includes it (@orbit/mobile/tabs).
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        scrollEventThrottle={16}
        onScroll={onTabScroll}>
        {/* The header is pinned over the page (below); the carousel still starts at the top, under it. It keeps its place
            in the tree in every layout, so a rotate never starts it over. */}
        <View style={beside && [styles.beside, { paddingLeft: left }]}>
          {slides.length ? (
            <Carousel slides={slides} top={posterTop} tablet={phone ? undefined : { poster, left: beside ? left : insets.left + (content - poster) / 2, peek: !beside }} />
          ) : (
            <View style={{ height: headerTop + HEADER }} />
          )}
          {beside && (
            <View style={[styles.side, { width: ticketWidth, paddingTop: posterTop }]}>
              {ticketStack}
              {orbit}
            </View>
          )}
        </View>

        <View style={[styles.sections, { marginTop: phone && slides.length ? 28 : SECTION, marginLeft: left, marginRight: margin }]}>
          {/* A failed read for a new place, with the last place's events still up: the failure over them; with no signal, a
              line saying when this place's were read. */}
          {page.error && !page.offline && page.data && <Failed message={page.error.message} retry={page.reload} />}
          {offline && page.data && (page.offline || !page.error) && <OfflineNote at={offline} />}
          {!beside && (paired ? <View style={styles.pair}>{ticketStack}{orbit}</View> : ticketStack)}
          {/* Until the first answer: the header, the featured slides and your tickets above, then an empty ground, or the
              failure with a way to retry. */}
          {!page.data && (page.loading || !page.error ? <Waiting /> : <Failed message={page.error.message} retry={page.reload} />)}
          {page.data && (
            <>
              {/* Thanks for coming, for each event you were let in at in the last week, newest first (two at most). */}
              {v.signedIn &&
                went.length > 0 &&
                // Two in a row read as one thread: the second sits a big gap under the first.
                says(went.map((c, i) => <Thanks key={c.id} event={toEvent(c, false)} host={hostOf(c.host.id)} top={i ? space.big : 0} />))}

              {!beside && !paired && orbit}

              {plan.hostsFirst && plan.hosts.length > 0 && (
                <View>
                  <Heading title="Start your orbit" />
                  {hostCards}
                </View>
              )}

              {plan.askInterests && says(<AskInterests />)}

              {plan.notice && says(<Notice kind={plan.notice} area={v.place?.area} />)}

              {plan.list.events.length > 0 && (
                <View>
                  <Heading title={plan.list.title} />
                  {/* The banner's event is the banner just below, so it isn't a row too. On the phone a hairline parts the
                      rows. */}
                  <Columns width={inner} across={rowsAcross} row={phone ? 20 : space.big} ruled>
                    {list.map((e) => (
                      <EventRow key={e.id} event={e} host={hostOf(e.hostId)} now={now} found bare why={plan.list.why.get(e.id)} hold={hold(e)} onPress={plan.list.ranked ? () => openPick(e) : undefined} />
                    ))}
                  </Columns>
                  {/* Everything on this week, soonest first, on Search. */}
                  {plan.list.ranked && (
                    <Pressable onPress={() => router.navigate({ pathname: '/search', params: { when: 'week' } })} accessibilityRole="button" accessibilityLabel="See all, next 7 days" hitSlop={8} style={styles.seeAll}>
                      <Glass style={styles.stackToggleGlass} tint={DARK_TINT}>
                        <Text style={styles.stackToggleText}>See all</Text>
                      </Glass>
                    </Pressable>
                  )}
                </View>
              )}

              {plan.ad && <AdBanner event={plan.ad} host={hostOf(plan.ad.hostId)} width={phone ? inner : Math.min(half, 480)} wide={!phone} />}

              {plan.places.length > 0 && (
                <View>
                  <Heading title={plan.near ? 'Places to play near you' : 'Places to play'} />
                  <Columns width={inner} across={rowsAcross} row={20}>
                    {plan.places.map((h) => (
                      <HostRow key={h.id} host={h} />
                    ))}
                  </Columns>
                </View>
              )}

              {/* Orbit's own ads, as strips at two breaks in the middle, apart from the promoted card above. */}
              {strip(0)}

              {!plan.hostsFirst && plan.hosts.length > 0 && (
                <View>
                  <Heading title="Hosts near you" />
                  {hostCards}
                </View>
              )}

              {/* Only with All events under it, so the two strips never sit back to back at the end of Home. */}
              {plan.all.length > 0 && strip(1)}

              {plan.all.length > 0 && (
                <View>
                  <Heading title="All events" />
                  <Columns width={inner} across={gridAcross} gap={phone ? 8 : 16} row={space.big}>
                    {plan.all.map((e) => (
                      <GridCard key={e.id} event={e} width={columnOf(inner, gridAcross, phone ? 8 : 16)} />
                    ))}
                  </Columns>
                </View>
              )}
            </>
          )}
        </View>
      </ScrollView>

      {/* Pinned over the page, with nothing behind it: the location and profile are on their own dark glass (owner, 19
          Nov 2026: "as cards are added, remove the header bg in both home and search"; it had glass fading in once the
          page scrolled). The gaps let taps through. */}
      <View style={[styles.bar, { paddingTop: headerTop, paddingLeft: left, paddingRight: margin }]}>
        <Header viewer={v} />
      </View>
    </View>
  );
}

// A section's title, 16 above what it heads, with a word in Sacramento at its end (your tickets' "see you tonight").
function Heading({ title, aside }: { title: string; aside?: string }) {
  return (
    <View style={styles.heading}>
      <Text style={[styles.h2, styles.shrink]} accessibilityRole="header">{title}</Text>
      {aside && (
        <View style={styles.asideRoom}>
          <Text style={styles.aside} numberOfLines={1} maxFontSizeMultiplier={1.3}>{aside}</Text>
        </View>
      )}
    </View>
  );
}

// The location and the profile on the tab bar's dark glass (owner, 19 Nov 2026: "Both" from the Home and Search mockup,
// its Capsule take), so they read the same over every poster; it replaced the Stone and Charcoal switch with each slide.
// The location opens the location screen; the profile opens Account (src/app/account), signed out too.
function Header({ viewer: v }: { viewer: Viewer }) {
  return (
    <View style={styles.header}>
      <Pressable
        onPress={() => router.push('/location')}
        accessibilityRole="button"
        accessibilityLabel={v.place ? `Location: ${[v.place.area, v.place.city].filter(Boolean).join(', ')}. Change location` : 'Set location'}
        style={styles.shrink}
      >
        <Glass tint={DARK_TINT} style={styles.place}>
          <Icon name="pin" size={20} color={color.accent} />
          <View style={styles.shrink}>
            <View style={styles.areaRow}>
              <Text style={[styles.area, styles.shrink]} numberOfLines={1}>{v.place?.area ?? 'Set location'}</Text>
              <Icon name="caretDown" size={12} color={color.secondary} />
            </View>
            <City text={v.place?.city ?? 'Showing everywhere'} />
          </View>
        </Glass>
      </Pressable>
      {v.signedIn && <Bell />}
      <Pressable onPress={() => router.push('/account')} accessibilityRole="button" accessibilityLabel={v.signedIn ? 'Account' : 'Sign in'}>
        <Glass tint={DARK_TINT} style={styles.profileRim}>
          <View style={styles.round}>
            {v.signedIn && v.initial ? <Text style={styles.initial}>{v.initial}</Text> : <Icon name="user" size={20} color={color.text} />}
          </View>
        </Glass>
      </Pressable>
    </View>
  );
}

// Notifications (src/app/inbox.tsx), signed in only: a bell on the same dark glass, beside the profile, with a Sage dot
// while anything is unread (owner, 19 Nov 2026: "Rows, bell in header").
function Bell() {
  const unread = useUnread();
  return (
    <Pressable onPress={() => router.push('/inbox')} accessibilityRole="button" accessibilityLabel={unread ? 'Notifications, new' : 'Notifications'} style={styles.bell}>
      <Glass tint={DARK_TINT} style={styles.bellGlass}>
        <Icon name="bell" size={22} color={color.text} />
      </Glass>
      {unread && <View style={styles.unread} />}
    </Pressable>
  );
}

// The city line folds away while the tab bar is small, and back with it, inside the bar's own LayoutAnimation.
function City({ text }: { text: string }) {
  return useTabBarSmall() ? null : <Text style={styles.city} numberOfLines={1}>{text}</Text>;
}

// A Wallet-style stack (owner, 15 Nov 2026: "stack them one on one", then "use this for tickets"): the first item in
// front and whole, each later one behind it showing only its top row. Cards behind are dimmed and inset STACK_INSET a
// side per step back, so none sticks out past the card in front ("dim back ones should not be out of main one").
// Drawn back to front, so the front comes last; `back` is 0 for the front card, 1 behind it, and so on.
// `open` lays every card out in full, one under another; `onOpen` makes the closed stack tappable to open it (See all,
// under it, is the same for a screen reader, which reads only the front ticket till then).
// Closed, cards behind sit STACK_PEEK above the one in front, each step back scaled from its top edge to be
// STACK_INSET narrower a side, and veiled. Open, they stand STACK_GAP apart at full size. Every card keeps its full
// width in both states, so only transforms move.
function Stack<T extends { id: string }>({
  items,
  width: cardWidth,
  render,
  open = false,
  onOpen,
}: {
  items: readonly T[];
  width: number;
  render: (item: T, height: number) => ReactNode;
  open?: boolean;
  onOpen?: () => void;
}) {
  const { fontScale } = useWindowDimensions();
  const height = 2 * TICKET_PAD + TICKET_WORDS * Math.min(Math.max(fontScale, 1), TICKET_TEXT);
  const progress = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    progress.value = withTiming(open ? 1 : 0, { duration: open ? STACK_OPEN_MS : STACK_CLOSE_MS, easing: Easing.inOut(Easing.ease) });
  }, [open, progress]);

  const n = items.length;
  const closedHeight = (n - 1) * STACK_PEEK + height;
  const openHeight = n * height + (n - 1) * STACK_GAP;
  const box = useAnimatedStyle(() => ({ height: interpolate(progress.value, [0, 1], [closedHeight, openHeight]) }));

  return (
    <Pressable disabled={!onOpen} onPress={onOpen} accessible={false}>
      <Reanimated.View style={box}>
        {/* Back to front, so the front card draws last and sits on top. */}
        {[...items].reverse().map((item, r) => (
          <StackCard key={item.id} depth={n - 1 - r} count={n} height={height} cardWidth={cardWidth} progress={progress} hidden={!open && r < n - 1}>
            {render(item, height)}
          </StackCard>
        ))}
      </Reanimated.View>
    </Pressable>
  );
}

// One card in a Stack. `depth` is 0 for the front card, 1 behind it, and so on. The tear's notches are drawn here, over
// the veil, since only the front card's show while the stack is closed: a bite out of a sliver would read as a fault.
function StackCard({
  depth,
  count,
  height,
  cardWidth,
  progress,
  hidden,
  children,
}: {
  depth: number;
  count: number;
  height: number;
  cardWidth: number;
  progress: SharedValue<number>;
  hidden: boolean;
  children: ReactNode;
}) {
  const move = useAnimatedStyle(() => {
    const closedY = (count - 1 - depth) * STACK_PEEK;
    const openY = depth * (height + STACK_GAP);
    const closedScale = (cardWidth - 2 * depth * STACK_INSET) / cardWidth;
    return {
      transform: [
        { translateY: interpolate(progress.value, [0, 1], [closedY, openY]) },
        { scale: interpolate(progress.value, [0, 1], [closedScale, 1]) },
      ],
    };
  });
  const dim = STACK_DIM[depth] ?? 0.88;
  const veil = useAnimatedStyle(() => ({ opacity: interpolate(progress.value, [0, 1], [dim, 0]) }));
  const notches = useAnimatedStyle(() => ({ opacity: depth === 0 ? 1 : progress.value }));
  return (
    // Hidden, a tap on its sliver goes through to the stack, which opens.
    <Reanimated.View aria-hidden={hidden} pointerEvents={hidden ? 'none' : 'auto'} style={[styles.stackCard, { height }, move]}>
      {children}
      <Reanimated.View style={[styles.stackVeil, veil]} />
      <Reanimated.View style={[styles.notches, notches]}>
        <View style={styles.notch} />
        <View style={styles.notch} />
      </Reanimated.View>
    </Reanimated.View>
  );
}

// One booking: the Pearl ticket (owner, 24 Dec 2026; it was a dark card like the others from 15 Nov). Pearl with
// Charcoal words: the title leads (two lines when it needs them), the booked time follows, the host and area at the foot,
// each on its own line. Past the tear, the stub: the ticket's own QR, when it's there to draw, and how many it admits.
// The stub opens the ticket (src/app/ticket/[id].tsx); so does the rest once the ticket stands `alone`, not in a closed
// stack, which a tap opens. The face's top 10 stays empty, so a stacked card's peek never shows text.
// A slot at a place to play is the same ticket (APP42): the venue's logo and name, what's booked for the host, and no
// "Admits".
function TicketCard({ picture, title, label, lines, qr, admits, height, alone, onPress }: {
  picture: ReactNode; title: string; label: string; lines: [string, string]; qr?: string | null; admits?: number; height: number; alone: boolean; onPress?: () => void;
}) {
  const max = { maxFontSizeMultiplier: TICKET_TEXT };
  return (
    <View style={[styles.ticket, { height }]}>
      <Pressable onPress={onPress} disabled={!alone || !onPress} accessible={false} style={styles.ticketFace}>
        {picture}
        <View style={[styles.grow, styles.ticketText]}>
          <View style={styles.ticketHead}>
            <Text style={styles.ticketTitle} numberOfLines={2} {...max}>{title}</Text>
            <Text style={styles.ticketWhen} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} {...max}>{label}</Text>
          </View>
          <View>
            <Text style={styles.ticketMeta} numberOfLines={1} {...max}>{lines[0]}</Text>
            <Text style={styles.ticketMeta} numberOfLines={1} {...max}>{lines[1]}</Text>
          </View>
        </View>
      </Pressable>
      {/* A dashed box clipped to its left edge: a dashed line on one side alone isn't drawn on both platforms. */}
      <View style={styles.tear}>
        <View style={styles.dashes} />
      </View>
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={`Open ${title} ticket, ${label}`} style={styles.stub}>
        {qr && <QrCode value={qr} size={48} ink={color.ground} />}
        {admits !== undefined && (
          <Text style={styles.admits} numberOfLines={1} adjustsFontSizeToFit {...max}>
            Admits <Text style={styles.num}>{admits}</Text>
          </Text>
        )}
      </Pressable>
    </View>
  );
}

// "Next from your orbit" (owner, 15 Nov 2026: host feed rows; 19 Nov: picked "Logo on poster" from the section takes):
// one plain row per followed host, its next event's 3:4 poster with the host's 1:1 logo seated on the poster's corner,
// so the row reads like an event row: the host as a small grey label, the title, the date, then the status as a dot
// and words (StatusLine). 20 between rows, no rules. Not a card, but kept icon-free like one.
function FeedRow({ event: e, host, now }: { event: Event; host: Host; now: number }) {
  return (
    <Pressable
      onPress={() => router.push(`/event/${e.slug}`)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.feedRow, pressed && styles.pressed]}>
      <View>
        <Poster media={e.poster} width={60} label={e.title} />
        {/* A ring of the page round the logo, so it reads as sitting on the poster's corner. */}
        <View style={styles.logoOnPoster}>
          <Monogram mark={host} size={24} />
        </View>
      </View>
      <View style={[styles.grow, styles.feedText]}>
        <Text style={styles.feedHost} numberOfLines={1}>{host.name}</Text>
        <Text style={styles.feedTitle} numberOfLines={2}>{e.title}</Text>
        <Text style={styles.feedWhen}>{whenAged(e)}</Text>
        <StatusLine event={e} status={eventStatus(e, now)} />
      </View>
    </Pressable>
  );
}

// Hosts as outlined text cards (owner, 24 Dec 2026): the logo round and on its own at the top, the name, its line and
// Follow. A card, so no icons.
function HostCard({ host, following }: { host: Host; following: boolean }) {
  return (
    <Pressable onPress={() => router.push(`/host/${host.slug}`)} accessibilityRole="button" accessibilityLabel={host.name} style={styles.hostCard}>
      <Monogram mark={host} size={56} round />
      <Text style={styles.hostCardName} numberOfLines={1}>{host.name}</Text>
      <Text style={styles.hostCardAbout} numberOfLines={1}>{host.about}</Text>
      {/* Hosts you already follow show it here (owner, 15 Nov 2026), on the lighter glass. Signed out, it asks to sign in
          first. */}
      <Pressable onPress={() => needsAccount(() => setFollowing(host.id, !following))} accessibilityRole="button" hitSlop={6} style={styles.followTap}>
        <Glass style={styles.followSmall} tint={following ? undefined : DARK_TINT}>
          <Text style={styles.followSmallText}>{following ? 'Following' : 'Follow'}</Text>
        </Glass>
      </Pressable>
    </Pressable>
  );
}

// An event slide's pill follows its status: Book ticket or Register while open, Join waitlist, else View event.
function slideAction(e: Event, now: number) {
  const book = bookAction(eventStatus(e, now), !e.pricePaise);
  return book.can ? book.label : 'View event';
}

// Thanks for coming (owner, 19 Nov 2026: "After-check-in bits"; Performer and inRoom docs): after an event you were let
// in at, for a week after it ended (X6: a ticket with anyone let in at the door, from GET /me/tickets). A meetup's card opens its room, to see who was there (inRoom 12); any other offers Loved it, and a
// love offers to follow the acts (Performer 10). Orbit says it, as in the chat (owner, 19 Nov 2026: "Both", the Orbit
// speaks take); a love shows as your answer and Orbit's reply, with Take it back to undo it.
function Thanks({ event: e, host, top }: { event: Event; host: Host; top: number }) {
  const loved = useLoved(e.id);
  const title = `Thanks for coming to ${e.title}`;
  if (hasRoom(e)) {
    return (
      <OrbitSays
        ink
        top={top}
        title={title}
        text="See who was there, and connect. The room’s open for a week after."
        answers={[{ label: 'See who was there', onPress: () => router.push(`/room/${e.id}`) }]}
      />
    );
  }
  return (
    <OrbitSays
      ink
      top={top}
      title={title}
      text={`Loved it? Say so, and it counts for ${host.name}.`}
      then={loved ? { mine: 'Loved it', reply: `Counted for ${host.name}.` } : undefined}
      answers={loved ? [{ label: 'What was good?', onPress: () => sayWhy(e.id) }, { label: 'Take it back', onPress: () => loveIt(e, false) }] : [{ label: 'Loved it', onPress: () => loveIt(e, true) }]}
    />
  );
}

// Home asks once what you like, signed in (owner, 19 Nov 2026: "add interest cards for events", all four), answered
// right here since the Orbit speaks take ("Both", 19 Nov): tap the kinds of event to pick them, then Done saves them
// and the ask goes (picks are held here until then, since the first saved one ends the asking). Not now stops the
// asking; Interests stays on Account for later. The kinds offered are staff's (Galaxy App content, orbit-pm X13).
function AskInterests() {
  const offered = useOffered();
  const [picks, setPicks] = useState<CategorySlug[]>([]);
  const toggle = (slug: CategorySlug) => setPicks((all) => (all.includes(slug) ? all.filter((s) => s !== slug) : [...all, slug]));
  return (
    <OrbitSays
      ink
      top={0}
      title="What do you like?"
      text="Pick a few kinds of event and Home puts them first."
      answers={[
        ...offered.flatMap((slug) => categories.filter((c) => c.slug === slug)).map((c) => ({ label: c.label, picked: picks.includes(c.slug), onPress: () => toggle(c.slug) })),
        picks.length > 0 ? { label: 'Done', onPress: () => setInterests(picks) } : { label: 'Not now', onPress: skipInterests },
      ]}
    />
  );
}

// No location, or nothing near it: Home says so and shows everything coming up. Orbit says it, as in the chat (the
// Orbit speaks take, 19 Nov).
function Notice({ kind, area }: { kind: 'noLocation' | 'nothingNear'; area?: string }) {
  const noLocation = kind === 'noLocation';
  return (
    <OrbitSays
      ink
      top={0}
      title={noLocation ? 'See what’s near you' : `Nothing near ${area} yet`}
      text={
        noLocation
          ? 'Set your location and Orbit shows what’s within 25 km. Until then, here’s everything coming up.'
          : 'Here’s everything coming up on Orbit instead, soonest first.'
      }
      answers={noLocation ? [{ label: 'Set location', onPress: () => router.push('/location') }] : []}
    />
  );
}

// A promoted event in the middle of Home (owner, 19 Nov 2026: "even that promoted is good"; its new look, 24 Dec): its
// 4:3 poster whole, with nothing over it, and under it the title, when and host, with Promoted at the right. On a tablet
// the words are beside the poster (`wide`), which is never more than half the page. It all opens the event. planHome
// picks it: the second promoted event, the first leading the carousel.
function AdBanner({ event: e, host, width, wide }: { event: Event; host: Host; width: number; wide: boolean }) {
  return (
    <Pressable
      onPress={() => router.push(`/event/${e.slug}`)}
      accessibilityRole="button"
      accessibilityLabel={`Promoted. ${[e.title, e.when, ageTag(e)].filter(Boolean).join(', ')}, by ${host.name}`}
      style={({ pressed }) => [wide && styles.adWide, pressed && styles.pressed]}>
      <Image source={e.wide!.source} style={[styles.adPoster, { width, height: (width * 3) / 4 }]} />
      <View style={[styles.adFoot, wide && styles.adBeside]}>
        <View style={[styles.grow, styles.adWords]}>
          <Text style={styles.adTitle} numberOfLines={2}>{e.title}</Text>
          <Text style={styles.adMeta} numberOfLines={1}><Text style={styles.num}>{[e.when, ageTag(e)].filter(Boolean).join(' · ')}</Text> · {host.name}</Text>
        </View>
        <Text style={styles.adMark}>Promoted</Text>
      </View>
    </Pressable>
  );
}

// "All events" (owner, 24 Dec 2026): bare 3:4 posters, the date, title and price under each, no card or rim.
function GridCard({ event: e, width }: { event: Event; width: number }) {
  return (
    <Pressable onPress={() => router.push(`/event/${e.slug}`)} accessibilityRole="button" style={({ pressed }) => [styles.gridCard, pressed && styles.pressed]}>
      <Poster media={e.poster} width={width} label={e.title} />
      <Text style={styles.gridMeta} numberOfLines={1}>{e.when}</Text>
      <Text style={styles.gridTitle} numberOfLines={2}>{e.title}</Text>
      <Text style={styles.gridPrice}>{[formatPrice(e.pricePaise), ageTag(e)].filter(Boolean).join(' · ')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'box-none' },
  grow: { flex: 1, minWidth: 0 },

  beside: { flexDirection: 'row', gap: COLUMN },
  side: { gap: 32 },
  sections: { gap: SECTION },
  pair: { flexDirection: 'row', gap: COLUMN },
  says: { marginHorizontal: -20, maxWidth: 680 },
  strip: { marginTop: 0, marginHorizontal: 0, alignSelf: 'center' },
  heading: { marginBottom: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.small },
  h2: { fontFamily: font.headline, fontSize: 20, lineHeight: 26, color: color.text },
  // No lineHeight: anything under Sacramento's own clips its tall letters, so it stands out of a room the title's height.
  asideRoom: { height: 26, justifyContent: 'center' },
  aside: { fontFamily: font.script, fontSize: 26, color: color.secondary },

  header: { height: HEADER, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.small },
  // A capsule like the tab bar's, the bar's height (taller with big text); its words hug it, so it narrows when the city
  // folds away, and a long name ends in … before it reaches the profile.
  place: { minHeight: HEADER, paddingVertical: 4, borderCurve: 'continuous', borderRadius: HEADER / 2, paddingLeft: 10, paddingRight: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
  shrink: { flexShrink: 1 },
  areaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  area: { fontFamily: font.headline, fontSize: 15, color: color.text },
  city: { fontFamily: font.text, fontSize: 12, color: color.secondary },
  // A ring like the chat orb's round your own circle.
  profileRim: { width: HEADER, height: HEADER, borderCurve: 'continuous', borderRadius: HEADER / 2, padding: 4 },
  bell: { marginLeft: 'auto' }, // beside the profile, the location keeping the rest
  bellGlass: { width: HEADER, height: HEADER, borderCurve: 'continuous', borderRadius: HEADER / 2, alignItems: 'center', justifyContent: 'center' },
  unread: { position: 'absolute', top: 6, right: 7, width: 10, height: 10, borderCurve: 'continuous', borderRadius: 5, backgroundColor: color.accent, borderWidth: 2, borderColor: color.ground },
  round: { flex: 1, borderCurve: 'continuous', borderRadius: HEADER / 2 - 4, backgroundColor: color.fill, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: font.headline, fontSize: 17, color: color.text },

  stackToggle: { alignSelf: 'center', marginTop: 12 },
  seeAll: { alignSelf: 'center', marginTop: 20 }, // as Search's
  // Small (owner, 15 Nov 2026); hitSlop makes the tap target 44.
  stackToggleGlass: { minHeight: 28, paddingHorizontal: 12, borderCurve: 'continuous', borderRadius: 14, justifyContent: 'center' },
  stackToggleText: { fontFamily: font.title, fontSize: 12, color: color.text },

  stackCard: { position: 'absolute', top: 0, left: 0, right: 0, transformOrigin: 'top' },
  stackVeil: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderCurve: 'continuous', borderRadius: TICKET, backgroundColor: color.ground, pointerEvents: 'none' },
  // Half in and half out of the ticket at each end of its tear.
  notches: { position: 'absolute', top: -NOTCH / 2, bottom: -NOTCH / 2, right: STUB - NOTCH / 2, justifyContent: 'space-between', pointerEvents: 'none' },
  notch: { width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: color.ground },
  ticket: { flexDirection: 'row', borderCurve: 'continuous', borderRadius: TICKET, backgroundColor: palette.pearl },
  ticketFace: { flex: 1, minWidth: 0, flexDirection: 'row', gap: 12, padding: TICKET_PAD },
  ticketText: { justifyContent: 'space-between' },
  ticketHead: { gap: 2 },
  ticketTitle: { fontFamily: font.title, fontSize: 16, lineHeight: 20, color: color.ground },
  ticketWhen: { ...figures, fontSize: 14, lineHeight: 17, color: color.ground }, // "Tonight, 7:30 PM", "On now"
  ticketMeta: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: groundAt(0.66) },
  tear: { width: 1.5, marginVertical: 12, overflow: 'hidden' },
  dashes: { width: 10, flex: 1, borderWidth: 1.5, borderStyle: 'dashed', borderColor: groundAt(0.22) },
  stub: { width: STUB, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', gap: 4 },
  admits: { fontFamily: font.title, fontSize: 12, color: color.ground },
  pressed: { opacity: 0.7 },
  // 20 from the poster to the words: the logo overhangs the poster's corner by 6.
  feedRow: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  feedText: { gap: 3 },
  // The logo's 6 corner plus a 2 ring of the page, 6 over the poster's bottom right.
  logoOnPoster: { position: 'absolute', right: -6, bottom: -6, padding: 2, borderCurve: 'continuous', borderRadius: around(radius.md, 2), backgroundColor: color.ground },
  feedHost: { fontFamily: font.medium, fontSize: 12, color: color.secondary },
  feedTitle: { fontFamily: font.title, fontSize: 16, lineHeight: 21, color: color.text },
  feedWhen: { ...figures, fontSize: 13, color: color.secondary },

  // A text card (owner, 24 Dec 2026): 16 inside, 20 over the logo, its corner 22. `flex` makes a line's cards one height.
  hostCard: { flex: 1, alignItems: 'center', gap: 4, paddingTop: 20, paddingHorizontal: 16, paddingBottom: 16, borderWidth: 1, borderColor: color.border, borderCurve: 'continuous', borderRadius: CARD },
  hostCardName: { marginTop: 8, fontFamily: font.title, fontSize: 15, color: color.text, textAlign: 'center' },
  hostCardAbout: { fontFamily: font.text, fontSize: 12, color: color.secondary, textAlign: 'center' },
  // Fully round, like every action pill (owner: "even follow and following").
  followTap: { marginTop: 10 },
  followSmall: { minHeight: 32, paddingHorizontal: 12, borderCurve: 'continuous', borderRadius: 16, justifyContent: 'center' },
  followSmallText: { fontFamily: font.title, fontSize: 13, color: color.text },

  adWide: { flexDirection: 'row', gap: COLUMN },
  adPoster: { borderCurve: 'continuous', borderRadius: CARD, backgroundColor: color.raised },
  adFoot: { marginTop: 12, flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  adBeside: { flex: 1, marginTop: 0, alignSelf: 'center' },
  adWords: { gap: 2 },
  adTitle: { fontFamily: font.title, fontSize: 16, lineHeight: 21, color: color.text },
  adMeta: { fontFamily: font.text, fontSize: 13, color: color.secondary },
  adMark: { fontFamily: font.label, fontSize: 12, color: color.secondary },
  num: { ...figures }, // a number inside a line of words
  gridCard: { gap: 4 },
  gridMeta: { marginTop: 6, ...figures, fontSize: 12, color: color.secondary },
  gridTitle: { fontFamily: font.title, fontSize: 15, lineHeight: 19, color: color.text },
  gridPrice: { ...figures, fontSize: 14, color: color.text },
});
