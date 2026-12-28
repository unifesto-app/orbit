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
// It reads GET /public/hosts/:slug, with "Part of [college]" and its clubs, and its events from GET
// /public/hosts/:slug/events (upcoming, then the latest past), in the same rows.
// With no signal it's the host as last loaded (src/kept.ts), kept per account, as it says whether you follow it; a slot is
// booked from the API's own answer (src/app/slot/[venue].tsx).
// ponytail: real logos and banners wait for uploads, so a host draws as its monogram over its colour's glow.
import type { PublicHost } from '@orbit/contract';
import { router, useLocalSearchParams } from 'expo-router';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BookBar } from '../../bookBar';
import { clipPill, followersLine, lovesLine } from '../../detail';
import { Columns } from '../../columns';
import { DARK_TINT, Glass } from '../../glass';
import { eventsApi, type Host, toEvent, toHost } from '../../events';
import { hostsApi, kindLabel, markOf } from '../../hosts';
import { Icon } from '../../icons';
import { perHour } from '../../kinds';
import { useKept } from '../../kept';
import { timeLabel } from '../../booking';
import { slotsApi, venueBar } from '../../slots';
import { Band, PAGE_TOP, PagePoster } from '../../page';
import { showNote } from '../../note';
import { openLink } from '../../openLink';
import { offerPush, PushAsk } from '../../push';
import { BackBar, Block, copyLink, EventRow, Failed, Figures, Glow, type MenuAction, MenuButton, Monogram, NotFound, OfflineNote, reportIt, SECTION, shareLink, SheetSays, Tag, TOP, Verified, Waiting } from '../../rows';
import { api, followedHere, hidePick, needsAccount, setHostOff, showHostAgain, useHostOff, useMe, useMyPicks, useShown, useSignedIn } from '../../session';
import { indiaDay } from '../../status';
import { useLayout } from '../../useLayout';
import { around, color, font, radius, rim, space } from '../../theme';

const LOGO = 80;

export default function HostPage() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <LiveHost slug={slug} />;
}

// The page: the banner or the glow, the head with Follow, About, then its sections.
function HostView({
  id,
  name,
  mark,
  verified,
  where,
  followers,
  loves,
  parent,
  banner,
  following,
  onFollow,
  about,
  clip,
  book,
  menu,
  offline,
  children,
}: {
  id: string;
  name: string;
  mark: Pick<Host, 'initials' | 'bg' | 'fg'>;
  verified: boolean;
  where: string; // its kind and area
  followers: string | null;
  loves: string | null;
  parent?: { slug: string; name: string } | null;
  banner?: Host['banner'];
  following: boolean;
  onFollow: () => void;
  about?: string | null;
  clip: ReturnType<typeof clipPill>; // Hear them first (APP24), an act's
  book?: Pick<ComponentProps<typeof BookBar>, 'price' | 'note' | 'onAction'>;
  menu: MenuAction[];
  offline: Date | null;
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
      {offline && <View style={styles.offline}><OfflineNote at={offline} /></View>}
      {/* A verified host's tick sits beside the name; an unverified host keeps its tag below. Kind, area,
          followers and loves on one line. */}
      <View style={styles.nameRow}>
        <Text style={[styles.name, !phone && styles.nameWide]} accessibilityRole="header">
          {name}
        </Text>
        {verified && <Verified size={20} />}
      </View>
      <Text style={styles.meta}>
        <Figures text={[where, followers, loves].filter(Boolean).join(' · ')} />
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
        {clip && (
          <Pressable onPress={() => openLink(clip.url)} accessibilityRole="link">
            <Glass style={styles.follow} tint={DARK_TINT}>
              <Text style={styles.followText}>{clip.label}</Text>
            </Glass>
          </Pressable>
        )}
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
      {/* The menu (Discover doc: Share, Copy link and Report; Hide from For you since APP20). No Save: a host is followed. */}
      <BackBar dark>
        <MenuButton tint={DARK_TINT} actions={menu} />
      </BackBar>
    </View>
  );
}

// Its events, soonest first, or the past ones, latest first: rows of words without their host line, a hairline between
// them on the phone, two across a portrait tablet and three across a landscape one.
function Rows({ children }: { children: ReactNode }) {
  const { layout, width, margin } = useLayout();
  return (
    <Columns width={width - 2 * margin} across={{ phone: 1, portrait: 2, landscape: 3 }[layout]} row={layout === 'phone' ? 20 : space.big} ruled>
      {children}
    </Columns>
  );
}

