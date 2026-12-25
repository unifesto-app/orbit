// The event page (Discover flow doc, Event page; defaults accepted 15 Nov 2026), from any event row or card and the
// Home carousel. The poster; the host, title and status; when and where; Orbit asking if you're going; About; what it's
// like; its kind's own sections; the people, a group per role; FAQ and terms; and last the host with Follow. Tickets are
// a pill floating at the bottom. No icons in its cards.
// The poster (the 4:3 when the event has one, else the 3:4) starts from the very top of the screen, sharp, with nothing
// over it (owner, 15 Nov 2026: "remove the poster top blur, instead start poster from top").
// The new look and the tablets are the owner's of 24 Dec 2026 (src/useLayout.ts has the widths). The phone and portrait
// are one page, portrait's with the poster beside the title, status and When and where, then two columns. Landscape keeps
// the poster, When and where and the ticket bar in a fixed column on the left while the rest scrolls beside it.
import { categories, formatPrice } from '@orbit/contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { past as history } from '../../account/data';
import { API_URL } from '../../api';
import { BookBar } from '../../bookBar';
import { barPrice, cast, followersLine, liveCast } from '../../detail';
import { Fact, FactCard } from '../../fact';
import { DARK_TINT } from '../../glass';
import { COLUMN, Columns, columnOf } from '../../columns';
import { Facts, kindSections, WithActs } from '../../kindSections';
import { hasRoom } from '../../rooms';
import type { Event, Host, Person } from '../../events';
import { markOf } from '../../hosts';
import { interestedBase, people, vibes } from '../../mock';
import { Band, GUTTER, PAGE_TOP, PagePoster } from '../../page';
import {
  BackBar,
  Block,
  copyLink,
  FaceWash,
  Figures,
  FollowRow,
  LoveButton,
  loveIt,
  sayWhy,
  MenuButton,
  Monogram,
  reportIt,
  SaveButton,
  SECTION,
  shareLink,
  SheetSays,
  StatusDot,
  Tag,
  Verified,
} from '../../rows';
import { addToList, needsAccount, setInterested, useInterested, useLetIn, useLoved, useSaved, useInterestsStatus, useTicketsOnFocus, useViewer } from '../../session';
import { bookAction, eventStatus, seatsLine } from '../../status';
import { useEvent } from '../../useEvent';
import { useLayout } from '../../useLayout';
import { around, color, figures, font, radius, space } from '../../theme';
import { Loading, Skeleton } from '@orbit/mobile/states';

// When and where glows very faintly from the bottom centre in the poster's own colour (owner, 15 Nov 2026: "add very
// less tint too", then "radial gradiant tint, should be based on event banner"), inside the outline every text card
// has (16 inside, corner 6 + 16 = 22; the glow's corner sits inside its 1pt line).
const GLOW = 0.2; // the glow's strength at its centre; Explore's is 0.75
const WASH = around(radius.sm, 16) - 1;
const BAR_WIDTH = 480; // the ticket bar's on a portrait tablet
const PHOTO = 44; // a person's photo and the host's logo in their rows, as Home's host rows
// Thanks for coming shows for a week after, as on Home; a meetup's room is open as long (inRoom 7).
const WEEK = 3 * 3_600_000 + 7 * 86_400_000;

export default function EventPage() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const found = useEvent(slug);
  // An old link: the answer carries the event's current slug, so the page moves there.
  useEffect(() => {
    if (found.live && found.slug !== slug) router.replace(`/event/${found.slug}`);
  }, [found.live, found.slug, slug]);
  if (found.e) return <EventView e={found.e} host={found.host} now={found.now} live={found.live} />;
  return (
    <View style={styles.screen}>
      {found.loading ? <EventLoading /> : found.screen}
      <BackBar dark />
    </View>
  );
}

