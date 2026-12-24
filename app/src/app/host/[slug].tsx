// The host page (Discover flow doc, Host page; defaults accepted 15 Nov 2026), from host cards on Home, host results
// on Search and the event page. Who they are, Follow, About, then every upcoming event and the latest past ones. The
// 4:3 banner, when there is one, runs full width from the very top, sharp, with the 1:1 logo seated on its bottom edge.
// Without one, the host's colour glows from the top and the logo leads.
// The new look is the owner's of 24 Dec 2026: rows of words with hairlines between, Ink bubbles. On a tablet
// (src/useLayout.ts) the banner is whole beside the head, and the rows and cards run in columns.
// Redrawn 19 Nov 2026 in the event page's language (owner approved Take 2 of the detail pages mockup,
// https://claude.ai/artifact/5dDmrmZ6soDjoe8kro1xAq): the back and menu circles and the Book a slot pill on the tab
// bar's dark glass with nothing behind the bar, a left-aligned head (the logo seated at the left), Home's rows
// without their host line, Orbit's bubble when nothing's coming up, sections 40 apart.
// Every host reads the API first: only a 404 on a mock host's id (a place to play, or one the mock's tickets and history
// link to) draws the mock page, so a real host can never be taken for a mock one. It reads GET /public/hosts/:slug, with "Part of [college]" and its
// clubs, and its events from GET /public/hosts/:slug/events (upcoming, then the latest past), in the same rows.
// ponytail: real logos and banners wait for uploads, so a real host draws as its monogram over its colour's glow.
// ponytail: the mock page goes with the mock (places to play: slots, P17).
import { formatPrice, type PublicHost } from '@orbit/contract';
import { router, useLocalSearchParams } from 'expo-router';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BookBar } from '../../bookBar';
import { followersLine, hostEvents } from '../../detail';
import { Columns } from '../../columns';
import { Fact, FactCard } from '../../fact';
import { DARK_TINT, Glass } from '../../glass';
import { eventsApi, type Host, toEvent, toHost } from '../../events';
import { hostsApi, kindLabel, markOf } from '../../hosts';
import { Icon } from '../../icons';
import { countLine, fromPricePaise, perHour, startsLine, type Venue, venues } from '../../kinds';
import { useLoad } from '../../load';
import { timeLabel } from '../../booking';
import { slotsApi, venueBar } from '../../slots';
import { past as history } from '../../account/data';
import { events, hosts, now } from '../../mock';
import { Band, PAGE_TOP, PagePoster } from '../../page';
import { showNote } from '../../note';
import { offerPush, PushAsk } from '../../push';
import { BackBar, Block, copyLink, EventRow, Failed, Figures, Glow, type MenuAction, MenuButton, Monogram, NotFound, reportIt, SECTION, shareLink, SheetSays, Tag, TOP, Verified, Waiting } from '../../rows';
import { api, followedHere, needsAccount, setFollowing, setHostOff, useFollowing, useHostOff, useMe, useSignedIn } from '../../session';
import { useLayout } from '../../useLayout';
import { around, color, figures, font, radius, rim, space } from '../../theme';

const LOGO = 80;

export default function HostPage() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <LiveHost slug={slug} />;
}