// A host from the API. Signed in, the answer says whether you follow it; a tap follows at once and the page reads
// again once the API has it.
function LiveHost({ slug }: { slug: string }) {
  const signedIn = useSignedIn();
  const shown = useShown(); // without the 21+ ones for someone under 21
  const me = useMe();
  const picks = useMyPicks();
  const now = Date.now();
  const page = useKept(`host|${slug}|${me.id}`, () => hostsApi(api).publicHost(slug, signedIn));
  const list = useKept(`events|${slug}`, () => eventsApi(api).hostEvents(slug));
  // Your tap, shown until the next answer replaces the one it was made on.
  const [mine, setMine] = useState<{ of: PublicHost; on: boolean } | null>(null);
  // A place to play (a Venue host) gets the Book a slot bar from today's free slots (X8): the cheapest hour and the
  // next start with room. A venue not set up or not live answers 404: no bar.
  const venueId = page.data?.kind === 'venue' ? page.data.id : null;
  const slots = useKept(venueId && `slots|${venueId}|${indiaDay(new Date(now).toISOString())}`, () => slotsApi(api).publicSlots(venueId!));
  if (page.status === 404) return <NotFound what="host" />;
  if (!page.data && !page.error) return <Waiting />;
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
  // A kept answer's next free start may have gone by: the bar then says only the price.
  const nextGone = !!book?.next && book.next < now && (slots.loading || !!slots.offline);
  const upcoming = shown(list.data?.upcoming ?? []).filter((c) => Date.parse(c.endsAt) > now); // a kept list may have one that's over
  const past = shown(list.data?.past ?? []);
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
      loves={lovesLine(h.loves)}
      parent={h.parent}
      following={following}
      onFollow={follow}
      about={h.about}
      clip={clipPill(h.clip)}
      book={
        book
          ? {
              price: perHour(book.fromPaise),
              note: nextGone ? undefined : book.next !== null ? <Figures text={`Next free ${timeLabel(book.next)}`} /> : 'Nothing free today',
              onAction: () => needsAccount(() => router.push({ pathname: '/slot/[venue]', params: { venue: h.id, name: h.name } })),
            }
          : undefined
      }
      offline={page.offline ?? list.offline ?? slots.offline}
      menu={[
        { label: 'Share', icon: 'share', onPress: () => shareLink(`${h.name} on Orbit`, `/host/${h.slug}`) },
        { label: 'Copy link', icon: 'link', onPress: () => void copyLink(`/host/${h.slug}`) },
        // Home's For you this week alone (src/picks.ts), while it's on for this account.
        ...(!picks.on
          ? []
          : picks.hidden.hosts.includes(h.id)
            ? [{ label: 'Show in For you', icon: 'plus' as const, onPress: () => void showHostAgain(h.id).then((ok) => ok && showNote({ text: `${h.name} can show in For you again` })) }]
            : [{ label: 'Hide from For you', icon: 'takeOut' as const, onPress: () => hidePick('hosts', h.id, `${h.name} is hidden from For you`) }]),
        { label: 'Report', icon: 'report', onPress: () => reportIt('host', h.id, h.name) },
      ]}>
      <Block title="Coming up">
        {!list.data ? (
          list.loading || !list.error ? <Waiting /> : <Failed message={list.error.message} retry={list.reload} />
        ) : upcoming.length > 0 ? (
          <Rows>
            {upcoming.map((c) => (
              <EventRow key={c.id} event={toEvent(c)} host={toHost(c.host)} now={now} found bare kicker={false} />
            ))}
          </Rows>
        ) : (
          <NothingYet name={h.name} following={following} />
        )}
      </Block>
      {past.length > 0 && (
        <Block title="Past events">
          <Rows>
            {past.map((c) => (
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
  offline: { marginTop: 12 },
  nameRow: { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  // The event title's size.
  name: { flexShrink: 1, fontFamily: font.headline, fontSize: 26, lineHeight: 32, color: color.text },
  nameWide: { fontSize: 30, lineHeight: 36 },
  meta: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  badges: { marginTop: space.small, flexDirection: 'row', alignItems: 'center', gap: space.small },
  // View ticket's size (owner: fully round, "even follow and following").
  follow: { minHeight: 44, paddingHorizontal: 18, borderCurve: 'continuous', borderRadius: 22, justifyContent: 'center' },
  followText: { fontFamily: font.title, fontSize: 15, color: color.text },
  followingText: { color: color.secondary },
  followRow: { marginTop: 16, flexDirection: 'row', flexWrap: 'wrap', gap: space.small },
  newEvents: { width: 44, height: 44, borderCurve: 'continuous', borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  prose: { fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.secondary },
  proseWide: { maxWidth: 640, fontSize: 16, lineHeight: 24 },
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