// Where things go at this width, for the page and for its blocks while it loads. A poster is never much wider than half
// the page, and beside landscape's fixed column never so tall that When and where leaves the screen (a 3:4 one would).
function useShape(tall: boolean) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { layout, width, margin } = useLayout();
  const inner = width - 2 * margin;
  const side = Math.round(layout === 'landscape' ? Math.min(440, width * 0.37) : Math.min(400, inner * 0.53)); // the poster's column
  const poster = layout === 'phone' ? width : layout === 'landscape' ? Math.min(side, Math.round(height * 0.54 * (tall ? 3 / 4 : 4 / 3))) : side;
  const rest = layout === 'landscape' ? inner - side - GUTTER : inner; // what the sections have
  return { insets, layout, width, margin, side, poster, rest, top: insets.top + PAGE_TOP, across: layout === 'phone' || columnOf(rest, 2, COLUMN) < 240 ? 1 : 2 };
}

// Soft blocks where the page's parts will be, while its first answer is on its way (owner, 24 Dec 2026).
function EventLoading() {
  const { layout, margin, side, poster, top } = useShape(false);
  const phone = layout === 'phone';
  const words = (
    <View style={styles.wait}>
      <View style={styles.hostLine}>
        <Skeleton width={24} height={24} />
        <Skeleton width={110} height={14} />
      </View>
      <Skeleton width={280} height={28} />
      <Skeleton width={150} height={14} />
    </View>
  );
  const card = <Skeleton width="100%" height={148} style={styles.waitCard} />;
  const about = (
    <View style={styles.wait}>
      <Skeleton width={90} height={22} style={styles.waitTitle} />
      <Skeleton width="100%" height={14} />
      <Skeleton width="94%" height={14} />
      <Skeleton width="68%" height={14} />
    </View>
  );
  const art = <Skeleton width={poster} height={(poster * 3) / 4} style={phone ? styles.waitPoster : styles.waitRound} />;
  return (
    <Loading label="Loading the event" style={phone ? undefined : { ...styles.pair, paddingTop: top, paddingHorizontal: margin }}>
      {phone ? (
        <>
          {art}
          <View style={styles.waitPage}>
            {words}
            {card}
            {about}
          </View>
        </>
      ) : layout === 'portrait' ? (
        <>
          {art}
          <View style={[styles.grow, styles.top]}>
            {words}
            {card}
          </View>
        </>
      ) : (
        <>
          <View style={[styles.top, { width: side }]}>
            {art}
            {card}
          </View>
          <View style={[styles.grow, styles.top, { marginLeft: GUTTER - COLUMN }]}>
            {words}
            {about}
          </View>
        </>
      )}
    </Loading>
  );
}