// The page both draw: the banner or the glow, the head with Follow, About, then its sections.
function HostView({
  id,
  name,
  mark,
  verified,
  where,
  followers,
  parent,
  banner,
  following,
  onFollow,
  about,
  book,
  menu,
  children,
}: {
  id: string;
  name: string;
  mark: Pick<Host, 'initials' | 'bg' | 'fg'>;
  verified: boolean;
  where: string; // its kind and area
  followers: string | null;
  parent?: { slug: string; name: string } | null;
  banner?: Host['banner'];
  following: boolean;
  onFollow: () => void;
  about?: string | null;
  book?: Pick<ComponentProps<typeof BookBar>, 'price' | 'note' | 'onAction'>;
  menu: MenuAction[];
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { layout, width, margin } = useLayout();
  const phone = layout === 'phone';
  const [bar, setBar] = useState(insets.bottom + 108); // room for the bar, a guess until measured
  const poster = phone ? width : Math.round(Math.min(layout === 'landscape' ? 440 : 400, (width - 2 * margin) * 0.53));
  const picture = banner && <PagePoster source={banner.source} edge={banner.edge} label={`Banner for ${name}`} width={poster} rounded={!phone} />;
  const head = (
    <View style={[styles.head, phone ? { marginHorizontal: margin } : styles.grow]}>
      {/* On the phone, half over the banner's bottom edge, in a thin frosted rim (logo 6 + rim 2). */}
      <Glass style={[styles.logoRim, phone && banner && styles.seated]} tint={DARK_TINT}>
        <Monogram mark={mark} size={LOGO} />
      </Glass>
      {/* A verified host's tick sits beside the name; an unverified host keeps its tag below. Kind, area and followers on
          one line. */}
      <View style={styles.nameRow}>
        <Text style={[styles.name, !phone && styles.nameWide]} accessibilityRole="header">
          {name}
        </Text>
        {verified && <Verified size={20} />}
      </View>
      <Text style={styles.meta}>
        <Figures text={[where, followers].filter(Boolean).join(' · ')} />
      </Text>
      {/* A club names the host it's part of, such as its college (Discover doc). */}
      {parent && (
        <Pressable onPress={() => router.push(`/host/${parent.slug}`)} accessibilityRole="link" hitSlop={12}>
          <Text style={[styles.meta, styles.partOf]}>Part of {parent.name}</Text>
        </Pressable>
      )}
      {!verified && (
        <View style={styles.badges}>
          <Tag text="Unverified" />
        </View>
      )}
      <View style={styles.followRow}>
        <Pressable onPress={onFollow} accessibilityRole="button">
          <Glass style={styles.follow} tint={DARK_TINT}>
            <Text style={[styles.followText, following && styles.followingText]}>{following ? 'Following' : 'Follow'}</Text>
          </Glass>
        </Pressable>
        {following && <NewEvents hostId={id} name={name} />}
      </View>
    </View>
  );
  return (
    <View style={styles.screen}>
      {!banner && <Glow tint={mark.bg} />}
      <ScrollView
        showsVerticalScrollIndicator={false}
        // Clear of the home indicator; pushed over the tabs, so no tab bar here.
        contentContainerStyle={{ paddingBottom: book ? bar : insets.bottom + space.big }}>
        {phone ? (
          <View style={!banner && { paddingTop: insets.top + TOP }}>
            {picture}
            {head}
          </View>
        ) : (
          <>
            {banner && <Band edge={banner.edge} />}
            <View style={[styles.pair, { paddingTop: insets.top + PAGE_TOP, paddingHorizontal: margin }]}>
              {picture}
              {head}
            </View>
          </>
        )}
        {/* Orbit's ask brings its own margins, 20 in. */}
        {following && (
          <View style={{ marginHorizontal: margin - 20, maxWidth: 680 }}>
            <PushAsk moment={`follow:${id}`} line={`Hear when ${name} posts their next event?`} top={SECTION} />
          </View>
        )}
        <View style={[styles.sections, { marginHorizontal: margin }]}>
          {!!about && (
            <Block title="About">
              <Text style={[styles.prose, !phone && styles.proseWide]}>{about}</Text>
            </Block>
          )}
          {children}
        </View>
      </ScrollView>
      {/* Book a slot over "Starting from", the cheapest hour (Play doc): the slot picker (src/app/slot/[venue].tsx), after
          signing in when signed out. */}
      {book && <BookBar {...book} from action="Book a slot" place={phone ? undefined : { left: (width - 480) / 2, width: 480 }} onHeight={setBar} />}
      {/* The menu (Discover doc: Share, Copy link and Report). No Save: a host is followed. */}
      <BackBar dark>
        <MenuButton tint={DARK_TINT} actions={menu} />
      </BackBar>
    </View>
  );
}

// Its events, soonest first, or the past ones, latest first: rows of words without their host line, a hairline between
// them on the phone, two across a portrait tablet and three across a landscape one. Cards go two across.
function Rows({ cards = false, children }: { cards?: boolean; children: ReactNode }) {
  const { layout, width, margin } = useLayout();
  return (
    <Columns width={width - 2 * margin} across={layout === 'phone' ? 1 : cards || layout === 'portrait' ? 2 : 3} row={layout === 'phone' && !cards ? 20 : space.big} ruled={!cards}>
      {children}
    </Columns>
  );
}

function MockHost({ host }: { host: Host }) {
  const following = useFollowing(host.id); // signed out, nobody is followed (src/session.ts)
  const signedIn = useSignedIn();
  const { upcoming, past } = hostEvents(host.id, events, now);
  const went = (id: string) => signedIn && history.some((h) => h.eventId === id && h.status === 'Went');
  // A place to play (Play: a Venue host with stations) adds what you can book, its hours, and the Book a slot bar.
  const venue = venues[host.id];

  return (
    <HostView
      id={host.id}
      name={host.name}
      mark={host}
      verified={host.verified}
      where={[host.kind, host.area].filter(Boolean).join(' · ')}
      followers={followersLine(host.followers)}
      banner={host.banner}
      following={following}
      // Signed out, it asks to sign in first, then follows.
      onFollow={() =>
        needsAccount(() => {
          setFollowing(host.id, !following);
          if (!following) void offerPush(`follow:${host.id}`); // a first follow may ask for push (src/push.tsx)
        })
      }
      about={host.bio}
      book={venue && { price: perHour(fromPricePaise(venue)), onAction: () => needsAccount(() => router.push(`/slot/${host.id}`)) }}
      // A mock host has no Report: the API doesn't know it (X15).
      menu={[
        { label: 'Share', icon: 'share', onPress: () => shareLink(`${host.name} on Orbit`, `/host/${host.slug}`) },
        { label: 'Copy link', icon: 'link', onPress: () => void copyLink(`/host/${host.slug}`) },
      ]}>
      {venue && <VenueFacts venue={venue} />}
      {/* Every upcoming event; an empty list says so, in Orbit's bubble (Discover doc). */}
      <Block title="Coming up">
        {upcoming.length > 0 ? (
          <Rows>
            {upcoming.map((e) => (
              <EventRow key={e.id} event={e} host={host} found bare kicker={false} />
            ))}
          </Rows>
        ) : (
          <NothingYet name={host.name} following={following} />
        )}
      </Block>
      {past.length > 0 && (
        <Block title="Past events">
          <Rows>
            {past.map((e) => (
              <EventRow key={e.id} event={e} host={host} found bare kicker={false} past went={went(e.id)} />
            ))}
          </Rows>
        </Block>
      )}
    </HostView>
  );
}

// What a place to play has (Play 7, 8, 19): each kind of station in its own card, how many, the hour's price, its one
// off-peak window, a co-op price and the games where there are any; then how a booking starts, the hours and the address.
// A card, so text only.
function VenueFacts({ venue }: { venue: Venue }) {
  return (
    <>
      <Block title="Book by the hour">
        <Rows cards>
          {venue.stations.map((s) => (
            <FactCard key={s.name} flush>
              <Fact label={<Text style={styles.num}>{countLine(s)}</Text>} value={s.name} note={s.note} />
              <Fact label="An hour" value={formatPrice(s.pricePaise)} note={s.offPeak && `${formatPrice(s.offPeak.pricePaise)} ${s.offPeak.when}`} />
              {s.coopPaise && <Fact label="Two playing" value={`${formatPrice(s.coopPaise)} an hour`} />}
              {s.games && <Fact label="Games" value={s.games} />}
            </FactCard>
          ))}
        </Rows>
        <Text style={[styles.prose, styles.rule]}><Figures text={startsLine(venue)} /></Text>
      </Block>
      <Block title="Hours and place">
        <Rows cards>
          <FactCard flush>
            <Fact label="Open" value={venue.hours} />
            <Fact label="Where" value={venue.address} />
          </FactCard>
        </Rows>
      </Block>
    </>
  );
}

// A host from the API. Signed in, the answer says whether you follow it; a tap follows at once and the page reads
// again once the API has it.
function LiveHost({ slug }: { slug: string }) {
  const signedIn = useSignedIn();
  const me = useMe();
  const now = Date.now();
  const page = useLoad(`${slug}|${me.id}`, () => hostsApi(api).publicHost(slug, signedIn));
  const list = useLoad(`events|${slug}`, () => eventsApi(api).hostEvents(slug));
  // Your tap, shown until the next answer replaces the one it was made on.
  const [mine, setMine] = useState<{ of: PublicHost; on: boolean } | null>(null);
  // A real place to play (a Venue host) gets the Book a slot bar from today's free slots (X8): the cheapest hour and the
  // next start with room. A venue not set up or not live answers 404: no bar.
  const venueId = page.data?.kind === 'venue' ? page.data.id : null;
  const slots = useLoad(venueId && `slots|${venueId}`, () => slotsApi(api).publicSlots(venueId!));
  if (page.loading) return <Waiting />;
  if (page.status === 404) {
    const mock = hosts.find((h) => h.id === slug);
    return mock ? <MockHost host={mock} /> : <NotFound what="host" />;
  }
  if (!page.data) {
    return (
      <View style={styles.screen}>
        <Failed message={page.error!.message} retry={page.reload} />
        <BackBar dark />
      </View>
    );
  }

  const h = page.data;
  const book = slots.data && venueBar(slots.data);
  const following = mine?.of === h ? mine.on : !!h.following;
  const follow = () =>
    needsAccount(async () => {
      const on = !following;
      setMine({ of: h, on });
      const r = await hostsApi(api).follow(h.id, on);
      if (!r.ok) {
        setMine(null);
        Alert.alert(on ? 'Couldn’t follow' : 'Couldn’t unfollow', r.error.message);
      } else {
        followedHere(h.id, on); // Home reads the session's list
        if (on) void offerPush(`follow:${h.id}`);
      }
      page.reload();
    });

  return (
    <HostView
      id={h.id}
      name={h.name}
      mark={markOf(h)}
      verified={h.verified}
      where={[kindLabel(h.kind), h.city].filter(Boolean).join(' · ')}
      followers={h.followers === null ? null : followersLine(h.followers)}
      parent={h.parent}
      following={following}
      onFollow={follow}
      about={h.about}
      book={
        book
          ? {
              price: perHour(book.fromPaise),
              note: book.next !== null ? <Figures text={`Next free ${timeLabel(book.next)}`} /> : 'Nothing free today',
              onAction: () => needsAccount(() => router.push({ pathname: '/slot/[venue]', params: { venue: h.id, name: h.name } })),
            }
          : undefined
      }
      menu={[
        { label: 'Share', icon: 'share', onPress: () => shareLink(`${h.name} on Orbit`, `/host/${h.slug}`) },
        { label: 'Copy link', icon: 'link', onPress: () => void copyLink(`/host/${h.slug}`) },
        { label: 'Report', icon: 'report', onPress: () => reportIt('host', h.id, h.name) },
      ]}>
      <Block title="Coming up">
        {!list.data ? (
          list.loading || !list.error ? <Waiting /> : <Failed message={list.error.message} retry={list.reload} />
        ) : list.data.upcoming.length > 0 ? (
          <Rows>
            {list.data.upcoming.map((c) => (
              <EventRow key={c.id} event={toEvent(c)} host={toHost(c.host)} now={now} found bare kicker={false} />
            ))}
          </Rows>
        ) : (
          <NothingYet name={h.name} following={following} />
        )}
      </Block>
      {list.data && list.data.past.length > 0 && (
        <Block title="Past events">
          <Rows>
            {list.data.past.map((c) => (
              <EventRow key={c.id} event={toEvent(c)} host={toHost(c.host)} now={now} found bare kicker={false} past />
            ))}
          </Rows>
        </Block>
      )}
      {h.clubs.length > 0 && (
        <Block title="Clubs">
          <Rows>
            {h.clubs.map((club) => (
              <Pressable key={club.slug} onPress={() => router.push(`/host/${club.slug}`)} accessibilityRole="button" style={({ pressed }) => [styles.club, pressed && styles.pressed]}>
                {/* ponytail: the API names a club by slug only, so its colour here can differ from its own page's. */}
                <Monogram mark={markOf({ id: club.slug, name: club.name })} size={44} />
                <Text style={styles.clubName} numberOfLines={1}>
                  {club.name}
                </Text>
              </Pressable>
            ))}
          </Rows>
        </Block>
      )}
    </HostView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  partOf: { marginTop: 2, color: color.text },
  grow: { flex: 1, minWidth: 0 },
  sections: { marginTop: SECTION, gap: SECTION },
  pair: { flexDirection: 'row', alignItems: 'flex-start', gap: 32 },
  club: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  clubName: { flex: 1, fontFamily: font.title, fontSize: 16, lineHeight: 21, color: color.text },
  pressed: { opacity: 0.7 },
  // Left, like the event page's head (Take 2, 19 Nov 2026; it was centred).
  head: { alignItems: 'flex-start' },
  logoRim: { padding: rim, borderCurve: 'continuous', borderRadius: around(radius.md, rim) },
  seated: { marginTop: -(LOGO / 2 + rim) },
  nameRow: { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  // The event title's size.
  name: { flexShrink: 1, fontFamily: font.headline, fontSize: 26, lineHeight: 32, color: color.text },
  nameWide: { fontSize: 30, lineHeight: 36 },
  meta: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  num: { ...figures }, // a station's count, words and all
  badges: { marginTop: space.small, flexDirection: 'row', alignItems: 'center', gap: space.small },
  // View ticket's size (owner: fully round, "even follow and following").
  follow: { minHeight: 44, paddingHorizontal: 18, borderCurve: 'continuous', borderRadius: 22, justifyContent: 'center' },
  followText: { fontFamily: font.title, fontSize: 15, color: color.text },
  followingText: { color: color.secondary },
  followRow: { marginTop: 16, flexDirection: 'row', gap: space.small },
  newEvents: { width: 44, height: 44, borderCurve: 'continuous', borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  prose: { fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.secondary },
  proseWide: { maxWidth: 640, fontSize: 16, lineHeight: 24 },
  rule: { marginTop: space.small, fontSize: 13, lineHeight: 18 },
});

// Nothing coming up, said by Orbit in its bubble as Home's and Search's empty states are, with what Follow does.
function NothingYet({ name, following }: { name: string; following: boolean }) {
  return (
    <SheetSays
      text={
        following
          ? `Nothing coming up from ${name} yet. You’ll hear when they post one.`
          : `Nothing coming up from ${name} yet. Follow them, and their next event lands on your Home.`
      }
    />
  );
}

// All or Off for a host you follow (Notifications doc, decision 3), a bell beside Following: All by default; Off stops
// the push and the email about its new events, which still reach your inbox. A tap switches; a note says what changed.
function NewEvents({ hostId, name }: { hostId: string; name: string }) {
  const off = useHostOff(hostId);
  const flip = () => {
    setHostOff(hostId, !off);
    showNote({ text: off ? `You’ll hear when ${name} posts an event` : `${name}’s new events will go to your inbox only` });
  };
  return (
    <Pressable onPress={flip} accessibilityRole="switch" accessibilityState={{ checked: !off }} accessibilityLabel={`Alerts for new events from ${name}`}>
      <Glass style={styles.newEvents} tint={DARK_TINT}>
        <Icon name="bell" size={20} color={off ? color.secondary : color.text} />
      </Glass>
    </Pressable>
  );
}