// `live`: an event from the API. Its page has no fake counts or mock-only sections. A free one registers (P10.1), a
// paid one books through checkout (X3). Interested is the API's (orbit-pm X13); Loved keeps today's on-phone behaviour.
function EventView({ e, host, now, live }: { e: Event; host: Host; now: number; live: boolean }) {
  const { insets, layout, width, margin, side, poster, rest, top, across } = useShape(!e.wide);
  const phone = layout === 'phone';
  const [bar, setBar] = useState(insets.bottom + 108); // room under the page for the ticket bar, a guess until measured
  const viewer = useViewer(); // signed out, no tickets and no follows (src/session.ts)
  useTicketsOnFocus(); // back from booking, the bar says View ticket
  const saved = useSaved(e.id);

  // Over once it ends (the API's end time); a mock event, with none, once it starts.
  const past = e.endsAt ? now >= Date.parse(e.endsAt) : Date.parse(e.startsAt) < now;
  const status = eventStatus(e, now); // the line under the title (src/status.ts)
  const seats = seatsLine(e, status);
  const mine = viewer.signedIn ? (viewer.tickets ?? []).filter((t) => t.eventId === e.id) : [];
  const booked = mine.length > 0;
  const atDoor = useLetIn(e.id);
  const kind = categories.find((c) => c.slug === e.category)?.label ?? e.category; // a vibe that repeats it isn't drawn
  const went = viewer.signedIn && (live ? atDoor : history.some((h) => h.eventId === e.id && h.status === 'Went'));
  const thanks = past && went && now < (e.endsAt ? Date.parse(e.endsAt) + 7 * 86_400_000 : Date.parse(e.startsAt) + WEEK); // a week after its end
  const cancelled = status.kind === 'cancelled';
  const sold = [e, ...(e.tiers ?? [])].some((t) => t.pricePaise > 0); // it had a ticket to pay for
  const book = bookAction(status, !e.pricePaise);
  // The ticket bar: a ticket holder keeps View ticket until the event has ended, while it's on and if it's cancelled;
  // anyone else sees it until the start, never on a cancelled event.
  const showBar = booked ? status.kind !== 'ended' : !past && !cancelled;
  const interest = useInterest(e, live);
  const openHost = () => router.push(`/host/${host.slug}`);
  const price = barPrice(e);

  const edge = e.wide?.edge ?? host.bg;
  const art = (
    <PagePoster source={(e.wide ?? e.poster).source} edge={edge} label={`Poster for ${e.title}`} width={poster} tall={!e.wide} rounded={!phone} />
  );
  // Left, like Home's rows: who's hosting (the tick beside the name), the title, the acts, then the status as a dot and
  // words with the seats left (no grey tags; labels like Promoted stay on Home and Search).
  const head = (
    <View style={styles.head}>
      <Pressable
        onPress={openHost}
        accessibilityRole="button"
        accessibilityLabel={`by ${host.name}${host.verified ? ', verified' : ''}`}
        hitSlop={10}
        style={({ pressed }) => [styles.hostLine, pressed && styles.pressed]}>
        <Monogram mark={host} size={phone ? 24 : 28} />
        <Text style={[styles.hostName, !phone && styles.hostNameWide]} numberOfLines={1}>
          {host.name}
        </Text>
        {host.verified && <Verified size={phone ? 14 : 16} />}
      </Pressable>
      <Text style={[styles.title, layout === 'portrait' && styles.titlePortrait, layout === 'landscape' && styles.titleLandscape]} accessibilityRole="header">
        {e.title}
      </Text>
      <WithActs event={e} />
      <View style={styles.status}>
        <StatusDot tone={status.tone} />
        <Text style={styles.statusText}>
          <Figures text={[status.label, seats].filter(Boolean).join(' · ')} />
        </Text>
      </View>
    </View>
  );
  // When and where: a card, so text only. Times are India time (the event's own zone). When opens its agenda, if it has
  // one; Where its sheet with Copy, Share and Get directions (owner, 15 Nov 2026). A cancelled event with a price
  // says what becomes of paid tickets (owner, 24 Dec 2026): the API refunds each in full, over the days after, so never
  // "Refunded".
  const facts = (
    <>
      <FactCard flush>
        <FaceWash tint={e.tone} opacity={GLOW} corner={WASH} />
        <Fact
          label="When"
          value={<><Text style={styles.num}>{e.when}</Text> IST</>}
          note={e.repeats && `${e.repeats} · ${host.name} runs this again and again`}
          onPress={e.agenda ? () => router.push(`/agenda/${e.slug}`) : undefined}
        />
        <Fact label="Where" value={e.venue.name} note={e.venue.address} onPress={e.venue.address ? () => router.push(`/venue/${e.slug}`) : undefined} />
      </FactCard>
      {cancelled && sold && (
        <FactCard flush>
          <Fact label="Paid tickets" value="Full refund" note="Goes back to how it was paid" />
        </FactCard>
      )}
    </>
  );
  const says = thanks ? <Thanks event={e} host={host} /> : !past && !cancelled && <Interested {...interest} />;
  const about = (
    <Block title="About">
      <Text style={[styles.prose, !phone && styles.proseWide]}>{e.about}</Text>
    </Block>
  );
  // What it's like, as small tags: its kind, then the vibe (owner, 19 Nov 2026: interest cards, all four).
  const like = (
    <Block title="What it’s like">
      <View style={styles.tags}>
        {[kind, ...(live ? (e.vibes ?? []) : (vibes[e.id] ?? [])).filter((t) => t.toLowerCase() !== kind.toLowerCase())].map((t) => (
          <Tag key={t} text={t} />
        ))}
      </View>
    </Block>
  );
  const followers = [host.kind, followersLine(host.followers)].filter(Boolean).join(' · ');
  const sections = [
    // Its kind's own: the show, the jam, how a hackathon works, the room, the fest (src/kindSections.tsx).
    ...kindSections(e, past),
    // A real fest's insides (X14), as a mock fest's there, each opening its sheet by the event's slug.
    live && e.festItems && (
      <Facts key="fest" title="Inside the fest">
        {e.festItems.map((it) => (
          <Fact key={it.id} label={`${it.when} · ${it.kind}`} value={it.title} note={it.where} onPress={() => router.push(`/fest/${e.slug}/${it.id}`)} />
        ))}
      </Facts>
    ),
    ...(live
      ? liveCast(e.lineup).map((g) => ({ title: g.title, who: g.people.map((p) => ({ ...p, ...markOf(p) })) }))
      : cast(e.people).map((g) => ({ title: g.title, who: g.ids.map((id) => people.find((x) => x.id === id)).filter((p) => !!p) }))
    ).map((g, i) => (
      <Block key={`people-${i}`} title={g.title}>
        <View style={styles.people}>
          {g.who.map((p) => (
            <PersonRow key={p.id} person={p} />
          ))}
        </View>
      </Block>
    )),
    // The event's FAQ, if it has one, and its terms, each in a full modal (owner, 15 Nov 2026: "add Event FAQ & Terms &
    // Conditions Modals").
    <FactCard key="terms" flush>
      {e.faq && <Fact label="FAQ" value={`${e.faq.length} ${e.faq.length === 1 ? 'question' : 'questions'}`} onPress={() => router.push(`/faq/${e.slug}`)} />}
      <Fact label="Terms & Conditions" value="Tickets, refunds and entry" onPress={() => router.push(`/terms/${e.slug}`)} />
    </FactCard>,
    // Last, the host to come back to (Discover doc: "every event page ends on the host and Follow"), a host row with its
    // button as on Home and Search.
    <Block key="host" title="Hosted by">
      <FollowRow host={host} line={followers} shown={<Figures text={followers} />} onPress={openHost} />
    </Block>,
  ].filter(Boolean);
  const room = showBar ? bar : insets.bottom + space.big;

  return (
    <View style={styles.screen}>
      {layout === 'landscape' ? (
        <>
          <Band edge={edge} />
          <View style={[styles.grow, styles.beside, { paddingHorizontal: margin }]}>
            {/* It stays put; only in a window too short for it does it scroll, on its own. */}
            <ScrollView style={[styles.side, { width: side }]} alwaysBounceVertical={false} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.top, { paddingTop: top, paddingBottom: room }]}>
              {art}
              {facts}
            </ScrollView>
            <ScrollView style={styles.grow} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scrolls, { paddingTop: top, paddingBottom: insets.bottom + 40 }]}>
              {head}
              {says}
              {about}
              {like}
              <Columns width={rest} across={across} row={32}>{sections}</Columns>
            </ScrollView>
          </View>
        </>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: room }}>
          {phone ? (
            <>
              {art}
              <View style={[styles.top, styles.phoneTop]}>
                {head}
                {facts}
              </View>
            </>
          ) : (
            <>
              <Band edge={edge} />
              <View style={[styles.pair, { paddingTop: top, paddingHorizontal: margin }]}>
                {art}
                <View style={[styles.grow, styles.top]}>
                  {head}
                  {facts}
                </View>
              </View>
            </>
          )}
          <View style={[styles.sections, { marginHorizontal: margin }]}>
            {phone ? (
              <>
                {says}
                {about}
                {like}
                {sections}
              </>
            ) : (
              <Columns width={rest} across={across} row={SECTION}>
                {about}
                <View style={styles.scrolls}>
                  {says}
                  {like}
                </View>
                {sections}
              </Columns>
            )}
          </View>
        </ScrollView>
      )}

      {showBar && (
        <BookBar
          place={layout === 'landscape' ? { left: margin, width: side } : layout === 'portrait' ? { left: (width - BAR_WIDTH) / 2, width: BAR_WIDTH } : undefined}
          price={formatPrice(price.paise)}
          from={price.from}
          note={booked ? undefined : seats && <Figures text={seats} />}
          action={booked ? 'View ticket' : book.label}
          // A booking opens its ticket (src/app/ticket/[id].tsx, keyed by booking id). Signed out, Book and Register open
          // the sign-in sheet over this page and come back to it (Booking doc, step 2).
          onAction={
            booked
              ? // Two ticket types booked on one event: both are in Account › Tickets.
                () => (mine.length > 1 ? router.push('/account/tickets') : mine[0]?.id && router.push(`/ticket/${mine[0].id}`))
              : !book.can
                ? undefined
                : () => needsAccount(() => router.push(`/book/${e.slug}`)) // signed out, sign in first, then on to it
          }
          onHeight={setBar}
        />
      )}
      {/* Save and the menu (owner, 15 Nov 2026: "add top right, love and menu"), on the dark glass with nothing behind
          them. Once it's cancelled (owner, 24 Dec 2026) or over, Save goes (only a saved one keeps its filled star, to
          manage or remove it); an event you went to has Loved it's heart there instead (owner, 19 Nov 2026). Signed out, Save asks to sign in first, then
          saves; so does Add to a list, which saves first if it isn't (Saved events and lists doc). Copy link copies the
          page's link; Add to calendar opens the API's .ics for the phone's calendar, and Report opens its sheet (X15),
          both for a real event only (a mock one has no id the API knows). */}
      <BackBar dark>
        {past && went && <LoveButton event={e} bar dark />}
        {((!past && !cancelled) || saved) && <SaveButton event={e} bar dark />}
        <MenuButton
          tint={DARK_TINT}
          actions={[
            ...(past || cancelled ? [] : [{ label: 'Add to a list', icon: 'listPlus' as const, onPress: () => addToList(e.id) }]),
            {
              label: 'Share',
              icon: 'share',
              onPress: () => shareLink(`${e.title} · ${e.when} · ${e.area} · ${formatPrice(e.pricePaise)}`, `/event/${e.slug}`),
            },
            { label: 'Copy link', icon: 'link', onPress: () => void copyLink(`/event/${e.slug}`) },
            // The API has no calendar file for a cancelled event; a phone that can't open one says so.
            ...(live && !cancelled
              ? [
                  {
                    label: 'Add to calendar',
                    icon: 'calendar' as const,
                    onPress: () =>
                      void Linking.openURL(`${API_URL}/public/events/${e.slug}/calendar.ics`).catch(() =>
                        Alert.alert('Couldn’t open your calendar', 'Try again, or add it from the event’s link.'),
                      ),
                  },
                ]
              : []),
            ...(live ? [{ label: 'Report', icon: 'report' as const, onPress: () => reportIt('event', e.id, e.title) }] : []),
          ]}
        />
      </BackBar>
    </View>
  );
}

// Interested (owner, 19 Nov 2026: "add interest cards for events"), apart from Save: it says you're thinking of going.
// Orbit asks, in its bubble, with the answer on your side (Home's Orbit speaks), and says how many are, yours included
// ("in interested add count too"). Signed out, it asks to sign in first. A real event's count is the API's as the page
// was read, which held your own tap if you'd made it then; a tap since moves it by one at once.
// Whether the read held yours is taken once your Interested list has been read (it may land after the page), or as
// not if you tap first (signing in from here).
// ponytail: a tap still on its way when the page was read can be off by one until it reads again.
// The page holds it, not the bubble: a rotate moves the bubble, and counting afresh there would count your tap twice.
function useInterest(e: Event, live: boolean) {
  const mine = useInterested(e.id);
  const ready = useInterestsStatus() === 'ready';
  const [read, setRead] = useState<{ of?: number; mine: boolean | null }>({ of: e.interested, mine: ready ? mine : null });
  if (read.of !== e.interested || (read.mine === null && ready)) setRead({ of: e.interested, mine: ready ? mine : null });
  const n = live ? (e.interested ?? 0) - (read.mine ? 1 : 0) + (mine ? 1 : 0) : interestedBase(e.id) + (mine ? 1 : 0);
  const tap = () =>
    needsAccount(() => {
      setRead((r) => (r.mine === null ? { ...r, mine: false } : r));
      setInterested(e.id, !mine);
    });
  return { mine, n, tap };
}
function Interested({ mine, n, tap }: ReturnType<typeof useInterest>) {
  return (
    <SheetSays
      title={mine ? 'You’re interested' : 'Thinking of going?'}
      text={n > 0 ? `${n} ${n === 1 ? 'person is' : 'people are'} interested.` : 'Tell Orbit you might come.'}
      answers={[{ label: mine ? 'Interested' : 'I’m interested', picked: mine, onPress: tap }]}
    />
  );
}

// Thanks for coming, on an event you went to for a week after, as Home's Thanks: Loved it, or for a meetup with a room,
// See who was there (inRoom 3), which replaced the Open the room pill in its Meet people here card.
function Thanks({ event: e, host }: { event: Event; host: Host }) {
  const loved = useLoved(e.id);
  if (hasRoom(e)) {
    return (
      <SheetSays
        title="Thanks for coming"
        text="See who was there, and connect. The room’s open for a week after."
        answers={[{ label: 'See who was there', onPress: () => router.push(`/room/${e.id}`) }]}
      />
    );
  }
  return (
    <SheetSays
      title="Thanks for coming"
      text={`Loved it? Say so, and it counts for ${host.name}.`}
      then={loved ? { mine: 'Loved it', reply: `Counted for ${host.name}.` } : undefined}
      answers={loved ? [{ label: 'What was good?', onPress: () => sayWhy(e.id) }, { label: 'Take it back', onPress: () => loveIt(e, false) }] : [{ label: 'Loved it', onPress: () => loveIt(e, true) }]}
    />
  );
}

// One person on the event, a plain row like the host rows: their 1:1 photo (a circle, as your own; the monogram until
// photos exist), name and one line. Tapping opens the person sheet.
function PersonRow({ person: p }: { person: Pick<Person, 'id' | 'name' | 'headline' | 'initials' | 'bg' | 'fg'> }) {
  return (
    <Pressable
      onPress={() => router.push(`/person/${p.id}`)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.rowLink, pressed && styles.pressed]}>
      <Monogram mark={p} size={PHOTO} round />
      <View style={styles.grow}>
        <Text style={styles.name} numberOfLines={1}>
          {p.name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {p.headline}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },

  // The phone's page has the page's margins on its two parts; a tablet's on its pair and its columns.
  phoneTop: { marginTop: space.big, marginHorizontal: 20 },
  top: { gap: space.big },
  sections: { marginTop: SECTION, gap: SECTION },
  pair: { flexDirection: 'row', alignItems: 'flex-start', gap: COLUMN },
  beside: { flexDirection: 'row', gap: GUTTER },
  side: { flexGrow: 0 },
  scrolls: { gap: 32 },

  head: { alignItems: 'flex-start' },
  hostLine: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: space.small },
  hostName: { flexShrink: 1, fontFamily: font.medium, fontSize: 14, color: color.text },
  hostNameWide: { fontSize: 15 },
  title: { marginTop: 10, fontFamily: font.headline, fontSize: 26, lineHeight: 32, color: color.text },
  titlePortrait: { marginTop: 12, fontSize: 30, lineHeight: 36 },
  titleLandscape: { marginTop: 12, fontSize: 38, lineHeight: 44 },
  status: { marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 6 },
  // The accent on the dot, never on text.
  statusText: { flexShrink: 1, fontFamily: font.text, fontSize: 13, color: color.secondary },
  num: { ...figures }, // a date inside a line of words

  prose: { fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.secondary },
  proseWide: { maxWidth: 640, fontSize: 16, lineHeight: 24 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.small },
  people: { gap: 16 },
  rowLink: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { fontFamily: font.title, fontSize: 16, lineHeight: 21, color: color.text },
  meta: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },

  wait: { gap: 12 },
  waitPage: { marginTop: space.big, marginHorizontal: 20, gap: space.big },
  waitCard: { borderRadius: 22 },
  waitPoster: { borderRadius: 0 },
  waitRound: { borderRadius: 16 },
  waitTitle: { marginBottom: 4 },
});
